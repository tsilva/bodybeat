import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { SessionController } from "./services/session.ts";
import { HAND_BONES } from "./core/articulation.ts";
import type { View } from "./services/session.ts";
import {
  analyticsAvailable,
  analyticsPreferenceKey,
  readAnalyticsPreference,
  setAnalyticsEnabled,
  storeAnalyticsPreference,
} from "./services/analytics.ts";
import "./style.css";
function practiceDirection(direction?: [number, number]) {
  if (!direction) return "";
  return direction[1] < 0
    ? "↓ top to bottom"
    : direction[1] > 0
      ? "↑ bottom to top"
      : direction[0] > 0
        ? "→"
        : "←";
}
const Wave = () => (
  <svg
    width="29"
    height="29"
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M2 17h6l4-11 7 21 4-12h7"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    arrow: (
      <>
        <path d="M5 12h14M13 6l6 6-6 6" />
      </>
    ),
    play: <path d="m9 5 11 7-11 7z" />,
    camera: (
      <>
        <rect x="3" y="6" width="13" height="12" rx="3" />
        <path d="m16 10 5-3v10l-5-3" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="m10 3 4 0 .7 3 2.3 1 2.7-.8 2 3.5-2.1 2.3v2l2.1 2.5-2 3.5-3-.7-2 1-.7 2.2h-4L9 19.5l-2.1-1-2.8.7-2-3.5L4 13.5v-2l-2-2.3 2-3.5L7 6.5l2-1z" />
      </>
    ),
    headphones: (
      <>
        <path d="M4 14v-3a8 8 0 0 1 16 0v3" />
        <rect x="3" y="12" width="4" height="8" rx="2" />
        <rect x="17" y="12" width="4" height="8" rx="2" />
      </>
    ),
    shield: (
      <>
        <path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
    pause: (
      <>
        <path d="M8 5v14M16 5v14" />
      </>
    ),
    close: <path d="m6 6 12 12M18 6 6 18" />,
    check: <path d="m5 12 4 4L19 6" />,
    retry: (
      <>
        <path d="M4 10a8 8 0 1 1 1 9M4 4v6h6" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] ?? paths.arrow}
    </svg>
  );
}
const defaultController = (root: HTMLElement, video: HTMLVideoElement) =>
  new SessionController(root, video);
