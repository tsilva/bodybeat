import type {
  Arm,
  Beatmap,
  Calibration,
  CutMotion,
  GameEvent,
  InputSample,
  Judgment,
  Score,
} from "./types.ts";
import {
  cutMotion,
  saberCrossing,
  wristTracked,
  recentHandSamples,
} from "./sabers.ts";
import { leanMatches, poseMatches, sweepCrossing } from "./input.ts";
export const MAX_SAMPLE_AGE = 0.35;
export const WINDOWS = {
  easy: { perfect: 0.11, good: 0.19, hit: 0.28, poseHold: 0.12 },
  normal: { perfect: 0.08, good: 0.15, hit: 0.23, poseHold: 0.12 },
};
export const POINTS = { Perfect: 1000, Good: 700, Hit: 400, Miss: 0 };
export class GameEngine {
  map: Beatmap;
  calibration: Calibration;
  resolved = new Map<string, Judgment | "Untracked">();
  uncertain = new Set<string>();
  previous: InputSample | null = null;
  recent: InputSample[] = [];
  holds = new Map<string, { start: number; last: number }>();
  paused = true;
  score: Score = {
    points: 0,
    trackingSkipped: 0,
    combo: 0,
    maxCombo: 0,
    judgments: { Perfect: 0, Good: 0, Hit: 0, Miss: 0 },
    last: null,
    lastAt: -10,
    completed: false,
  };
  onHit: ((e: GameEvent, j: Judgment, motion?: CutMotion) => void) | null =
    null;
  constructor(map: Beatmap, calibration: Calibration) {
    this.map = map;
    this.calibration = calibration;
  }
  get windows() {
    return this.map.controlMode === "sabers-v1"
      ? this.map.difficulty === "easy"
        ? { perfect: 0.16, good: 0.26, hit: 0.38, poseHold: 0.12 }
        : { perfect: 0.12, good: 0.21, hit: 0.32, poseHold: 0.12 }
      : WINDOWS[this.map.difficulty];
  }
  pause() {
    this.paused = true;
    this.previous = null;
    this.recent = [];
    this.holds.clear();
  }
  resume() {
    this.paused = false;
    this.previous = null;
    this.recent = [];
    this.holds.clear();
  }
  judge(e: GameEvent, error: number, now: number, motion?: CutMotion) {
    if (this.resolved.has(e.id)) return;
    const w = this.windows;
    this.commit(
      e,
      error <= w.perfect ? "Perfect" : error <= w.good ? "Good" : "Hit",
      now,
      motion,
    );
  }
  commit(e: GameEvent, j: Judgment, now: number, motion?: CutMotion) {
    if (this.resolved.has(e.id)) return;
    this.resolved.set(e.id, j);
    this.score.judgments[j]++;
    this.score.last = j;
    this.score.lastAt = now;
    if (j === "Miss") this.score.combo = 0;
    else {
      this.score.combo++;
      this.score.maxCombo = Math.max(this.score.maxCombo, this.score.combo);
      this.score.points +=
        POINTS[j] * Math.min(4, 1 + Math.floor((this.score.combo - 1) / 10));
    }
    this.onHit?.(e, j, motion);
  }
  noteTracking(now: number, tracked: Record<Arm, boolean>) {
    if (this.map.controlMode !== "sabers-v1") return;
    for (const e of this.map.events)
      if (
        e.arm &&
        !tracked[e.arm] &&
        !this.resolved.has(e.id) &&
        now >= e.time - this.windows.hit &&
        now <= e.time + this.windows.hit + MAX_SAMPLE_AGE
      )
        this.uncertain.add(e.id);
  }
  skipUntracked(e: GameEvent) {
    if (this.resolved.has(e.id)) return;
    this.resolved.set(e.id, "Untracked");
    this.score.trackingSkipped++;
  }
  input(s: InputSample, now: number) {
    if (
      this.paused ||
      s.time > now + 0.1 ||
      now - s.time > MAX_SAMPLE_AGE ||
      (this.previous && s.time <= this.previous.time)
    )
      return;
    this.noteTracking(s.time, {
      left: wristTracked(s, "left"),
      right: wristTracked(s, "right"),
    });
    if (!s.valid) {
      this.previous = null;
      this.recent = [];
      this.holds.clear();
      return;
    }
    this.recent = this.recent.filter((p) => s.time - p.time <= 0.18);
    this.recent.push(s);
    const w = this.windows;
    for (const e of this.map.events) {
      if (this.resolved.has(e.id) || Math.abs(e.time - s.time) > w.hit + 0.18)
        continue;
      if (e.mechanic === "sweep") {
        if (this.map.controlMode === "sabers-v1" && !wristTracked(s, e.arm!))
          continue;
        const wrist = s.points[`${e.arm}_wrist`];
        const meaningful =
          !!wrist &&
          recentHandSamples(this.recent, e.arm!).some((p) => {
            const q = p.points[`${e.arm}_wrist`];
            return (
              q &&
              wristTracked(p, e.arm!) &&
              Math.hypot(wrist.x - q.x, wrist.y - q.y) >= 0.07
            );
          });
        const hit =
          this.previous && meaningful
            ? this.map.controlMode === "sabers-v1"
              ? saberCrossing(this.previous, s, e)
              : sweepCrossing(this.previous, s, e, 0.008)
            : null;
        if (hit !== null && Math.abs(hit - e.time) <= w.hit)
          this.judge(
            e,
            Math.abs(hit - e.time),
            now,
            cutMotion(this.previous!, s, e.arm!),
          );
      } else {
        const match =
          e.mechanic === "pose"
            ? poseMatches(s, e.pose, e.side)
            : leanMatches(s, e.side, this.calibration.lean);
        if (!match) {
          this.holds.delete(e.id);
          continue;
        }
        let hold = this.holds.get(e.id);
        if (!hold || s.time - hold.last > 0.18)
          hold = { start: s.time, last: s.time };
        hold.last = s.time;
        this.holds.set(e.id, hold);
        const duration =
          e.mechanic === "pose" ? w.poseHold : (e.duration ?? 0.15);
        if (
          s.time - hold.start >= duration &&
          Math.abs(s.time - e.time) <= w.hit
        )
          this.judge(e, Math.abs(s.time - e.time), now);
      }
    }
    this.previous = s;
  }
  tick(now: number, trackingStable: boolean | Record<Arm, boolean> = true) {
    if (this.paused) return;
    const tracked =
      typeof trackingStable === "boolean"
        ? { left: trackingStable, right: trackingStable }
        : trackingStable;
    this.noteTracking(now, tracked);
    for (const e of this.map.events) {
      if (
        this.resolved.has(e.id) ||
        now <= e.time + this.windows.hit + MAX_SAMPLE_AGE
      )
        continue;
      if (this.uncertain.has(e.id)) this.skipUntracked(e);
      else if (e.arm ? tracked[e.arm] : tracked.left && tracked.right)
        this.commit(e, "Miss", now);
    }
  }
  finish(now: number) {
    if (this.paused) return;
    for (const e of this.map.events)
      if (!this.resolved.has(e.id)) {
        if (this.uncertain.has(e.id)) this.skipUntracked(e);
        else this.commit(e, "Miss", now);
      }
    this.score.completed = true;
    this.pause();
  }
  accuracy() {
    const j = this.score.judgments,
      total = Object.values(j).reduce((a, b) => a + b, 0);
    return total ? ((j.Perfect + j.Good * 0.7 + j.Hit * 0.4) / total) * 100 : 0;
  }
}
