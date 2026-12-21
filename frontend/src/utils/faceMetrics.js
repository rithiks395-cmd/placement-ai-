/**
 * Pure mathematics module (zero DOM / browser globals) for live webcam presence coaching.
 * Every score is deterministic and grounded in 4x4 facial transformation matrixes,
 * iris/eye-corner landmarks, blendshapes, bounding framing, 96x72 luminance regions,
 * and 4-second 3D head coordinates in centimetres.
 */

export const PRESENCE_WEIGHTS = {
  eyeLine: 0.35,
  lighting: 0.2,
  framing: 0.2,
  posture: 0.25,
};

const RAD2DEG = 180 / Math.PI;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function median(values) {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function extractBlendshapeMap(faceBlendshapes) {
  const map = {};
  const cats = faceBlendshapes?.[0]?.categories || faceBlendshapes?.categories || [];
  for (const item of cats) {
    if (item?.categoryName) {
      map[item.categoryName] = Number(item.score || 0);
    }
  }
  return map;
}

/**
 * Extracts head yaw, pitch, roll (deg) and 3D translation in cm from MediaPipe
 * 4x4 column-major facial transformation matrix.
 * Corrects yaw and pitch for off-center sitting position relative to optical axis.
 */
export function computeHeadPoseFromMatrix(matrix) {
  const data = matrix?.data || matrix;
  if (!data || data.length < 16) return null;

  // Column-major 4x4 in MediaPipe face_geometry:
  // col 0 = right axis (0,1,2), col 1 = up axis (4,5,6), col 2 = forward +Z (8,9,10), col 3 = translation cm (12,13,14)
  const rx = data[0];
  const ry = data[1];
  const fx = data[8];
  const fy = data[9];
  const fz = data[10];
  const tx = data[12] || 0;
  const ty = data[13] || 0;
  const tz = data[14] || 0;

  if ([fx, fy, fz, rx, ry].some((v) => !Number.isFinite(v))) return null;

  // Raw face orientation in camera frame
  const rawYawDeg = Math.atan2(fx, fz) * RAD2DEG;
  const rawPitchDeg = Math.atan2(fy, Math.hypot(fx, fz)) * RAD2DEG;
  const rollDeg = Math.atan2(ry, rx) * RAD2DEG;

  // Seat offset angle: vector from face [tx, ty, tz] toward camera at [0, 0, 0] is [-tx, -ty, -tz]
  let seatYawOffsetDeg = 0;
  let seatPitchOffsetDeg = 0;
  if (Math.abs(tz) > 5) {
    seatYawOffsetDeg = Math.atan2(-tx, -tz) * RAD2DEG;
    seatPitchOffsetDeg = Math.atan2(-ty, Math.hypot(-tx, -tz)) * RAD2DEG;
  }

  return {
    yawDeg: rawYawDeg - seatYawOffsetDeg,
    pitchDeg: rawPitchDeg - seatPitchOffsetDeg,
    rawYawDeg,
    rawPitchDeg,
    rollDeg,
    positionCm: { x: tx, y: ty, z: tz },
  };
}

/**
 * Measures iris displacement between eye corners (33/133/468 & 362/263/473)
 * projected along the head's own left-right axis in aspect-corrected space.
 */
export function computeHorizontalIrisOffsetDeg(landmarks, aspectRatio = 16 / 9) {
  if (!landmarks || landmarks.length < 474) return null;

  const iso = (lm) => ({ x: lm.x * aspectRatio, y: lm.y });
  const pairs = [
    [landmarks[33], landmarks[133], landmarks[468]], // viewer-left eye
    [landmarks[362], landmarks[263], landmarks[473]], // viewer-right eye
  ];

  const offsets = [];
  for (const [leftCorner, rightCorner, iris] of pairs) {
    if (!leftCorner || !rightCorner || !iris) continue;
    const a = iso(leftCorner);
    const b = iso(rightCorner);
    const c = iso(iris);
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const len = Math.hypot(vx, vy);
    if (len < 1e-4) continue;
    const ux = vx / len;
    const uy = vy / len;
    const midX = (a.x + b.x) * 0.5;
    const midY = (a.y + b.y) * 0.5;
    // Normalized displacement in [-1, 1] along eye axis
    const proj = ((c.x - midX) * ux + (c.y - midY) * uy) / (len * 0.5);
    offsets.push(clamp(proj, -1, 1));
  }

  if (offsets.length === 0) return null;
  const meanOffset = offsets.reduce((s, v) => s + v, 0) / offsets.length;
  // Positive projection means iris shifted toward image right (+X camera / subject left).
  // Calibrated ~36 deg across full corner excursion.
  return meanOffset * 36.0;
}

/**
 * Eye Line Alignment (35% weight):
 * Combines matrix head orientation + horizontal iris + vertical blendshapes (with pitch cancellation),
 * pauses updates during blinks (> 0.5), supports neutral gaze calibration, and applies the exact decay formula.
 */
export function computeEyeLineMetric({
  landmarks,
  matrix,
  blendshapes,
  aspectRatio = 16 / 9,
  calibration = null,
  previousReading = null,
}) {
  if (!landmarks || landmarks.length < 468 || !matrix) return null;

  const bmap = Array.isArray(blendshapes) || blendshapes?.categories
    ? extractBlendshapeMap(blendshapes)
    : blendshapes || {};

  const blinkAvg = ((bmap.eyeBlinkLeft || 0) + (bmap.eyeBlinkRight || 0)) * 0.5;
  if (blinkAvg > 0.5) {
    // During blink, preserve previous valid reading cleanly; never fabricate a drop.
    return previousReading ? { ...previousReading, isBlinkHeld: true } : null;
  }

  const headPose = computeHeadPoseFromMatrix(matrix);
  if (!headPose) return null;

  const irisYawDeg = computeHorizontalIrisOffsetDeg(landmarks, aspectRatio) || 0;
  const lookUp = ((bmap.eyeLookUpLeft || 0) + (bmap.eyeLookUpRight || 0)) * 0.5;
  const lookDown = ((bmap.eyeLookDownLeft || 0) + (bmap.eyeLookDownRight || 0)) * 0.5;

  // Cancel false eyelid/iris blendshape leak caused solely by head pitch (looking down raises upper lid exposure -> false eyeLookUp)
  const downTiltUpLeak = clamp((-headPose.pitchDeg / 45.0) * 0.65, 0, 0.45);
  const upTiltDownLeak = clamp((headPose.pitchDeg / 45.0) * 0.65, 0, 0.45);
  const adjLookUp = Math.max(0, lookUp - downTiltUpLeak);
  const adjLookDown = Math.max(0, lookDown - upTiltDownLeak);
  const compensatedEyeVertDeg = (adjLookUp - adjLookDown) * 28.0;

  const gazeYawDeg = headPose.yawDeg + irisYawDeg;
  const gazePitchDeg = headPose.pitchDeg + compensatedEyeVertDeg;

  const relYaw = gazeYawDeg - (calibration?.yawDeg || 0);
  const relPitch = gazePitchDeg - (calibration?.pitchDeg || 0);
  const angleDeg = Math.hypot(relYaw, relPitch);

  let score = 100;
  if (angleDeg > 6) {
    const excess = angleDeg - 6;
    score = 100 * Math.pow(0.5, Math.pow(excess / 9, 2));
  }
  score = Math.round(clamp(score, 0, 100));

  let label = "On Eye Line";
  if (angleDeg > 9.5) {
    if (Math.abs(relYaw) >= Math.abs(relPitch)) {
      label = "Looking Sideways";
    } else {
      label = relPitch < 0 ? "Looking Down" : "Looking Up";
    }
  }

  return {
    score,
    label,
    angleDeg,
    gazeYawDeg,
    gazePitchDeg,
    relYawDeg: relYaw,
    relPitchDeg: relPitch,
    headPose,
    isBlinkHeld: false,
  };
}

/**
 * Validates and computes 2-second neutral gaze calibration.
 * Rejects if < 5 samples, spread > 5 deg, or neutral gaze > 20 deg from camera.
 */
export function evaluateEyeCalibration(samples) {
  if (!samples || samples.length < 5) {
    return {
      ok: false,
      reason: "insufficient_samples",
      message: "Fewer than 5 clear gaze samples captured. Hold still and retry.",
    };
  }
  const yaws = samples.map((s) => s.gazeYawDeg);
  const pitches = samples.map((s) => s.gazePitchDeg);
  const medYaw = median(yaws);
  const medPitch = median(pitches);

  const maxSpread = Math.max(
    ...samples.map((s) => Math.hypot(s.gazeYawDeg - medYaw, s.gazePitchDeg - medPitch))
  );
  if (maxSpread > 5.0) {
    return {
      ok: false,
      reason: "unstable",
      message: `Gaze spread (${maxSpread.toFixed(1)}°) exceeded 5°. Hold still and retry.`,
    };
  }

  const dist = Math.hypot(medYaw, medPitch);
  if (dist > 20.0) {
    return {
      ok: false,
      reason: "too_far",
      message: `Neutral gaze is ${dist.toFixed(1)}° from camera (> 20° limit). Center your setup slightly and retry.`,
    };
  }

  return {
    ok: true,
    calibration: {
      yawDeg: medYaw,
      pitchDeg: medPitch,
      sampleCount: samples.length,
    },
    message: `Calibrated neutral eye line (${medYaw.toFixed(1)}°, ${medPitch.toFixed(1)}°).`,
  };
}

export function extractFaceBounds(landmarks) {
  if (!landmarks || landmarks.length < 468) return null;
  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (let i = 0; i < 468; i += 1) {
    const p = landmarks[i];
    if (!p) continue;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const eyeIndices = [33, 133, 362, 263];
  const eyeYs = eyeIndices.map((idx) => landmarks[idx]?.y).filter((v) => typeof v === "number");
  const eyeY = eyeYs.length ? eyeYs.reduce((a, b) => a + b, 0) / eyeYs.length : (minY + maxY) * 0.42;

  return {
    minX,
    maxX,
    minY,
    maxY,
    centerX: (minX + maxX) * 0.5,
    centerY: (minY + maxY) * 0.5,
    width: Math.max(0.01, maxX - minX),
    height: Math.max(0.01, maxY - minY),
    eyeY,
  };
}

/**
 * Lighting Quality (20% weight) on 96x72 RGBA buffer:
 * Compares face ellipse pixels against side/above background pixels.
 * Luminance = 0.299R + 0.587G + 0.114B.
 */
export function computeLightingMetric(rgba, width, height, faceBounds) {
  if (!rgba || !width || !height || !faceBounds) return null;

  const cx = faceBounds.centerX * width;
  const cy = faceBounds.centerY * height;
  const rx = Math.max(4, faceBounds.width * 0.46 * width);
  const ry = Math.max(5, faceBounds.height * 0.48 * height);

  let faceSum = 0;
  let faceCount = 0;
  let leftSum = 0;
  let leftCount = 0;
  let rightSum = 0;
  let rightCount = 0;
  let blownCount = 0;
  let bgSum = 0;
  let bgCount = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const lum =
        0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];

      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      const distSq = nx * nx + ny * ny;

      if (distSq <= 1.0) {
        faceSum += lum;
        faceCount += 1;
        if (lum > 248) blownCount += 1;
        if (x < cx) {
          leftSum += lum;
          leftCount += 1;
        } else {
          rightSum += lum;
          rightCount += 1;
        }
      } else if (distSq > 1.38 && y <= cy + ry * 0.9) {
        bgSum += lum;
        bgCount += 1;
      }
    }
  }

  if (faceCount < 16) return null;

  const faceAvg = faceSum / faceCount;
  const bgAvg = bgCount > 0 ? bgSum / bgCount : faceAvg;
  const leftAvg = leftCount > 0 ? leftSum / leftCount : faceAvg;
  const rightAvg = rightCount > 0 ? rightSum / rightCount : faceAvg;
  const clippedRatio = blownCount / faceCount;
  const sideDiffRatio =
    Math.abs(leftAvg - rightAvg) / Math.max(faceAvg, leftAvg, rightAvg, 25);

  const penalties = [];
  if (faceAvg < 70) {
    penalties.push({
      label: "Face Too Dark",
      penalty: clamp((70 - faceAvg) * 1.15, 0, 68),
    });
  }
  if (faceAvg > 205 || clippedRatio > 0.03) {
    const pMean = Math.max(0, (faceAvg - 205) * 1.15);
    const pClip = Math.max(0, (clippedRatio - 0.03) * 320);
    penalties.push({
      label: "Overexposed",
      penalty: clamp(Math.max(pMean, pClip), 0, 68),
    });
  }
  if (bgAvg - faceAvg > 50) {
    penalties.push({
      label: "Backlit",
      penalty: clamp((bgAvg - faceAvg - 50) * 0.78, 0, 62),
    });
  }
  if (sideDiffRatio > 0.25) {
    penalties.push({
      label: "Lit From One Side",
      penalty: clamp((sideDiffRatio - 0.25) * 125, 0, 58),
    });
  }

  const totalPenalty = penalties.reduce((acc, p) => acc + p.penalty, 0);
  const score = Math.round(clamp(100 - totalPenalty, 0, 100));
  const worst =
    penalties.sort((a, b) => b.penalty - a.penalty)[0]?.label ||
    "Balanced Lighting";

  return {
    score,
    label: worst,
    faceAvg: Math.round(faceAvg * 10) / 10,
    bgAvg: Math.round(bgAvg * 10) / 10,
    clippedRatio: Math.round(clippedRatio * 1000) / 1000,
    sideDiffRatio: Math.round(sideDiffRatio * 1000) / 1000,
  };
}