const subscribeToHydration = () => () => {};
const clientHydrated = () => true;
const serverHydrated = () => false;
export function App({
  createController = defaultController,
}: { createController?: typeof defaultController } = {}) {
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    clientHydrated,
    serverHydrated,
  );
  const stageRef = useRef<HTMLDivElement>(null),
    videoRef = useRef<HTMLVideoElement>(null);
  const [controller, setController] = useState<SessionController | null>(null),
    [view, setView] = useState<View | null>(null),
    [settingsOpen, setSettingsOpen] = useState(false),
    [helpOpen, setHelpOpen] = useState(false),
    [graphicsError, setGraphicsError] = useState(""),
    [videoAspect, setVideoAspect] = useState(4 / 3);
  const [analyticsAllowed, setAnalyticsAllowed] = useState(
    readAnalyticsPreference,
  );
  useEffect(() => {
    setAnalyticsEnabled(analyticsAllowed);
  }, [analyticsAllowed]);
  useEffect(() => {
    const syncAnalyticsPreference = (event: StorageEvent) => {
      if (event.key === analyticsPreferenceKey || event.key === null)
        setAnalyticsAllowed(readAnalyticsPreference());
    };
    window.addEventListener("storage", syncAnalyticsPreference);
    return () => window.removeEventListener("storage", syncAnalyticsPreference);
  }, []);
  useEffect(() => {
    let c: SessionController;
    try {
      c = createController(stageRef.current!, videoRef.current!);
      setController(c);
      setView({ ...c.view });
      const unsub = c.subscribe(() => setView({ ...c.view }));
      return () => {
        unsub();
        void c.dispose();
      };
    } catch (e) {
      setGraphicsError(e instanceof Error ? e.message : String(e));
    }
  }, [createController]);
  useEffect(() => {
    if (!settingsOpen && !helpOpen) return;
    const dialog = Array.from(
      document.querySelectorAll<HTMLElement>("[role=dialog]"),
    ).at(-1);
    const first = dialog?.querySelector<HTMLElement>("button");
    first?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        setSettingsOpen(false);
        setHelpOpen(false);
      }
      if (event.key === "Tab" && dialog) {
        const elements = Array.from(
          dialog.querySelectorAll<HTMLElement>("button,input"),
        ).filter((e) => !(e as HTMLButtonElement).disabled);
        const first = elements[0],
          last = elements.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [settingsOpen, helpOpen]);
  const c = controller,
    v = view;
  const state = v?.state ?? "welcome";
  const active = [
    "warmup",
    "playing",
    "countdown",
    "paused",
    "recovering",
  ].includes(state);
  const warming = state === "warmup";
  const previewVisible =
    warming || !!(active && c?.settings.preview && !v?.preview);
  const openSettings = () => {
    if (active) c?.pause();
    setSettingsOpen(true);
  };
  const elapsed = Math.min(c?.track?.duration ?? 72, v?.position ?? 0),
    remaining = (c?.track?.duration ?? 72) - elapsed;
  const format = (s: number) =>
    `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  useEffect(() => {
    c?.setMenuOpen(settingsOpen || helpOpen);
  }, [c, settingsOpen, helpOpen]);
  return (
    <div
      className={`app ${active ? "in-game" : ""} ${state === "welcome" ? "welcome" : ""}`}
    >
      <div className="noise" aria-hidden="true" />
      <header className="header">
        <button
          className="brand"
          onClick={() => c?.home()}
          aria-label="Bodybeat home"
          disabled={!hydrated}
        >
          <Wave />
          <span>
            bodybeat<span className="brand-dot">.</span>
          </span>
        </button>
        <span className="header-tag">WEBCAM RHYTHM GAME</span>
        <nav>
          <button
            className="nav-link"
            disabled={!hydrated}
            onClick={() => {
              if (active) c?.pause();
              setHelpOpen(true);
            }}
          >
            How to play <span>↗</span>
          </button>
          <span className="nav-divider" />
          <button
            className="icon-button"
            aria-label="Open settings"
            disabled={!hydrated}
            onClick={openSettings}
          >
            <Icon name="settings" />
          </button>
        </nav>
      </header>
      <main>
        <div
          className="stage-shell"
          ref={stageRef}
          role="img"
          aria-label="Three-dimensional neon concert stage"
        />
        <div className={`camera-preview ${previewVisible ? "shown" : ""}`}>
          <div className="camera-feed" style={{ aspectRatio: videoAspect }}>
            <video
              ref={videoRef}
              muted
              playsInline
              aria-label="Mirrored camera preview"
              onLoadedMetadata={(e) =>
                setVideoAspect(
                  e.currentTarget.videoWidth / e.currentTarget.videoHeight ||
                    4 / 3,
                )
              }
            />
            {previewVisible && (
              <>
                <svg
                  viewBox="0 0 1 1"
                  preserveAspectRatio="none"
                  className="camera-landmarks"
                  aria-hidden="true"
                >
                  {c?.frames
                    .at(-1)
                    ?.filter((p) => p.name.endsWith("wrist") && p.score >= 0.35)
                    .map((p) => (
                      <g
                        key={p.name}
                        fill={p.name.startsWith("left") ? "#ff526a" : "#63a4ff"}
                        stroke={
                          p.name.startsWith("left") ? "#ff526a" : "#63a4ff"
                        }
                      >
                        {p.hand &&
                          HAND_BONES.map(([a, b]) => (
                            <line
                              key={`${a}-${b}`}
                              x1={1 - p.hand!.image[a].x}
                              y1={p.hand!.image[a].y}
                              x2={1 - p.hand!.image[b].x}
                              y2={p.hand!.image[b].y}
                              strokeWidth=".003"
                            />
                          ))}
                        {p.hand?.image.map((j, i) => (
                          <circle
                            key={i}
                            cx={1 - j.x}
                            cy={j.y}
                            r=".005"
                            stroke="none"
                          />
                        ))}
                        <circle cx={1 - p.x} cy={p.y} r=".012" stroke="none" />
                      </g>
                    ))}
                </svg>
                <div className="camera-caption">
                  Leave room below both hands. Step back for wide swings.
                </div>
              </>
            )}
          </div>
        </div>
        {!active && state === "welcome" && (
          <>
            <div className="welcome-overview">
              <section className="hero">
                <div className="eyebrow">
                  <span className="status-dot" /> NO HEADSET. JUST YOU & THE
                  MUSIC.
                </div>
                <h1>
                  STEP IN.
                  <br />
                  <span className="hero-red">SLICE</span> THE
                  <br className="hero-title-break" /> <em>BEAT.</em>
                </h1>
                <p className="hero-copy">
                  Turn your hands into sabers.
                  <br className="desktop-break" /> Cut through the rhythm. Own
                  the next beat.
                </p>
                <div className="hero-actions">
                  <button
                    className="primary large"
                    onClick={() => void c?.play()}
                    disabled={!c}
                  >
                    <Icon name="camera" />
                    Play
                    <Icon name="arrow" />
                  </button>
                  <button
                    className="preview-link"
                    onClick={() => void c?.play(true)}
                    disabled={!c}
                  >
                    <span className="play-circle">
                      <Icon name="play" size={13} />
                    </span>
                    Take a look at the stage
                    <span className="small-muted">72 sec preview</span>
                  </button>
                </div>
                <div className="requirements">
                  <Icon name="headphones" size={15} />
                  <span>Camera on. Hands in view. No calibration.</span>
                </div>
              </section>
              <div className="stage-label">
                <span className="status-dot" />
                NEON ARENA
                <span className="stage-label-small">01 / RED × BLUE</span>
              </div>
              <div className="welcome-stage-details">
                <div className="stage-caption">
                  <span className="color-key saber-left">L</span>
                  <span>MOVE TO THE MUSIC</span>
                  <span className="color-key saber-right">R</span>
                </div>
                <aside className="track-card">
                  <img
                    src="/content/neon-pulse/cover.png"
                    alt="Neon Pulse album artwork"
                  />
                  <div>
                    <span className="micro">01 / ORIGINAL SOUNDTRACK</span>
                    <strong>{c?.track?.title ?? "Neon Pulse"}</strong>
                    <span>
                      120 BPM <i /> 1:12 <i /> Instrumental demo
                    </span>
                  </div>
                  <span className="equalizer" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                </aside>
              </div>
            </div>
            <section className="movement-strip" aria-label="Ready to play">
              <div className="movement">
                <span className="movement-number">01</span>
                <div className="gesture sweep-gesture">
                  <Icon name="arrow" size={28} />
                </div>
                <div>
                  <h2>Catch the rhythm</h2>
                  <p>Move your colored saber through the matching arrow.</p>
                </div>
              </div>
              <div className="movement">
                <span className="movement-number">02</span>
                <div className="gesture pose-gesture">
                  <Icon name="pause" size={28} />
                </div>
                <div>
                  <h2>Two hands. Two sabers.</h2>
                  <p>Red is your left hand. Blue is your right.</p>
                </div>
              </div>
              <div className="movement">
                <span className="movement-number">03</span>
                <div className="gesture lean-gesture">
                  <Icon name="check" size={28} />
                </div>
                <div>
                  <h2>Practice, then play.</h2>
                  <p>
                    Land three cuts per hand. The song starts automatically.
                  </p>
                </div>
              </div>
            </section>
          </>
        )}
        {state === "checking" && (
          <section className="flow-panel">
            <span className="eyebrow">GETTING IN SYNC</span>
            <div className="loading-orbit" />
            <h2>{v?.preview ? "Meet your stage." : "One beat away."}</h2>
            <p>{v?.status}</p>
            <p className="subtle">Camera frames stay on this device.</p>
            <button className="text-button" onClick={() => c?.home()}>
              Cancel
            </button>
          </section>
        )}
        {state === "select" && (
          <section className="flow-panel song-select">
            <span className="eyebrow">FIND YOUR FLOW</span>
            <h2>
              Make your
              <br />
              <em>next move.</em>
            </h2>
            <div className="song-row">
              <img
                src="/content/neon-pulse/cover.png"
                alt="Neon Pulse artwork"
              />
              <div>
                <h3>{c?.track?.title ?? "Neon Pulse"}</h3>
                <p>Bodybeat Studio</p>
                <span className="micro">120 BPM · 1:12 · DEMO TRACK</span>
              </div>
            </div>
            <div className="difficulty" aria-label="Difficulty">
              {(["easy", "normal"] as const).map((d) => (
                <button
                  key={d}
                  className={v?.difficulty === d ? "selected" : ""}
                  aria-pressed={v?.difficulty === d}
                  onClick={() => void c?.selectDifficulty(d)}
                >
                  <strong>{d === "easy" ? "Easy" : "Normal"}</strong>
                  <span>
                    {d === "easy" ? "Find your rhythm" : "Feel the challenge"}
                  </span>
                </button>
              ))}
            </div>
            <p className="subtle">
              {v?.difficulty === "easy"
                ? "Big targets, generous timing and alternating slices."
                : "Quicker slices, gentle diagonals and occasional two-hand cuts."}
            </p>
            <button className="primary" onClick={() => void c?.play()}>
              <Icon name="play" /> Play <Icon name="arrow" />
            </button>
            <button className="text-button" onClick={() => void c?.play(true)}>
              Preview stage & music
            </button>
            {!!v?.best && (
              <p className="subtle">
                Personal best · {v.best.toLocaleString()}
              </p>
            )}
          </section>
        )}
        {active && v && (
          <>
            <div className="game-top">
              <div>
                <span className="micro">
                  {warming
                    ? "WARMUP · NO SCORE"
                    : v.preview
                      ? "STAGE PREVIEW · NO SCORING"
                      : "NEON PULSE"}
                </span>
                <strong>
                  {warming
                    ? "Try your sabers"
                    : v.preview
                      ? "Feel the room."
                      : v.section}
                </strong>
              </div>
              <div className="combo">
                <span>
                  {warming
                    ? v.warmupLeft + v.warmupRight
                    : v.preview
                      ? "—"
                      : (v.score?.combo ?? 0)}
                  <small>{warming ? "/6" : "×"}</small>
                </span>
                <span className="micro">
                  {warming ? "PRACTICE CUTS" : v.preview ? "PREVIEW" : "COMBO"}
                </span>
              </div>
              <div className="game-actions">
                <span className="micro">{v.difficulty.toUpperCase()}</span>
                <button
                  className="icon-button"
                  onClick={() => c?.pause()}
                  aria-label="Pause session"
                >
                  <Icon name="pause" />
                </button>
              </div>
            </div>
            {!v.preview && !warming && (
              <div
                className={`judgment ${v.score?.last === "Miss" ? "miss" : ""}`}
                style={{
                  opacity: v.position - (v.score?.lastAt ?? -10) < 0.65 ? 1 : 0,
                }}
                aria-live="polite"
              >
                {v.score?.last}
                <span>{v.score?.points.toLocaleString()} PTS</span>
              </div>
            )}
            <div className="game-legend">
              <span
                className={`hand-tracking ${v.preview ? "demo" : v.leftTracked ? "tracked" : "lost"}`}
                aria-label={
                  v.preview
                    ? "Left demo saber"
                    : `Left hand ${!v.leftTracked ? "out of view" : v.leftArticulated ? "fingers tracked" : "position only"}`
                }
              >
                <b className="saber-left">L</b>
                <span>
                  LEFT HAND
                  <small>
                    {v.preview
                      ? "DEMO"
                      : v.leftTracked
                        ? v.leftArticulated
                          ? "FINGERS TRACKED"
                          : "POSITION ONLY"
                        : "OUT OF VIEW"}
                  </small>
                </span>
              </span>
              <span className="hit-plane-label">YOUR HIT LINE</span>
              <span
                className={`hand-tracking ${v.preview ? "demo" : v.rightTracked ? "tracked" : "lost"}`}
                aria-label={
                  v.preview
                    ? "Right demo saber"
                    : `Right hand ${!v.rightTracked ? "out of view" : v.rightArticulated ? "fingers tracked" : "position only"}`
                }
              >
                <span>
                  RIGHT HAND
                  <small>
                    {v.preview
                      ? "DEMO"
                      : v.rightTracked
                        ? v.rightArticulated
                          ? "FINGERS TRACKED"
                          : "POSITION ONLY"
                        : "OUT OF VIEW"}
                  </small>
                </span>
                <b className="saber-right">R</b>
              </span>
            </div>
            {warming && (
              <section className="warmup-coach" aria-label="Saber warmup">
                <h2>3 cuts per hand.</h2>
                <p>
                  Open, curl and turn your hands to see your tracking. Then
                  slice the arrows.
                </p>
                <div className="warmup-counts">
                  <span className="saber-left">
                    L · {v.warmupLeft}/3 {v.leftTracked ? "●" : "○"}
                  </span>
                  <span className="saber-right">
                    R · {v.warmupRight}/3 {v.rightTracked ? "●" : "○"}
                  </span>
                </div>
                <p className="warmup-next" role="status">
                  {c?.warmup.complete
                    ? "Nice cuts. Getting ready…"
                    : c?.warmup.target.arm === "left" && !v.leftTracked
                      ? "Show your left hand"
                      : c?.warmup.target.arm === "right" && !v.rightTracked
                        ? "Show your right hand"
                        : `${c?.warmup.target.arm === "left" ? "Red left" : "Blue right"} saber ${practiceDirection(c?.warmup.target.direction)}`}
                </p>
                <small>The song starts automatically after practice.</small>
              </section>
            )}
            {!warming && (
              <div className="song-progress">
                <div>
                  <span>{format(elapsed)}</span>
                  <span>
                    NEON PULSE <i />{" "}
                    {v.preview ? "INSTRUMENTAL DEMO" : "MOVE WITH THE MUSIC"}
                  </span>
                  <span>−{format(remaining)}</span>
                </div>
                <progress
                  value={elapsed}
                  max={c?.track?.duration ?? 72}
                  aria-label="Song progress"
                />
              </div>
            )}
            {state === "countdown" && (
              <div className="countdown-overlay">
                <span className="eyebrow">
                  {v.preview ? "STAGE PREVIEW" : "SABERS READY"}
                </span>
                <strong>{v.count || "GO"}</strong>
                <p>
                  {v.preview
                    ? "Music and visuals · no camera needed"
                    : "Keep your hands in view. Here comes your beat."}
                </p>
              </div>
            )}
            {(state === "paused" || state === "recovering") && (
              <div className="overlay-backdrop">
                <section
                  className="modal pause-modal"
                  role="dialog"
                  aria-modal="true"
                  aria-label="Session paused"
                >
                  <span className="eyebrow">
                    {state === "recovering"
                      ? "GET BACK IN THE GROOVE"
                      : "A MOMENT FOR YOU"}
                  </span>
                  <h2>
                    {state === "recovering"
                      ? "We’ll wait."
                      : "Catch your breath."}
                  </h2>
                  <p>{v.status}</p>
                  {state === "recovering" ? (
                    <>
                      <div className="loading-orbit small" />
                      <p className="subtle">
                        Stable tracking resumes with a three-second count-in.
                      </p>
                    </>
                  ) : (
                    <button
                      className="primary"
                      onClick={() => void c?.resume()}
                    >
                      <Icon name="play" />
                      Resume
                      <Icon name="arrow" />
                    </button>
                  )}
                  <button className="text-button" onClick={() => c?.home()}>
                    End session
                  </button>
                </section>
              </div>
            )}
          </>
        )}
        {state === "results" && v && (
          <section className="flow-panel results">
            <span className="eyebrow">
              TRACK COMPLETE <span>✓</span>
            </span>
            <h2>
              You found
              <br />
              <em>your rhythm.</em>
            </h2>
            <div className="results-score">
              {v.score?.points.toLocaleString()}
              <span>{v.newBest ? "✳ NEW PERSONAL BEST" : "POINTS"}</span>
            </div>
            <div className="result-stats">
              <div>
                <strong>
                  {v.accuracy.toFixed(1)}
                  <small>%</small>
                </strong>
                <span>ACCURACY</span>
              </div>
              <div>
                <strong>
                  {v.score?.maxCombo}
                  <small>×</small>
                </strong>
                <span>MAX COMBO</span>
              </div>
            </div>
            <div className="judgment-breakdown">
              {(["Perfect", "Good", "Hit", "Miss"] as const).map((j) => (
                <div key={j}>
                  <span>{j}</span>
                  <strong>{v.score?.judgments[j]}</strong>
                </div>
              ))}
            </div>
            {!!v.score?.trackingSkipped && (
              <p className="subtle">
                Tracking gaps: {v.score.trackingSkipped} targets left unjudged.
                Your combo was protected.
              </p>
            )}
            <p className="subtle">
              Personal best · {v.best.toLocaleString()} · {v.difficulty}
            </p>
            <button className="primary" onClick={() => void c?.play()}>
              <Icon name="retry" />
              One more time
              <Icon name="arrow" />
            </button>
            <button
              className="text-button"
              onClick={() => c?.set({ state: "select" })}
            >
              Choose difficulty
            </button>
          </section>
        )}
        {(state === "error" || graphicsError) && (
          <section className="flow-panel error-panel" role="alert">
            <span className="eyebrow">LET’S GET YOU MOVING</span>
            <h2>
              A little
              <br />
              help needed.
            </h2>
            <p>{graphicsError || v?.error}</p>
            <button
              className="primary"
              onClick={() => void c?.play()}
              disabled={!!graphicsError}
            >
              Try Play again
              <Icon name="retry" />
            </button>
            <button className="text-button" onClick={() => c?.home()}>
              Back to home
            </button>
            <p className="subtle">
              Needs HTTPS or localhost, a webcam, WebGL2 and a functioning
              WebGPU device. No CPU inference fallback is used.
            </p>
          </section>
        )}
        {v?.notice && (
          <div className="notice" role="status">
            {v.notice}
            <button
              className="icon-button"
              aria-label="Dismiss notice"
              onClick={() => c?.set({ notice: "" })}
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        )}
      </main>
      {!active && (
        <footer>
          <div>
            <Icon name="shield" size={15} />
            <span>Just you and the music. Your camera stays private.</span>
          </div>
          <span>
            ON-DEVICE TRACKING <i /> NO ACCOUNT NEEDED
          </span>
          <span className="footer-version">BODYBEAT / VOL. 01</span>
        </footer>
      )}
      {c && v && c.settings.diagnostics && (
        <aside className="diagnostics" aria-label="Developer diagnostics">
          <strong>LIVE DIAGNOSTICS</strong>
          <dl>
            {Object.entries({
              Backend: v.metrics.backend,
              "Inference p50 / p95": `${v.metrics.p50.toFixed(1)} / ${v.metrics.p95.toFixed(1)} ms`,
              "Pose rate": `${v.metrics.hz.toFixed(1)} Hz`,
              "Render FPS / p95": `${v.metrics.fps.toFixed(1)} / ${v.metrics.frame95.toFixed(1)} ms`,
              "Tracking confidence": `${Math.round(v.confidence * 100)}%`,
              "Input sample age": `${v.metrics.age.toFixed(1)} ms`,
              "Timing offset": `${c.calibration.timingMs} ms`,
              "Audio output latency": `${((c.audio?.context.outputLatency ?? 0) * 1000).toFixed(1)} ms`,
              "Timestamp basis": v.metrics.timestampBasis,
              "Frame source": v.metrics.fallback
                ? "RAF fallback (30 Hz cap)"
                : "requestVideoFrameCallback",
              "In-flight inference": c.camera.busy ? "1" : "0",
              "Live pose tensors": v.metrics.tensors,
            }).map(([k, value]) => (
              <React.Fragment key={k}>
                <dt>{k}</dt>
                <dd>{value}</dd>
              </React.Fragment>
            ))}
          </dl>
          <p>Inference latency ≠ camera-to-visible latency.</p>
          {v.benchmark && <p className="benchmark-result">{v.benchmark}</p>}
        </aside>
      )}
      {(settingsOpen || helpOpen) && (
        <div className="overlay-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={settingsOpen ? "Settings" : "How to play"}
          >
            <button
              className="modal-close icon-button"
              aria-label="Close dialog"
              onClick={() => {
                setSettingsOpen(false);
                setHelpOpen(false);
              }}
            >
              <Icon name="close" />
            </button>
            {settingsOpen && (
              <>
                <span className="eyebrow">MAKE IT FEEL RIGHT</span>
                <h2>Your settings.</h2>
              </>
            )}
            {settingsOpen && analyticsAvailable && (
              <>
                <label className="setting">
                  <span>Share usage analytics</span>
                  <input
                    type="checkbox"
                    aria-describedby="analytics-description"
                    checked={analyticsAllowed}
                    onChange={(event) => {
                      const allowed = event.target.checked;
                      setAnalyticsEnabled(allowed);
                      storeAnalyticsPreference(allowed);
                      setAnalyticsAllowed(allowed);
                    }}
                  />
                </label>
                <p className="subtle" id="analytics-description">
                  Google Analytics measures visits and uses an analytics cookie.
                  You can turn this off here at any time.
                </p>
              </>
            )}
            {settingsOpen && c && (
              <>
                {(
                  [
                    "reducedMotion",
                    "reducedEffects",
                    "preview",
                    "diagnostics",
                  ] as const
                ).map((key, i) => (
                  <label className="setting" key={key}>
                    <span>
                      {
                        [
                          "Reduced motion",
                          "Reduced effects",
                          "Camera during gameplay",
                          "Developer diagnostics",
                        ][i]
                      }
                    </span>
                    <input
                      type="checkbox"
                      checked={c.settings[key]}
                      onChange={(e) =>
                        void c.saveSettings({
                          ...c.settings,
                          [key]: e.target.checked,
                        })
                      }
                    />
                  </label>
                ))}
                <label className="setting">
                  <span>Music & effects volume</span>
                  <input
                    aria-label="Volume"
                    type="range"
                    min="0"
                    max="1"
                    step=".05"
                    value={c.settings.volume}
                    onChange={(e) =>
                      void c.saveSettings({
                        ...c.settings,
                        volume: Number(e.target.value),
                      })
                    }
                  />
                </label>
                <label className="setting">
                  <span>
                    Movement timing offset{" "}
                    <small>{c.calibration.timingMs} ms</small>
                  </span>
                  <input
                    aria-label="Movement timing offset"
                    type="range"
                    min="-200"
                    max="200"
                    step="5"
                    value={c.calibration.timingMs}
                    onChange={(e) => {
                      c.calibration.timingMs = Number(e.target.value);
                      c.emit();
                      void c.saveTimingOffset();
                    }}
                  />
                </label>
                <p className="subtle">
                  Positive offset shifts movement samples earlier. Tune in 5 ms
                  steps after trying a track.
                </p>
                <details className="optional-timing">
                  <summary>Optional keyboard timing check</summary>
                  <p>
                    This can be done at your keyboard. It estimates audio
                    timing, not camera latency. Play and warmup do not require
                    it.
                  </p>
                  <div className="timing-controls">
                    <button className="secondary" onClick={() => c.timing()}>
                      Play 12 clicks
                    </button>
                    <button className="secondary" onClick={() => c.tap()}>
                      Tap the beat · {v?.taps ?? 0}/8
                    </button>
                    <button
                      className="secondary"
                      onClick={() => void c.saveTimingOffset()}
                    >
                      Save timing offset
                    </button>
                  </div>
                </details>
                <button
                  className="text-button"
                  onClick={() => {
                    setSettingsOpen(false);
                    void c.benchmark();
                  }}
                >
                  Run stage + GPU tracking self-test
                </button>
                <p className="subtle">
                  Self-test uses synthetic frames and real inference. It does
                  not validate webcam tracking.
                </p>
              </>
            )}
            {!settingsOpen && (
              <>
                <span className="eyebrow">TWO SABERS. ONE BEAT.</span>
                <h2>Move with it.</h2>
                <div className="help-moves">
                  <p>
                    <b className="accent">01 / PLAY</b> Allow the camera and
                    move both hands into view. No calibration, full-body framing
                    or special poses.
                  </p>
                  <p>
                    <b className="red">02 / PRACTICE</b> Slice three arrows with
                    each saber: sideways, down, then up. Warmup has no score or
                    time limit, then the song starts automatically.
                  </p>
                  <p>
                    <b>03 / SLICE</b> Red L follows your left hand; blue R
                    follows your right. Swing through matching targets in the
                    arrow direction near the beat. Blades follow your arm angle
                    when visible, or lean with your hand movement. No special
                    grip or wrist twist needed.
                  </p>
                </div>
                <p className="subtle">
                  Escape pauses. Misses are okay — the song keeps going.
                  Tracking loss pauses automatically and preserves combo.
                  Headphones recommended.
                </p>
                <button className="primary" onClick={() => setHelpOpen(false)}>
                  Got the rhythm
                  <Icon name="check" />
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
