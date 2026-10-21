import React, { useEffect, useRef, useState } from "react";
import { SessionController } from "./services/session.ts";
import { CALIBRATION_STEPS as steps } from "./core/calibration.ts";
import type { View } from "./services/session.ts";
import "./style.css";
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
function CalibrationPose({ step }: { step: number }) {
  const lean = step === 2 ? -16 : step === 3 ? 16 : 0;
  const left =
    step === 1 ? "35,58 12,58" : step === 4 ? "35,38 28,14" : "40,81 36,103";
  const right =
    step === 1
      ? "125,58 148,58"
      : step === 5
        ? "125,38 132,14"
        : "120,81 124,103";
  return (
    <svg
      className="calibration-pose"
      viewBox="0 0 160 150"
      role="img"
      aria-label={`${steps[step].title} Pose example, shown as a mirror.`}
    >
      <path d="M48 140h64" stroke="#ffffff25" strokeWidth="2" />
      <g
        transform={`translate(${lean} 0)`}
        fill="none"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="80" cy="25" r="12" stroke="#e7deef" />
        <path d="M80 40v54M56 58h48" stroke="#e7deef" />
        <polyline points={`56,58 ${left}`} stroke="#c8ff7a" />
        <polyline points={`104,58 ${right}`} stroke="#dfa3ff" />
      </g>
      <path
        d={`M${80 + lean} 94L59 132M${80 + lean} 94L101 132`}
        fill="none"
        stroke="#e7deef"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <text x="12" y="134" fill="#c8ff7a" fontSize="12" fontFamily="sans-serif">
        L
      </text>
      <text
        x="140"
        y="134"
        fill="#dfa3ff"
        fontSize="12"
        fontFamily="sans-serif"
      >
        R
      </text>
    </svg>
  );
}
const defaultController = (root: HTMLElement, video: HTMLVideoElement) =>
  new SessionController(root, video);