/**
 * Framing (20% weight):
 * Centred horizontally +-5%, eyes at 42% +-8%, face height 24%..60%, -25 if clipped.
 * Directions are computed from the person's own POV (unmirrored raw webcam sensor:
 * sensor-left x < 0.5 is user's right side, so move to user's left).
 */
export function computeFramingMetric(faceBounds, { isMirrored = false } = {}) {
  if (!faceBounds) return null;

  const issues = [];
  let totalPenalty = 0;

  const dx = faceBounds.centerX - 0.5;
  if (Math.abs(dx) > 0.05) {
    const p = (Math.abs(dx) - 0.05) * 260;
    totalPenalty += p;
    const goUserLeft = isMirrored ? dx > 0 : dx < 0;
    issues.push({
      penalty: p,
      label: goUserLeft ? "Move to Your Left" : "Move to Your Right",
    });
  }

  const dy = faceBounds.eyeY - 0.42;
  if (Math.abs(dy) > 0.08) {
    const p = (Math.abs(dy) - 0.08) * 220;
    totalPenalty += p;
    issues.push({
      penalty: p,
      label: dy > 0 ? "Sit Taller / Tilt Camera Down" : "Tilt Camera Up",
    });
  }

  if (faceBounds.height < 0.24) {
    const p = (0.24 - faceBounds.height) * 230;
    totalPenalty += p;
    issues.push({ penalty: p, label: "Move Closer" });
  } else if (faceBounds.height > 0.6) {
    const p = (faceBounds.height - 0.6) * 190;
    totalPenalty += p;
    issues.push({ penalty: p, label: "Move Back" });
  }

  const isCutOff =
    faceBounds.minX < 0.015 ||
    faceBounds.maxX > 0.985 ||
    faceBounds.minY < 0.015 ||
    faceBounds.maxY > 0.985;

  if (isCutOff) {
    totalPenalty += 25;
  }

  const score = Math.round(clamp(100 - totalPenalty, 0, 100));
  const worst =
    issues.sort((a, b) => b.penalty - a.penalty)[0]?.label ||
    (isCutOff ? "Move Back" : "Well Framed");

  return {
    score,
    label: score >= 82 && !isCutOff ? "Well Framed" : worst,
    isCutOff,
  };
}

