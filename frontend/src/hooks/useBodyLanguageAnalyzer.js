import { useCallback, useEffect, useRef, useState } from "react";
import { getSharedFaceLandmarker } from "../utils/faceLandmarker";
import {
  computeEyeLineMetric,
  computeFramingMetric,
  computeLightingMetric,
  computeOverallPresenceScore,
  computePostureMetric,
  evaluateEyeCalibration,
  extractBlendshapeMap,
  extractFaceBounds,
  selectCoachingTip,
  summarizePresenceSession,
} from "../utils/faceMetrics";

const SAMPLE_INTERVAL_MS = 150;
const UI_UPDATE_EVERY_N = 3;
const DROPOUT_GRACE_SAMPLES = 4;
const POSTURE_WINDOW_MS = 4000;
const CALIBRATION_DURATION_MS = 2000;

const INITIAL_METRICS = {
  active: false,
  status: "off", // off | loading | measuring | ready | no_face | unavailable
  delegate: "",
  overallVisualScore: null,
  eyeAlignment: null,
  eyeLabel: "Measuring",
  lightingClarity: null,
  lightingLabel: "Measuring",
  framingPresence: null,
  framingLabel: "Measuring",
  postureStability: null,
  postureLabel: "Measuring",
  liveTip: "Enable camera for local, private eye-line, lighting, framing, and head posture coaching.",
  samplesAnalyzed: 0,
  calibrationState: "idle", // idle | calibrating | calibrated | rejected
  calibrationMessage: "",
};

const ema = (prev, next) =>
  typeof prev === "number" && Number.isFinite(prev) ? prev * 0.7 + next * 0.3 : next;

