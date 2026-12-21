import assert from "node:assert/strict";
import test from "node:test";
import {
  computeEyeLineMetric,
  computeFramingMetric,
  computeLightingMetric,
  computePostureMetric,
  evaluateEyeCalibration,
  selectCoachingTip,
  summarizePresenceSession,
} from "./faceMetrics.js";

/** Builds synthetic 478 MediaPipe landmarks for unit verification */
function makeSyntheticLandmarks({
  centerX = 0.5,
  centerY = 0.48,
  faceWidth = 0.24,
  faceHeight = 0.34,
  irisShiftRatio = 0.0,
} = {}) {
  const lms = Array.from({ length: 478 }, () => ({ x: centerX, y: centerY, z: 0 }));
  // Outer bounding extents on indices 0..3
  lms[0] = { x: centerX - faceWidth * 0.5, y: centerY - faceHeight * 0.5, z: 0 };
  lms[1] = { x: centerX + faceWidth * 0.5, y: centerY + faceHeight * 0.5, z: 0 };

  const eyeY = centerY - faceHeight * 0.17; // puts eyeY ~ 0.422 when centerY = 0.48, h=0.34
  const eyeW = faceWidth * 0.22;

  // Viewer-left eye: 33 (outer left), 133 (inner right), 468 (iris)
  const leftCx = centerX - faceWidth * 0.22;
  lms[33] = { x: leftCx - eyeW * 0.5, y: eyeY, z: 0 };
  lms[133] = { x: leftCx + eyeW * 0.5, y: eyeY, z: 0 };
  lms[468] = { x: leftCx + irisShiftRatio * (eyeW * 0.5), y: eyeY, z: 0 };

  // Viewer-right eye: 362 (inner left), 263 (outer right), 473 (iris)
  const rightCx = centerX + faceWidth * 0.22;
  lms[362] = { x: rightCx - eyeW * 0.5, y: eyeY, z: 0 };
  lms[263] = { x: rightCx + eyeW * 0.5, y: eyeY, z: 0 };
  lms[473] = { x: rightCx + irisShiftRatio * (eyeW * 0.5), y: eyeY, z: 0 };

  return lms;
}

/** Builds column-major 4x4 transformation matrix for given head yaw/pitch/roll & position in cm */
function makeFaceMatrix({
  yawDeg = 0,
  pitchDeg = 0,
  rollDeg = 0,
  xCm = 0,
  yCm = 0,
  zCm = -50,
} = {}) {
  const y = (yawDeg * Math.PI) / 180;
  const p = (pitchDeg * Math.PI) / 180;
  const r = (rollDeg * Math.PI) / 180;

  const cy = Math.cos(y), sy = Math.sin(y);
  const cp = Math.cos(p), sp = Math.sin(p);
  const cr = Math.cos(r), sr = Math.sin(r);

  // Rotation R = Ry(yaw) * Rx(-pitch) * Rz(roll) so +yaw gives +fx, +pitch gives +fy
  const fx = sy * cp;
  const fy = sp;
  const fz = cy * cp;
  const rx = cy * cr;
  const ry = cy * sr;
  const rz = -sy;

  return {
    rows: 4,
    columns: 4,
    data: [
      rx, ry, rz, 0,
      -sr, cr, 0, 0,
      fx, fy, fz, 0,
      xCm, yCm, zCm, 1,
    ],
  };
}

