import { defineConfig } from "vite";

export default defineConfig(({ command, isSsrBuild }) => ({
  define: command === "build" ? { __SENTRY_DEBUG__: false } : {},
  worker: { format: "es" },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1500,
    sourcemap:
      command === "build" &&
      !isSsrBuild &&
      process.env.SENTRY_MAP_HANDOFF === "true",
  },
}));