export function useBodyLanguageAnalyzer({ videoRef, enabled }) {
  const [metrics, setMetrics] = useState(INITIAL_METRICS);

  const canvasRef = useRef(null);
  const smoothedRef = useRef(null);
  const prevEyeRef = useRef(null);
  const postureHistoryRef = useRef([]);
  const timelineRef = useRef([]);
  const calibrationRef = useRef(null);
  const calibSessionRef = useRef({ active: false, startedAt: 0, samples: [] });
  const dropoutStreakRef = useRef(0);
  const sampleTickRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);

  const clearTrackedState = useCallback(() => {
    smoothedRef.current = null;
    prevEyeRef.current = null;
    postureHistoryRef.current = [];
    dropoutStreakRef.current = 0;
  }, []);

  const resetVisualMetrics = useCallback(() => {
    clearTrackedState();
    timelineRef.current = [];
    calibrationRef.current = null;
    calibSessionRef.current = { active: false, startedAt: 0, samples: [] };
    sampleTickRef.current = 0;
    lastVideoTimeRef.current = -1;
    setMetrics(INITIAL_METRICS);
  }, [clearTrackedState]);

  const calibrateEyeLine = useCallback(() => {
    if (!enabled) return;
    calibSessionRef.current = {
      active: true,
      startedAt: performance.now(),
      samples: [],
    };
    setMetrics((m) => ({
      ...m,
      calibrationState: "calibrating",
      calibrationMessage: "Hold steady and look at the interviewer's face for 2 seconds...",
    }));
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      // Clear eye calibration when camera turns off
      calibrationRef.current = null;
      calibSessionRef.current = { active: false, startedAt: 0, samples: [] };
      clearTrackedState();
      setMetrics((m) => ({
        ...INITIAL_METRICS,
        samplesAnalyzed: timelineRef.current.length,
      }));
      return undefined;
    }

    let cancelled = false;
    let intervalId = null;

    if (!canvasRef.current) {
      const c = document.createElement("canvas");
      c.width = 96;
      c.height = 72;
      canvasRef.current = c;
    }
    const ctx = canvasRef.current.getContext("2d", { willReadFrequently: true });

    setMetrics((m) => ({
      ...m,
      active: true,
      status: "loading",
      calibrationState: calibrationRef.current ? "calibrated" : "idle",
      liveTip: "Loading self-hosted FaceLandmarker model locally...",
    }));

    getSharedFaceLandmarker()
      .then(({ landmarker, delegate }) => {
        if (cancelled) return;

        setMetrics((m) => ({
          ...m,
          active: true,
          status: "measuring",
          delegate,
          liveTip: "Measuring presence metrics from your webcam...",
        }));

        intervalId = setInterval(() => {
          if (cancelled) return;
          const video = videoRef?.current;
          if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
            return;
          }

          // Skip identical repeated frames cleanly
          if (video.currentTime === lastVideoTimeRef.current) {
            return;
          }
          lastVideoTimeRef.current = video.currentTime;

          const nowMs = performance.now();
          let result = null;
          try {
            result = landmarker.detectForVideo(video, nowMs);
          } catch {
            return;
          }

          const landmarks = result?.faceLandmarks?.[0];
          const matrix = result?.facialTransformationMatrixes?.[0];
          const blendshapes = result?.faceBlendshapes;

          if (!landmarks || !matrix) {
            dropoutStreakRef.current += 1;
            if (dropoutStreakRef.current < DROPOUT_GRACE_SAMPLES) {
              return;
            }
            // >= 4 consecutive dropouts: show No Face, clear smoothed values, record 0 in timeline
            clearTrackedState();
            timelineRef.current.push({
              faceVisible: false,
              eyeLine: 0,
              lighting: 0,
              framing: 0,
              posture: 0,
              overall: 0,
            });
            setMetrics((m) => ({
              ...m,
              active: true,
              status: "no_face",
              overallVisualScore: null,
              eyeAlignment: null,
              eyeLabel: "No Face",
              lightingClarity: null,
              lightingLabel: "No Face",
              framingPresence: null,
              framingLabel: "No Face",
              postureStability: null,
              postureLabel: "No Face",
              samplesAnalyzed: timelineRef.current.length,
              liveTip: "No face detected in frame. Center yourself cleanly in view of the camera.",
            }));
            return;
          }

          dropoutStreakRef.current = 0;
          const aspectRatio = video.videoWidth / video.videoHeight;
          const faceBounds = extractFaceBounds(landmarks);
          const bmap = extractBlendshapeMap(blendshapes);

          const eyeRes = computeEyeLineMetric({
            landmarks,
            matrix,
            blendshapes: bmap,
            aspectRatio,
            calibration: calibrationRef.current,
            previousReading: prevEyeRef.current,
          });
          if (eyeRes && !eyeRes.isBlinkHeld) {
            prevEyeRef.current = eyeRes;
          }

          // Handle active 2-second calibration recording
          let nextCalibState = calibrationRef.current ? "calibrated" : "idle";
          let nextCalibMsg = "";
          if (calibSessionRef.current.active) {
            if (eyeRes && !eyeRes.isBlinkHeld) {
              calibSessionRef.current.samples.push({
                gazeYawDeg: eyeRes.gazeYawDeg,
                gazePitchDeg: eyeRes.gazePitchDeg,
              });
            }
            if (nowMs - calibSessionRef.current.startedAt >= CALIBRATION_DURATION_MS) {
              const evalCalib = evaluateEyeCalibration(calibSessionRef.current.samples);
              calibSessionRef.current.active = false;
              if (evalCalib.ok) {
                calibrationRef.current = evalCalib.calibration;
                nextCalibState = "calibrated";
                nextCalibMsg = evalCalib.message;
              } else {
                nextCalibState = "rejected";
                nextCalibMsg = evalCalib.message;
              }
            } else {
              nextCalibState = "calibrating";
              nextCalibMsg = "Calibrating eye line (2s)... hold gaze steady on interviewer.";
            }
          }

          // Snapshot frame to 96x72 canvas for face vs background luminance
          let lightRes = null;
          if (ctx) {
            ctx.drawImage(video, 0, 0, 96, 72);
            const imgData = ctx.getImageData(0, 0, 96, 72);
            lightRes = computeLightingMetric(imgData.data, 96, 72, faceBounds);
          }

          const frameRes = computeFramingMetric(faceBounds, { isMirrored: false });

          // Append 3D position to 4-second sliding posture window
          if (eyeRes?.headPose?.positionCm) {
            postureHistoryRef.current.push({
              t: nowMs,
              ...eyeRes.headPose.positionCm,
              rollDeg: eyeRes.headPose.rollDeg,
            });
            postureHistoryRef.current = postureHistoryRef.current.filter(
              (item) => nowMs - item.t <= POSTURE_WINDOW_MS
            );
          }
          const postureRes = computePostureMetric(postureHistoryRef.current);

          const rawEye = eyeRes?.score ?? null;
          const rawLight = lightRes?.score ?? null;
          const rawFrame = frameRes?.score ?? null;
          const rawPosture = postureRes?.score ?? null;
          const rawOverall = computeOverallPresenceScore({
            eyeLine: rawEye,
            lighting: rawLight,
            framing: rawFrame,
            posture: rawPosture,
          });

          const prevS = smoothedRef.current || {};
          const nextSmoothed = {
            eye: rawEye !== null ? Math.round(ema(prevS.eye, rawEye)) : prevS.eye ?? null,
            lighting:
              rawLight !== null ? Math.round(ema(prevS.lighting, rawLight)) : prevS.lighting ?? null,
            framing:
              rawFrame !== null ? Math.round(ema(prevS.framing, rawFrame)) : prevS.framing ?? null,
            posture:
              rawPosture !== null ? Math.round(ema(prevS.posture, rawPosture)) : prevS.posture ?? null,
          };
          nextSmoothed.overall = computeOverallPresenceScore({
            eyeLine: nextSmoothed.eye,
            lighting: nextSmoothed.lighting,
            framing: nextSmoothed.framing,
            posture: nextSmoothed.posture,
          });
          smoothedRef.current = nextSmoothed;

          timelineRef.current.push({
            faceVisible: true,
            eyeLine: nextSmoothed.eye,
            lighting: nextSmoothed.lighting,
            framing: nextSmoothed.framing,
            posture: nextSmoothed.posture,
            overall: nextSmoothed.overall,
          });

          sampleTickRef.current += 1;
          const shouldPushUi =
            sampleTickRef.current === 1 ||
            sampleTickRef.current % UI_UPDATE_EVERY_N === 0 ||
            nextCalibState === "calibrated" ||
            nextCalibState === "rejected";

          if (shouldPushUi) {
            const tip = selectCoachingTip({
              eyeLine: eyeRes ? { ...eyeRes, score: nextSmoothed.eye } : null,
              lighting: lightRes ? { ...lightRes, score: nextSmoothed.lighting } : null,
              framing: frameRes ? { ...frameRes, score: nextSmoothed.framing } : null,
              posture: postureRes ? { ...postureRes, score: nextSmoothed.posture } : null,
            });
            setMetrics((m) => ({
              ...m,
              active: true,
              status: "ready",
              delegate,
              overallVisualScore: nextSmoothed.overall,
              eyeAlignment: nextSmoothed.eye,
              eyeLabel: eyeRes?.label || "Measuring",
              lightingClarity: nextSmoothed.lighting,
              lightingLabel: lightRes?.label || "Measuring",
              framingPresence: nextSmoothed.framing,
              framingLabel: frameRes?.label || "Measuring",
              postureStability: nextSmoothed.posture,
              postureLabel: postureRes?.label || (nextSmoothed.posture === null ? "Measuring" : "Composed & Steady"),
              liveTip: tip,
              samplesAnalyzed: timelineRef.current.length,
              calibrationState: nextCalibState,
              calibrationMessage: nextCalibMsg || m.calibrationMessage,
            }));
          }
        }, SAMPLE_INTERVAL_MS);
      })
      .catch((err) => {
        if (cancelled) return;
        setMetrics((m) => ({
          ...m,
          active: false,
          status: "unavailable",
          overallVisualScore: null,
          eyeAlignment: null,
          eyeLabel: "Unavailable",
          lightingClarity: null,
          lightingLabel: "Unavailable",
          framingPresence: null,
          framingLabel: "Unavailable",
          postureStability: null,
          postureLabel: "Unavailable",
          liveTip:
            err?.message ||
            "Face tracking unavailable on this device. Your AI interview continues normally.",
        }));
      });

    return () => {
      cancelled = true;
      if (intervalId) clearInterval(intervalId);
    };
  }, [enabled, videoRef, clearTrackedState]);

  const getSessionSummary = useCallback(
    () =>
      summarizePresenceSession(timelineRef.current, {
        eyeCalibrated: Boolean(calibrationRef.current),
        sampleIntervalMs: SAMPLE_INTERVAL_MS,
      }),
    []
  );

  return {
    metrics,
    calibrateEyeLine,
    resetVisualMetrics,
    getSessionSummary,
  };
}
