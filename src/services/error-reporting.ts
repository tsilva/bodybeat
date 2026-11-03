/// <reference types="vite/client" />

import { globalHandlersIntegration, init } from "@sentry/browser";

export function startErrorReporting(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (
    !import.meta.env.PROD ||
    location.hostname !== "bodybeat.tsilva.eu" ||
    !dsn
  )
    return;

  init({
    dsn,
    environment: "production",
    release: import.meta.env.VITE_VERCEL_GIT_COMMIT_SHA,
    sendDefaultPii: false,
    defaultIntegrations: false,
    integrations: [globalHandlersIntegration()],
    beforeSend(event) {
      // Build the report from an allowlist. Error text, URLs, user state and
      // breadcrumbs can carry data that should stay on the device.
      const values = event.exception?.values?.flatMap((exception) => {
        const frames = exception.stacktrace?.frames?.flatMap((frame) => {
          const filename = frame.filename?.replace(location.origin, "");
          return filename && /^\/assets\/[\w.-]+\.js$/.test(filename)
            ? [{ filename, lineno: frame.lineno, colno: frame.colno }]
            : [];
        });
        return frames?.length
          ? [
              {
                type: "Error",
                value: "Bodybeat browser error",
                stacktrace: { frames },
              },
            ]
          : [];
      });
      if (!values?.length) return null;
      return {
        type: event.type,
        event_id: event.event_id,
        timestamp: event.timestamp,
        platform: event.platform,
        environment: event.environment,
        release: event.release,
        exception: { values },
      };
    },
  });
}
