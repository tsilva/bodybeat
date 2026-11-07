import type { GameEngine } from "../core/engine.ts";
import type {
  Beatmap,
  CutMotion,
  GameEvent,
  InputSample,
  Settings,
} from "../core/types.ts";
import type { StageRenderer } from "./stage.ts";

const MAX_BUFFERED_INPUTS = 8;

type StageInput = [
  sample: InputSample,
  captureTime: number | undefined,
  receivedAt: number,
];

export type StageCommand =
  | {
      type: "init";
      canvas: OffscreenCanvas;
      pixelRatio: number;
      width: number;
      height: number;
      settings: Settings;
    }
  | { type: "resize"; width: number; height: number }
  | { type: "settings"; settings: Settings }
  | { type: "load"; map: Beatmap }
  | { type: "reset" }
  | { type: "hit"; event: GameEvent; now: number; motion?: CutMotion }
  | {
      type: "render";
      now: number;
      resolved: ReadonlyMap<string, unknown> | null;
      active: boolean;
      practice: boolean;
      inputs: StageInput[];
    };

export type StageResponse =
  | { type: "frame"; duration: number | null }
  | { type: "error" };

export class StageHost {
  private worker: Worker | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private observer: ResizeObserver | null = null;
  private local: StageRenderer | null = null;
  private frameInFlight = false;
  private disposed = false;
  private workerFrameTimes: number[] = [];
  private map: Beatmap | null = null;
  private latestInput: StageInput | null = null;
  private pendingInputs: StageInput[] = [];

  private root: HTMLElement;
  private currentSettings: Settings;
  private onError: (error: unknown) => void;

  constructor(
    root: HTMLElement,
    currentSettings: Settings,
    onError: (error: unknown) => void,
  ) {
    this.root = root;
    this.currentSettings = currentSettings;
    this.onError = onError;
    const canvas = root.ownerDocument.createElement("canvas");
    if (typeof Worker === "undefined" || !canvas.transferControlToOffscreen) {
      void this.recover();
      return;
    }

    try {
      const worker = new Worker(new URL("./stage.worker.ts", import.meta.url), {
        type: "module",
      });
      this.worker = worker;
      const surface = canvas.transferControlToOffscreen();
      this.canvas = canvas;
      canvas.style.width = canvas.style.height = "100%";
      root.appendChild(canvas);
      worker.onmessage = ({ data }: MessageEvent<StageResponse>) => {
        if (this.worker !== worker) return;
        if (data.type === "error") {
          void this.recover();
          return;
        }
        this.frameInFlight = false;
        if (data.duration !== null) {
          this.workerFrameTimes.push(data.duration);
          if (this.workerFrameTimes.length > 240) this.workerFrameTimes.shift();
        }
      };
      worker.onerror = (event) => {
        event.preventDefault();
        if (this.worker === worker) void this.recover();
      };
      const size = () => ({
        width: root.clientWidth,
        height: root.clientHeight,
      });
      worker.postMessage(
        {
          type: "init",
          canvas: surface,
          pixelRatio: devicePixelRatio,
          settings: currentSettings,
          ...size(),
        } satisfies StageCommand,
        [surface],
      );
      this.observer = new ResizeObserver(() =>
        this.send({ type: "resize", ...size() }),
      );
      this.observer.observe(root);
    } catch {
      void this.recover();
    }
  }

  private send(command: StageCommand) {
    this.worker?.postMessage(command);
  }

  private stopWorker() {
    this.observer?.disconnect();
    this.worker?.terminate();
    this.canvas?.remove();
    this.worker = null;
  }

  private async recover() {
    this.stopWorker();
    try {
      const { StageRenderer } = await import("./stage.ts");
      if (this.disposed) return;
      const stage = new StageRenderer(this.root, this.settings);
      if (this.map) stage.load(this.map);
      if (this.latestInput) {
        const [sample, captureTime, receivedAt] = this.latestInput;
        stage.input(sample, captureTime, receivedAt - performance.timeOrigin);
      }
      this.local = stage;
    } catch (error) {
      if (!this.disposed) this.onError(error);
    }
  }

  set settings(settings: Settings) {
    this.currentSettings = settings;
    if (this.local) this.local.settings = settings;
    this.send({ type: "settings", settings });
  }

  get settings() {
    return this.currentSettings;
  }

  get frameTimes() {
    return this.local?.frameTimes ?? this.workerFrameTimes;
  }

  input(sample: InputSample, captureTime?: number) {
    if (this.local) {
      this.local.input(sample, captureTime);
      return;
    }
    const input: StageInput = [
      sample,
      captureTime,
      performance.timeOrigin + performance.now(),
    ];
    this.latestInput = input;
    this.pendingInputs.push(input);
    if (this.pendingInputs.length > MAX_BUFFERED_INPUTS)
      this.pendingInputs.shift();
  }

  load(map: Beatmap) {
    this.map = map;
    this.local?.load(map);
    this.send({ type: "load", map });
  }

  hit(event: GameEvent, now: number, motion?: CutMotion) {
    this.local?.hit(event, now, motion);
    this.send({ type: "hit", event, now, motion });
  }

  reset() {
    this.map = null;
    this.latestInput = null;
    this.pendingInputs = [];
    this.local?.reset();
    this.send({ type: "reset" });
  }

  render(
    now: number,
    engine: GameEngine | null,
    active: boolean,
    practice = false,
  ) {
    const resolved = engine?.resolved ?? null;
    if (this.local) {
      this.local.render(now, resolved, active, practice);
    } else if (this.worker && !this.frameInFlight) {
      this.frameInFlight = true;
      this.send({
        type: "render",
        now,
        resolved,
        active,
        practice,
        inputs: this.pendingInputs,
      });
      this.pendingInputs = [];
    }
  }

  dispose() {
    this.disposed = true;
    this.stopWorker();
    this.local?.dispose();
  }
}
