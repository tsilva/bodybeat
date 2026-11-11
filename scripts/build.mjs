import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";

await build();
await mkdir(".internal/build", { recursive: true });
const scratch = await mkdtemp(resolve(".internal/build/prerender-"));
try {
  await build({
    logLevel: "warn",
    build: {
      ssr: "src/prerender.tsx",
      outDir: scratch,
      emptyOutDir: true,
      copyPublicDir: false,
    },
  });
  const { renderInitialApp } = await import(
    pathToFileURL(resolve(scratch, "prerender.js")).href
  );
  const html = await readFile("dist/index.html", "utf8");
  const emptyRoot = '<div id="root"></div>';
  if (html.split(emptyRoot).length !== 2)
    throw new Error("Expected exactly one empty application root.");
  const initialApp = renderInitialApp();
  if (!initialApp) throw new Error("Initial application render was empty.");
  await writeFile(
    "dist/index.html",
    html.replace(emptyRoot, `<div id="root">${initialApp}</div>`),
  );
} finally {
  await rm(scratch, { recursive: true, force: true });
}
