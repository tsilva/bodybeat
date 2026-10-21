export type SessionState =
  | "welcome"
  | "checking"
  | "calibration"
  | "select"
  | "countdown"
  | "playing"
  | "paused"
  | "recovering"
  | "results"
  | "error";
// Pure recovery guard: an isolated bad frame never becomes a gameplay miss.
export class TrackingGuard {
  lastGood = 0;
  stableSince: number | null = null;
  reset(now: number) {
    this.lastGood = now;
    this.stableSince = null;
  }
  update(valid: boolean, now: number) {
    if (valid) {
      this.lastGood = now;
      this.stableSince ??= now;
    } else this.stableSince = null;
  }
  lost(now: number) {
    return now - this.lastGood > 0.45;
  }
  ready(now: number) {
    return this.stableSince !== null && now - this.stableSince >= 0.8;
  }
}