/** Builds 96x72 RGBA buffer with explicit face vs background brightness */
function makeLightingRgba(width, height, faceBounds, { leftLum, rightLum, bgLum }) {
  const buf = new Uint8ClampedArray(width * height * 4);
  const cx = faceBounds.centerX * width;
  const cy = faceBounds.centerY * height;
  const rx = faceBounds.width * 0.46 * width;
  const ry = faceBounds.height * 0.48 * height;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      const inFace = nx * nx + ny * ny <= 1.0;
      const v = inFace ? (x < cx ? leftLum : rightLum) : bgLum;
      buf[idx] = v;
      buf[idx + 1] = v;
      buf[idx + 2] = v;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

test("1. Looking at camera >= 90; looking ~20 deg left, right, up, down < 50 with right labels", () => {
  const lms = makeSyntheticLandmarks();
  const center = computeEyeLineMetric({
    landmarks: lms,
    matrix: makeFaceMatrix({ yawDeg: 0, pitchDeg: 0 }),
    blendshapes: {},
  });
  assert.ok(center.score >= 90, `Expected center score >= 90, got ${center.score}`);
  assert.equal(center.label, "On Eye Line");

  const left = computeEyeLineMetric({
    landmarks: lms,
    matrix: makeFaceMatrix({ yawDeg: -20 }),
    blendshapes: {},
  });
  assert.ok(left.score < 50, `Expected left < 50, got ${left.score}`);
  assert.equal(left.label, "Looking Sideways");

  const right = computeEyeLineMetric({
    landmarks: lms,
    matrix: makeFaceMatrix({ yawDeg: 20 }),
    blendshapes: {},
  });
  assert.ok(right.score < 50, `Expected right < 50, got ${right.score}`);
  assert.equal(right.label, "Looking Sideways");

  const up = computeEyeLineMetric({
    landmarks: lms,
    matrix: makeFaceMatrix({ pitchDeg: 20 }),
    blendshapes: {},
  });
  assert.ok(up.score < 50, `Expected up < 50, got ${up.score}`);
  assert.equal(up.label, "Looking Up");

  const down = computeEyeLineMetric({
    landmarks: lms,
    matrix: makeFaceMatrix({ pitchDeg: -20 }),
    blendshapes: {},
  });
  assert.ok(down.score < 50, `Expected down < 50, got ${down.score}`);
  assert.equal(down.label, "Looking Down");

  // Cancels spurious eyeLookUp leak when head pitches down -20 deg while eyes stay neutral
  const downWithFalseLeak = computeEyeLineMetric({
    landmarks: lms,
    matrix: makeFaceMatrix({ pitchDeg: -20 }),
    blendshapes: { eyeLookUpLeft: 0.25, eyeLookUpRight: 0.25 },
  });
  assert.ok(downWithFalseLeak.score < 50, `False leak must stay cancelled (< 50), got ${downWithFalseLeak.score}`);
  assert.equal(downWithFalseLeak.label, "Looking Down");
});

test("2. Sitting off-center while facing lens keeps high eye score but lowers framing with POV label", () => {
  // User sits to their right (raw image centerX = 0.25 -> off center by 0.25)
  // Matrix is placed at xCm = -22, zCm = -50 -> rotated toward camera at (0,0,0) = raw yaw +23.7 deg!
  const aimYaw = Math.atan2(22, 50) * (180 / Math.PI);
  const offCenterLms = makeSyntheticLandmarks({ centerX: 0.25 });
  const eyeRes = computeEyeLineMetric({
    landmarks: offCenterLms,
    matrix: makeFaceMatrix({ yawDeg: aimYaw, xCm: -22, zCm: -50 }),
    blendshapes: {},
  });
  assert.ok(eyeRes.score >= 90, `Off-center eye facing lens should stay high, got ${eyeRes.score}`);

  const framingRes = computeFramingMetric({
    minX: 0.13,
    maxX: 0.37,
    minY: 0.3,
    maxY: 0.64,
    centerX: 0.25,
    centerY: 0.47,
    width: 0.24,
    height: 0.34,
    eyeY: 0.42,
  });
  assert.ok(framingRes.score < 70, `Expected framing drop when off center, got ${framingRes.score}`);
  assert.equal(framingRes.label, "Move to Your Left");
});

test("3. Blinking holds previous reading without causing a score drop", () => {
  const lms = makeSyntheticLandmarks();
  const prev = computeEyeLineMetric({
    landmarks: lms,
    matrix: makeFaceMatrix({ yawDeg: 0, pitchDeg: 0 }),
    blendshapes: {},
  });
  const duringBlink = computeEyeLineMetric({
    landmarks: lms,
    matrix: makeFaceMatrix({ yawDeg: 25, pitchDeg: -22 }),
    blendshapes: { eyeBlinkLeft: 0.85, eyeBlinkRight: 0.82 },
    previousReading: prev,
  });
  assert.equal(duringBlink.score, prev.score);
  assert.equal(duringBlink.isBlinkHeld, true);
});

test("4. Webcam above screen: calibration raises eye score when looking at interviewer", () => {
  const lms = makeSyntheticLandmarks();
  // User looking 14 deg below webcam toward interviewer window on screen
  const uncalibrated = computeEyeLineMetric({
    landmarks: lms,
    matrix: makeFaceMatrix({ pitchDeg: -14 }),
    blendshapes: {},
  });
  assert.ok(uncalibrated.score < 75, `Uncalibrated -14 deg score was ${uncalibrated.score}`);

  const calSamples = Array.from({ length: 8 }, () => ({
    gazeYawDeg: 0.2,
    gazePitchDeg: uncalibrated.gazePitchDeg,
  }));
  const calResult = evaluateEyeCalibration(calSamples);
  assert.equal(calResult.ok, true);

  const calibrated = computeEyeLineMetric({
    landmarks: lms,
    matrix: makeFaceMatrix({ pitchDeg: -14 }),
    blendshapes: {},
    calibration: calResult.calibration,
  });
  assert.ok(calibrated.score > uncalibrated.score);
  assert.ok(calibrated.score >= 95, `Calibrated gaze score should be >= 95, got ${calibrated.score}`);

  // Also test rejection when > 20 deg or unstable
  const badCal = evaluateEyeCalibration([
    { gazeYawDeg: 0, gazePitchDeg: 0 },
    { gazeYawDeg: 10, gazePitchDeg: 0 },
    { gazeYawDeg: 0, gazePitchDeg: 0 },
    { gazeYawDeg: 0, gazePitchDeg: 0 },
    { gazeYawDeg: 0, gazePitchDeg: 0 },
  ]);
  assert.equal(badCal.ok, false);
});

test("5 & 6. Dark, backlit, side-lit, overexposed labels AND fair parity across darker/lighter skin tones", () => {
  const bounds = { centerX: 0.5, centerY: 0.5, width: 0.3, height: 0.42 };

  const dark = computeLightingMetric(
    makeLightingRgba(96, 72, bounds, { leftLum: 42, rightLum: 44, bgLum: 45 }),
    96,
    72,
    bounds
  );
  assert.equal(dark.label, "Face Too Dark");

  const backlit = computeLightingMetric(
    makeLightingRgba(96, 72, bounds, { leftLum: 110, rightLum: 110, bgLum: 230 }),
    96,
    72,
    bounds
  );
  assert.equal(backlit.label, "Backlit");

  const sideLit = computeLightingMetric(
    makeLightingRgba(96, 72, bounds, { leftLum: 185, rightLum: 85, bgLum: 100 }),
    96,
    72,
    bounds
  );
  assert.equal(sideLit.label, "Lit From One Side");

  const harsh = computeLightingMetric(
    makeLightingRgba(96, 72, bounds, { leftLum: 252, rightLum: 252, bgLum: 110 }),
    96,
    72,
    bounds
  );
  assert.equal(harsh.label, "Overexposed");

  // Skin-tone fairness parity: darker balanced face (~95 lum) vs lighter balanced face (~180 lum)
  const darkerSkin = computeLightingMetric(
    makeLightingRgba(96, 72, bounds, { leftLum: 95, rightLum: 96, bgLum: 110 }),
    96,
    72,
    bounds
  );
  const lighterSkin = computeLightingMetric(
    makeLightingRgba(96, 72, bounds, { leftLum: 180, rightLum: 178, bgLum: 120 }),
    96,
    72,
    bounds
  );
  assert.equal(darkerSkin.label, "Balanced Lighting");
  assert.equal(lighterSkin.label, "Balanced Lighting");
  assert.equal(darkerSkin.score, lighterSkin.score);
});

test("7. Nodding stays steady; clear swaying lowers posture score", () => {
  // Normal listening nods: translation stays within 0.3 cm while head pitches vertically
  const nodding = Array.from({ length: 12 }, (_, i) => ({
    x: 0.1 * Math.sin(i),
    y: 0.3 * Math.sin(i * 1.1),
    z: -50 + 0.3 * Math.cos(i),
    rollDeg: 1.5,
  }));
  const nodRes = computePostureMetric(nodding);
  assert.ok(nodRes.score >= 90, `Nodding should remain composed, got ${nodRes.score}`);
  assert.equal(nodRes.label, "Composed & Steady");

  // Clear horizontal swaying +-4.5 cm
  const swaying = Array.from({ length: 12 }, (_, i) => ({
    x: 4.5 * Math.sin(i * 0.7),
    y: 0.4,
    z: -50,
    rollDeg: 2.0,
  }));
  const swayRes = computePostureMetric(swaying);
  assert.ok(swayRes.score < 68, `Expected clear swaying < 68, got ${swayRes.score}`);
  assert.equal(swayRes.label, "Excessive Sway");
});

test("8. Coaching tip priority order & no-face frames counting as 0 in session summary", () => {
  const tip = selectCoachingTip({
    framing: { score: 85, label: "Well Framed" },
    lighting: { score: 45, label: "Backlit" },
    eyeLine: { score: 40, label: "Looking Sideways" },
    posture: { score: 50, label: "Excessive Sway" },
  });
  assert.equal(tip, "The background is brighter than you. Face the window or light instead.");

  const summary = summarizePresenceSession([
    { faceVisible: true, eyeLine: 100, lighting: 100, framing: 100, posture: 100, overall: 100 },
    { faceVisible: false, eyeLine: 0, lighting: 0, framing: 0, posture: 0, overall: 0 },
  ]);
  assert.equal(summary.face_detected_ratio, 50);
  assert.equal(summary.overall_visual_score, 50);
});
