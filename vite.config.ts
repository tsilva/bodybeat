import { sentryVitePlugin } from "@sentry/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig(({ command, isSsrBuild }) => {
  const { REQUIRE_SOURCE_MAPS, SENTRY_AUTH_TOKEN, VERCEL_GIT_COMMIT_SHA } = process.env;
  const uploadSourceMaps = command === "build" && !isSsrBuild && REQUIRE_SOURCE_MAPS === "true";

  if (uploadSourceMaps && (!SENTRY_AUTH_TOKEN || !process.env.VITE_SENTRY_DSN || !VERCEL_GIT_COMMIT_SHA)) {
    throw new Error("Missing Sentry build token, public DSN, or release commit");
  }

  return {
    define: {
      ...(command === "build" && { __SENTRY_DEBUG__: false }),
      ...(uploadSourceMaps && {
        "import.meta.env.VITE_VERCEL_GIT_COMMIT_SHA": JSON.stringify(VERCEL_GIT_COMMIT_SHA),
      }),
    },
    worker: { format: "es" },
    build: { target: "es2022", chunkSizeWarningLimit: 1500, sourcemap: uploadSourceMaps ? "hidden" : false },
    plugins: uploadSourceMaps ? [sentryVitePlugin({
      authToken: SENTRY_AUTH_TOKEN,
      org: "tsilva",
      project: "bodybeat",
      release: { name: VERCEL_GIT_COMMIT_SHA, setCommits: false },
      sourcemaps: { filesToDeleteAfterUpload: ["dist/**/*.map"] },
    })] : [],
  };
});