/**
 * Posture (25% weight):
 * Evaluates 4-second window of 3D head positions in cm (depth z weighted 0.4) and head roll angle.
 * Allows 0.6 cm sway & 7 deg tilt before deducting; ignores pitch-based nodding.
 */
export function computePostureMetric(history) {
  if (!history || history.length < 2) return null;

  const medX = median(history.map((h) => h.x));
  const medY = median(history.map((h) => h.y));
  const medZ = median(history.map((h) => h.z));

  let sumSq = 0;
  for (const h of history) {
    const dx = h.x - medX;
    const dy = h.y - medY;
    const dz = (h.z - medZ) * 0.4;
    sumSq += dx * dx + dy * dy + dz * dz;
  }
  const rmsSwayCm = Math.sqrt(sumSq / history.length);
  const absRolls = history.map((h) => Math.abs(h.rollDeg || 0));
  const medRollDeg = median(absRolls) || 0;

  const swayPenalty = Math.max(0, rmsSwayCm - 0.6) * 16.5;
  const tiltPenalty = Math.max(0, medRollDeg - 7.0) * 2.8;
  const score = Math.round(clamp(100 - swayPenalty - tiltPenalty, 0, 100));

  let label = "Composed & Steady";
  if (score < 80) {
    if (tiltPenalty > swayPenalty && tiltPenalty >= 6) {
      label = "Head Tilted";
    } else if (rmsSwayCm > 2.4) {
      label = "Excessive Sway";
    } else {
      label = "Moving Around";
    }
  }

  return {
    score,
    label,
    rmsSwayCm: Math.round(rmsSwayCm * 100) / 100,
    medianRollDeg: Math.round(medRollDeg * 10) / 10,
  };
}

