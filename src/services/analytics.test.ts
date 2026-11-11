import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { transformWithEsbuild } from "vite";

const source = await readFile(
  new URL("./analytics.ts", import.meta.url),
  "utf8",
);

async function analyticsFixture({ ssr = false, denied = false } = {}) {
  const { code } = await transformWithEsbuild(source, "analytics.ts", {
    loader: "ts",
    format: "cjs",
    define: {
      "import.meta.env.SSR": String(ssr),
      "import.meta.env.PROD": "true",
      "import.meta.env.VITE_GA4_MEASUREMENT_ID": '"G-TEST1234"',
    },
  });
  const scripts: { src?: string }[] = [];
  const storage = { reads: 0 };
  const window: Record<string, unknown> = {};
  const module = { exports: {} as Record<string, any> };
  const context = vm.createContext({
    module,
    exports: module.exports,
    window,
    ...(!ssr && {
      location: {
        hostname: "bodybeat.tsilva.eu",
        origin: "https://bodybeat.tsilva.eu",
      },
    }),
    localStorage: {
      getItem: () => {
        storage.reads++;
        return denied ? "denied" : null;
      },
    },
    document: {
      createElement: () => ({}),
      head: { append: (script: { src?: string }) => scripts.push(script) },
    },
  });
  new vm.Script(code).runInContext(context);
  return { analytics: module.exports, scripts, window, storage };
}

test("server rendering works without location and cannot start analytics", async () => {
  const { analytics, scripts, window, storage } = await analyticsFixture({
    ssr: true,
  });
  assert.equal(analytics.analyticsAvailable, false);
  analytics.setAnalyticsEnabled(analytics.readAnalyticsPreference());
  assert.equal(scripts.length, 0);
  assert.equal(window.dataLayer, undefined);
  assert.equal(storage.reads, 0);
});

test("a stored opt-out makes no initial analytics request", async () => {
  const { analytics, scripts, window } = await analyticsFixture({
    denied: true,
  });
  assert.equal(analytics.analyticsAvailable, true);
  assert.equal(analytics.readAnalyticsPreference(), false);
  analytics.setAnalyticsEnabled(analytics.readAnalyticsPreference());
  assert.equal(scripts.length, 0);
  assert.equal(window.dataLayer, undefined);
});

test("the existing default and later opt-out still work", async () => {
  const { analytics, scripts, window } = await analyticsFixture();
  assert.equal(analytics.readAnalyticsPreference(), true);
  analytics.setAnalyticsEnabled(analytics.readAnalyticsPreference());
  assert.equal(scripts.length, 1);
  assert.equal(window["ga-disable-G-TEST1234"], false);
  analytics.setAnalyticsEnabled(false);
  assert.equal(window["ga-disable-G-TEST1234"], true);
  assert.equal(scripts.length, 1);
});
