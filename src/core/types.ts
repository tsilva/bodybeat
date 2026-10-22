export type Arm = "left" | "right";
export type Difficulty = "easy" | "normal";
export type Judgment = "Perfect" | "Good" | "Hit" | "Miss";
export type Point = {
  x: number;
  y: number;
  score: number;
  source?: "hand" | "pose";
};
export type HandJoint = { x: number; y: number; z: number };
export type HandPose = {
  image: HandJoint[];
  world?: HandJoint[];
  aspect: number;
};
export type Landmark = Point & { name: string; hand?: HandPose };
export type Calibration = {
  centerX: number;
  centerY: number;
  reach: number;
  shoulderWidth: number;
  lean: number;
  timingMs: number;
  calibratedAt: string;
};
export type InputSample = {
  time: number;
  points: Record<string, Point>;
  valid: boolean;
  validArms?: Record<Arm, boolean>;
  saberTips?: Partial<Record<Arm, Point>>;
  hands?: Partial<Record<Arm, HandPose>>;
  confidence: number;
  torsoX: number;
};
export type CutMotion = { direction: [number, number] };
export type Region = { x: number; y: number; radius: number };
export type GameEvent = {
  id: string;
  time: number;
  mechanic: "sweep" | "pose" | "lean";
  arm?: Arm;
  pose?: "open" | "v" | "diagonal";
  side?: Arm;
  target: Region;
  direction?: [number, number];
  duration?: number;
};
export type Beatmap = {
  controlMode?: "sabers-v1";
  schemaVersion: 1;
  trackId: string;
  trackVersion: string;
  audioSha256: string;
  difficulty: Difficulty;
  events: GameEvent[];
};
export type Track = {
  schemaVersion: 1;
  id: string;
  title: string;
  artist: string;
  version: string;
  duration: number;
  bpm: number;
  audio: string;
  audioSha256: string;
  artwork: string;
  demo: boolean;
  maps: Record<Difficulty, string>;
  sections: { time: number; name: string }[];
};
export type Settings = {
  reducedMotion: boolean;
  reducedEffects: boolean;
  preview: boolean;
  diagnostics: boolean;
  volume: number;
};
export type Score = {
  points: number;
  trackingSkipped: number;
  combo: number;
  maxCombo: number;
  judgments: Record<Judgment, number>;
  last: Judgment | null;
  lastAt: number;
  completed: boolean;
};
export const DEFAULT_CALIBRATION: Calibration = {
  centerX: 0.5,
  centerY: 0.5,
  reach: 0.35,
  shoulderWidth: 0.18,
  lean: 0.18,
  timingMs: 0,
  calibratedAt: "",
};
export const DEFAULT_SETTINGS: Settings = {
  reducedMotion: false,
  reducedEffects: false,
  preview: false,
  diagnostics: false,
  volume: 0.65,
};