export function computeOverallPresenceScore({ eyeLine, lighting, framing, posture }) {
  const parts = [
    [eyeLine, PRESENCE_WEIGHTS.eyeLine],
    [lighting, PRESENCE_WEIGHTS.lighting],
    [framing, PRESENCE_WEIGHTS.framing],
    [posture, PRESENCE_WEIGHTS.posture],
  ].filter(([val]) => typeof val === "number" && Number.isFinite(val));

  if (parts.length === 0) return null;
  const wSum = parts.reduce((acc, [, w]) => acc + w, 0);
  const vSum = parts.reduce((acc, [v, w]) => acc + v * w, 0);
  return Math.round(vSum / wSum);
}

/**
 * Returns ONE coaching cue at a time in priority order:
 * framing < 70 -> lighting < 65 -> eye line < 60 -> posture < 68 -> praise.
 */
export function selectCoachingTip({ eyeLine, lighting, framing, posture }) {
  if (framing && framing.score !== null && framing.score < 70) {
    if (framing.label === "Move to Your Left") {
      return "You are slightly off-center. Move to your left so your face sits centered.";
    }
    if (framing.label === "Move to Your Right") {
      return "You are slightly off-center. Move to your right so your face sits centered.";
    }
    if (framing.label === "Move Closer") {
      return "Move closer so your head fills about a third of the frame.";
    }
    if (framing.label === "Move Back") {
      return "Move back slightly so your head is not clipped near the frame edge.";
    }
    return `${framing.label} so your eyes align naturally in the upper half of the frame.`;
  }

  if (lighting && lighting.score !== null && lighting.score < 65) {
    if (lighting.label === "Backlit") {
      return "The background is brighter than you. Face the window or light instead.";
    }
    if (lighting.label === "Face Too Dark") {
      return "Your face is underlit. Turn on a front desk lamp or face a soft light.";
    }
    if (lighting.label === "Overexposed") {
      return "Direct glare is washing out facial detail. Soften or angle your front light.";
    }
    return "One side of your face is noticeably darker. Add balanced light from the front.";
  }

  if (eyeLine && eyeLine.score !== null && eyeLine.score < 60) {
    return "Look toward the camera or interviewer's eyes; use 'Calibrate eye line' if your webcam sits above your screen.";
  }

  if (posture && posture.score !== null && posture.score < 68) {
    if (posture.label === "Head Tilted") {
      return "Your head is tilted — level your head naturally toward the lens (head-only cue).";
    }
    return "Steady your head movement; subtle breathing and nods are fine, avoid swaying (head-only cue).";
  }

  return "Balanced framing, lighting, eye line, and steady head posture.";
}

