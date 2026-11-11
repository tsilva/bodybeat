import { defineConfig } from "vite";
export default defineConfig(({ command }) => ({
  define: command === "build" ? { __SENTRY_DEBUG__: false } : {},
  worker: { format: "es" },
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
}));
