import { FilesetResolver, FaceLandmarker } from "@mediapipe/tasks-vision";

let sharedPromise = null;
let sharedInstance = null;

/**
 * Lazily loads MediaPipe FaceLandmarker from self-hosted origin assets ONLY when
 * camera analysis is first enabled. Attempts GPU delegate first, then falls back to CPU.
 */
export async function getSharedFaceLandmarker() {
  if (sharedInstance) {
    return { landmarker: sharedInstance, delegate: sharedInstance.__delegate || "GPU" };
  }
  if (!sharedPromise) {
    sharedPromise = (async () => {
      const filesetResolver = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      const baseModelPath = "/mediapipe/models/face_landmarker.task";
      const commonOptions = {
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };

      try {
        const gpuInstance = await FaceLandmarker.createFromOptions(filesetResolver, {
          ...commonOptions,
          baseOptions: {
            modelAssetPath: baseModelPath,
            delegate: "GPU",
          },
        });
        gpuInstance.__delegate = "GPU";
        sharedInstance = gpuInstance;
        return { landmarker: sharedInstance, delegate: "GPU" };
      } catch {
        const cpuInstance = await FaceLandmarker.createFromOptions(filesetResolver, {
          ...commonOptions,
          baseOptions: {
            modelAssetPath: baseModelPath,
            delegate: "CPU",
          },
        });
        cpuInstance.__delegate = "CPU";
        sharedInstance = cpuInstance;
        return { landmarker: sharedInstance, delegate: "CPU" };
      }
    })().catch((err) => {
      sharedPromise = null;
      throw err;
    });
  }
  return sharedPromise;
}
