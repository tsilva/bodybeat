/* GPU hand inference stays off the UI thread. Runtime/model assets are local. */
self.exports = {};
importScripts("../models/hands/vision_bundle.js");
let detector = null;
self.onmessage = async ({ data }) => {
  if (data.type === "init") {
    try {
      const root = new URL("../models/hands/", self.location.href).href;
      const files = await self.exports.FilesetResolver.forVisionTasks(root);
      detector = await self.exports.HandLandmarker.createFromOptions(files, {
        baseOptions: {
          modelAssetPath: root + "hand_landmarker.task",
          delegate: "GPU",
        },
        canvas: new OffscreenCanvas(640, 480),
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: data.thresholds?.detection ?? 0.35,
        minHandPresenceConfidence: data.thresholds?.presence ?? 0.35,
        minTrackingConfidence: data.thresholds?.tracking ?? 0.5,
      });
      self.postMessage({ type: "ready", backend: "webgl2 hands" });
    } catch (error) {
      self.postMessage({ type: "error", message: String(error) });
    }
  } else if (data.type === "frame") {
    const start = performance.now();
    try {
      const result = detector.detectForVideo(data.frame, data.timestamp);
      self.postMessage({
        type: "hands",
        hands: result.landmarks,
        worldHands: result.worldLandmarks,
        aspect: data.frame.width / data.frame.height,
        handedness: result.handedness,
        timestamp: data.timestamp,
        mediaTime: data.mediaTime,
        latency: performance.now() - start,
      });
    } catch (error) {
      self.postMessage({ type: "error", message: String(error) });
    } finally {
      data.frame.close();
    }
  } else if (data.type === "dispose") {
    detector?.close();
    self.close();
  }
};