export function summarizePresenceSession(timelineFrames, { eyeCalibrated = false, sampleIntervalMs = 150 } = {}) {
  const total = timelineFrames?.length || 0;
  if (total === 0) {
    return {
      camera_enabled: false,
      samples_analyzed: 0,
      duration_tracked_seconds: 0,
      eye_calibrated: eyeCalibrated,
      overall_visual_score: null,
      eye_camera_alignment: null,
      lighting_clarity: null,
      framing_presence: null,
      posture_stability: null,
      face_detected_ratio: 0,
      strengths: [],
      improvements: [],
      privacy_note: "Camera not enabled; local-only coaching metrics were not collected.",
    };
  }

  let visible = 0;
  let eyeSum = 0;
  let lightSum = 0;
  let frameSum = 0;
  let postureSum = 0;
  let overallSum = 0;

  // No-face frames count as 0 in session average per specification
  for (const fr of timelineFrames) {
    if (fr.faceVisible) {
      visible += 1;
      eyeSum += fr.eyeLine ?? 0;
      lightSum += fr.lighting ?? 0;
      frameSum += fr.framing ?? 0;
      postureSum += fr.posture ?? 0;
      overallSum += fr.overall ?? 0;
    }
  }

  const eyeAvg = Math.round((eyeSum / total) * 10) / 10;
  const lightAvg = Math.round((lightSum / total) * 10) / 10;
  const frameAvg = Math.round((frameSum / total) * 10) / 10;
  const postureAvg = Math.round((postureSum / total) * 10) / 10;
  const overallAvg = Math.round((overallSum / total) * 10) / 10;
  const faceVisiblePct = Math.round((visible / total) * 100);

  const labels = [
    ["Eye-line alignment", eyeAvg],
    ["Lighting balance", lightAvg],
    ["Camera framing", frameAvg],
    ["Head posture steadiness", postureAvg],
  ];

  const strengths = labels
    .filter(([, s]) => s >= 75)
    .map(([name, s]) => `${name} scored ${s}/100`);
  const improvements = labels
    .filter(([, s]) => s < 75)
    .map(([name, s]) => `${name} (${s}/100) could be improved`);

  return {
    camera_enabled: true,
    samples_analyzed: total,
    duration_tracked_seconds: Math.round((total * sampleIntervalMs) / 1000),
    eye_calibrated: Boolean(eyeCalibrated),
    overall_visual_score: overallAvg,
    eye_camera_alignment: eyeAvg,
    lighting_clarity: lightAvg,
    framing_presence: frameAvg,
    posture_stability: postureAvg,
    face_detected_ratio: faceVisiblePct,
    strengths,
    improvements,
    privacy_note:
      "Analyzed locally on your device via self-hosted MediaPipe FaceLandmarker. Coaching hints only — not a measure of personality, honesty, or confidence.",
  };
}
