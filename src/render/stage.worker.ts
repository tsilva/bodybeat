import { StageRenderer } from "./stage.ts";
import type { StageCommand, StageResponse } from "./stage-host.ts";

let stage: StageRenderer | null = null;

self.onmessage = ({ data }: MessageEvent<StageCommand>) => {
  try {
    if (data.type === "init") {
      stage = new StageRenderer(data, data.settings);
      return;
    }
    if (!stage) return;
    switch (data.type) {
      case "resize":
        stage.size(data.width, data.height);
        break;
      case "settings":
        stage.settings = data.settings;
        break;
      case "load":
        stage.load(data.map);
        break;
      case "reset":
        stage.reset();
        break;
      case "hit":
        stage.hit(data.event, data.now, data.motion);
        break;
      case "render": {
        for (const [sample, captureTime, receivedAt] of data.inputs) {
          stage.input(sample, captureTime, receivedAt - performance.timeOrigin);
        }
        const previous = stage.lastFrame;
        stage.render(data.now, data.resolved, data.active, data.practice);
        const duration =
          previous && stage.lastFrame !== previous
            ? stage.lastFrame - previous
            : null;
        self.postMessage({ type: "frame", duration } satisfies StageResponse);
        break;
      }
    }
  } catch {
    self.postMessage({ type: "error" } satisfies StageResponse);
    self.close();
  }
};