export function App({
  createController = defaultController,
}: { createController?: typeof defaultController } = {}) {
  const stageRef = useRef<HTMLDivElement>(null),
    videoRef = useRef<HTMLVideoElement>(null);
  const [controller, setController] = useState<SessionController | null>(null),
    [view, setView] = useState<View | null>(null),
    [settingsOpen, setSettingsOpen] = useState(false),
    [helpOpen, setHelpOpen] = useState(false),
    [graphicsError, setGraphicsError] = useState(""),
    [videoAspect, setVideoAspect] = useState(4 / 3);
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
  const active = ["playing", "countdown", "paused", "recovering"].includes(
    state,
  );
  const setup = state === "calibration";
  const previewVisible =
    setup || !!(active && c?.settings.preview && !v?.preview);
  const openSettings = () => {
    if (active) c?.pause();
    setSettingsOpen(true);
  };
  const elapsed = Math.min(c?.track?.duration ?? 72, v?.position ?? 0),
    remaining = (c?.track?.duration ?? 72) - elapsed;
  const format = (s: number) =>
    `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  useEffect(() => {
    c?.setCalibrationPaused(settingsOpen || helpOpen);
  }, [c, settingsOpen, helpOpen]);
  return (
    <div
      className={`app ${setup ? "calibrating" : ""} ${active ? "in-game" : ""} ${state === "welcome" ? "welcome" : ""}`}
    >
      <div className="noise" aria-hidden="true" />
      <header className="header">
        <button
          className="brand"
          onClick={() => c?.home()}
          aria-label="Bodybeat home"
        >
          <Wave />
          <span>
            bodybeat<span className="brand-dot">.</span>
          </span>
        </button>
        <span className="header-tag">YOUR BODY. YOUR CONTROLLER.</span>
        <nav>
          <button
            className="nav-link"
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
          aria-label="Three-dimensional neon concert stage"
        />
        <div
          className={`camera-preview ${previewVisible ? "shown" : ""} ${setup && v?.framing.ready ? "framing-ready" : ""}`}
          style={{ "--camera-aspect": videoAspect } as React.CSSProperties}
        >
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
                {setup && (
                  <svg
                    className="framing-guide"
                    viewBox="0 0 1 1"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <rect x=".04" y=".04" width=".92" height=".88" rx=".025" />
                    <path
                      className="framing-silhouette"
                      d="M.43 .24a.07 .08 0 1 0 .14 0a.07 .08 0 1 0 -.14 0M.38 .4Q.5 .34 .62 .4L.58 .73H.42ZM.38 .4L.29 .55L.29 .75M.62 .4L.71 .55L.71 .75M.42 .73H.58"
                    />
                  </svg>
                )}
                <svg
                  viewBox="0 0 1 1"
                  preserveAspectRatio="none"
                  className="camera-landmarks"
                  aria-hidden="true"
                >
                  {c?.frames
                    .at(-1)
                    ?.filter((p) => p.score > 0.35)
                    .map((p) => (
                      <circle
                        key={p.name}
                        cx={1 - p.x}
                        cy={p.y}
                        r=".009"
                        fill={p.name.startsWith("left") ? "#c8ff7a" : "#dfa3ff"}
                      />
                    ))}
                </svg>
                {!setup && (
                  <div className="camera-caption">
                    <span
                      className={`status-dot ${v?.visible ? "" : "muted"}`}
                    />
                    {v?.visible ? "Body in view" : "Step into frame"}
                    <span>{Math.round((v?.confidence ?? 0) * 100)}%</span>
                  </div>
                )}
              </>
            )}
          </div>
          {setup && v && (
            <div className="framing-panel">
              <strong>HEAD TO HIPS + BOTH HANDS</strong>
              <p>Your knees and feet can stay outside the picture.</p>
              <div
                className="framing-checks"
                aria-label="Camera framing checks"
              >
                {(
                  [
                    ["Whole head", v.framing.head],
                    ["Hips", v.framing.hips],
                    ["Both hands", v.framing.hands],
                  ] as const
                ).map(([label, ok]) => (
                  <span key={label} className={ok ? "ok" : ""}>
                    {ok ? "✓" : "○"} {label}
                  </span>
                ))}
              </div>
              <p className="framing-message" role="status">
                {v.framing.ready ? "✓ Good framing" : v.framing.message}
              </p>
            </div>
          )}
        </div>

        {!active && state === "welcome" && (
          <>
            <section className="hero">
              <div className="eyebrow">
                <span className="tiny-star">✳</span> A NEW WAY TO FEEL THE
                MUSIC
              </div>
              <h1>
                Your body.
                <br />
                <em>The beat.</em>
              </h1>
              <p className="hero-copy">
                Step into the music. Sweep, pose, and lean
                <br className="desktop-break" /> through a rhythm game that
                moves with you.
              </p>
              <button
                className="primary large"
                onClick={() => void c?.setup()}
                disabled={!c}
              >
                <Icon name="camera" />
                Start moving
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
              <div className="requirements">
                <Icon name="headphones" size={15} />
                <span>
                  Allow the camera, then step back. Setup is hands-free.
                </span>
              </div>
            </section>
            <div className="stage-label">
              <span className="status-dot" />
              THE NEON ROOM
              <span className="stage-label-small">01 / ORIGINAL STAGE</span>
            </div>
            <div className="stage-caption">
              <span className="color-key lime">L</span>
              <span>MOVE TO THE MUSIC</span>
              <span className="color-key lilac">R</span>
            </div>
            <aside className="track-card">
              <img
                src="/content/neon-pulse/artwork.svg"
                alt="Neon Pulse album artwork"
              />
              <div>
                <span className="micro">YOUR FIRST TRACK</span>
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
            <section className="movement-strip" aria-label="Three ways to play">
              <div className="movement">
                <span className="movement-number">01</span>
                <div className="gesture sweep-gesture">↔</div>
                <div>
                  <h3>Catch the rhythm</h3>
                  <p>Sweep your arms through the arrows.</p>
                </div>
              </div>
              <div className="movement">
                <span className="movement-number">02</span>
                <div className="gesture pose-gesture">╲●╱</div>
                <div>
                  <h3>Strike a pose</h3>
                  <p>Open up. Reach high. Own the drop.</p>
                </div>
              </div>
              <div className="movement">
                <span className="movement-number">03</span>
                <div className="gesture lean-gesture">↶</div>
                <div>
                  <h3>Go with the flow</h3>
                  <p>Lean into the openings.</p>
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
        {setup && v && (
          <section className="flow-panel calibration">
            <span className="eyebrow">
              HANDS-FREE SETUP{" "}
              <span>
                {v.step + 1} / {steps.length}
              </span>
            </span>
            <div
              className="step-progress"
              aria-label={`Setup step ${v.step + 1} of ${steps.length}`}
            >
              {steps.map((_, i) => (
                <span key={i} className={i <= v.step ? "filled" : ""} />
              ))}
            </div>
            <h2 aria-live="polite">
              {v.calibrationCaptured ? "Got it. Nice." : steps[v.step].title}
            </h2>
            <p className="calibration-instruction">
              {v.calibrationCaptured
                ? v.step === 6
                  ? "You’re ready. Stay right there."
                  : `Next: ${steps[v.step + 1].title}`
                : steps[v.step].text}
            </p>
            <div className="calibration-demonstration">
              <CalibrationPose step={v.step} />
              <div
                className={`hold-counter ${v.calibrationCaptured ? "captured" : ""}`}
              >
                <strong>
                  {v.calibrationCaptured
                    ? "✓"
                    : !v.framing.ready
                      ? "↔"
                      : v.calibrationPaused
                        ? "Ⅱ"
                        : v.calibrationProgress > 0
                          ? Math.max(
                              1,
                              Math.ceil(2 * (1 - v.calibrationProgress)),
                            )
                          : "2"}
                </strong>
                <span>
                  {v.calibrationCaptured
                    ? "Saved"
                    : !v.framing.ready
                      ? "Adjust your position"
                      : v.calibrationPaused
                        ? "Setup paused"
                        : v.calibrationProgress > 0
                          ? "Hold it…"
                          : "Hold for 2 seconds"}
                </span>
              </div>
            </div>
            <div
              className="hold-progress"
              role="progressbar"
              aria-label="Pose hold"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(v.calibrationProgress * 100)}
            >
              <span style={{ width: `${v.calibrationProgress * 100}%` }} />
            </div>
            <p className="calibration-feedback" role="status">
              {v.calibrationPaused
                ? "Close the menu to continue."
                : !v.framing.ready
                  ? v.framing.message
                  : v.calibrationCaptured
                    ? "Stay back — no button to press."
                    : v.calibrationProgress > 0
                      ? "That’s it. Stay steady. We’ll capture it for you."
                      : steps[v.step].cue}
            </p>
            <p className="hands-free-note">
              <Icon name="check" /> No clicking. Follow the picture. Each step
              saves itself.
            </p>
            <p className="subtle">
              {v.difficulty === "easy" ? "Easy" : "Normal"} · Neon Pulse ·
              starts after setup
            </p>
            <button className="text-button" onClick={() => c?.home()}>
              Cancel setup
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
                src="/content/neon-pulse/artwork.svg"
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
                ? "Generous timing. Alternating sweeps. Room to breathe."
                : "Quicker phrases, diagonal sweeps and two-arm hits."}
            </p>
            <button
              className="primary"
              onClick={() => {
                if (!c?.calibration.calibratedAt) void c?.setup();
                else void c.play();
              }}
            >
              <Icon name="play" />
              {c?.calibration.calibratedAt
                ? "Let’s play"
                : "Set up camera to play"}
              <Icon name="arrow" />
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
                  {v.preview ? "STAGE PREVIEW · NO SCORING" : "NEON PULSE"}
                </span>
                <strong>{v.preview ? "Feel the room." : v.section}</strong>
              </div>
              <div className="combo">
                <span>
                  {v.preview ? "—" : (v.score?.combo ?? 0)}
                  <small>×</small>
                </span>
                <span className="micro">{v.preview ? "PREVIEW" : "COMBO"}</span>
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
            {!v.preview && (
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
              <span>
                <b className="lime">L</b> LEFT ARM
              </span>
              <span className="hit-plane-label">YOUR HIT LINE</span>
              <span>
                RIGHT ARM <b className="lilac">R</b>
              </span>
            </div>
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
            {state === "countdown" && (
              <div className="countdown-overlay">
                <span className="eyebrow">
                  {v.preview ? "STAGE PREVIEW" : "FIND YOUR CENTER"}
                </span>
                <strong>{v.count || "GO"}</strong>
                <p>
                  {v.preview
                    ? "Music and visuals · no camera needed"
                    : "Relax your shoulders. Here comes your beat."}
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
              setup needed.
            </h2>
            <p>{graphicsError || v?.error}</p>
            <button
              className="primary"
              onClick={() => void c?.setup()}
              disabled={!!graphicsError}
            >
              Try setup again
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
              "Live tensors": v.metrics.tensors,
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
            {settingsOpen && c ? (
              <>
                <span className="eyebrow">MAKE IT FEEL RIGHT</span>
                <h2>Your settings.</h2>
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
                      void c.saveCalibration();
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
                    timing, not camera latency. Body setup does not require it.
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
                      onClick={() => void c.saveCalibration()}
                    >
                      Save timing offset
                    </button>
                  </div>
                </details>
                <button
                  className="secondary"
                  onClick={() => {
                    setSettingsOpen(false);
                    void c.setup();
                  }}
                >
                  Redo hands-free body setup
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    setSettingsOpen(false);
                    void c.benchmark();
                  }}
                >
                  Run stage + WebGPU self-test
                </button>
                <p className="subtle">
                  Self-test uses synthetic frames and real inference. It does
                  not validate webcam tracking.
                </p>
              </>
            ) : (
              <>
                <span className="eyebrow">THREE MOVES. ENDLESS FEELING.</span>
                <h2>Move with it.</h2>
                <div className="help-moves">
                  <p>
                    <b className="lime">01 / SWEEP</b> Move the indicated wrist
                    through its arrow in the shown direction as it meets the hit
                    line. Lime L is left; lilac R is right.
                  </p>
                  <p>
                    <b className="lilac">02 / POSE</b> Match the upcoming open
                    arms, raised V, or diagonal reach. Hold briefly around the
                    beat.
                  </p>
                  <p>
                    <b>03 / LEAN</b> Gently move your torso into the indicated
                    opening. Keep your feet planted.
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
