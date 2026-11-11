import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { transformWithEsbuild } from "vite";

const source = await readFile(new URL("../main.tsx", import.meta.url), "utf8");
const { code } = await transformWithEsbuild(source, "main.tsx", {
  loader: "tsx",
  format: "cjs",
  jsx: "automatic",
});

for (const populated of [true, false]) {
  test(`error reporting precedes ${populated ? "hydration" : "client rendering"}`, () => {
    const calls: string[] = [];
    const root = { childElementCount: populated ? 1 : 0 };
    const modules = {
      "react/jsx-runtime": { jsx: () => ({}) },
      "react-dom/client": {
        hydrateRoot(element: unknown) {
          assert.equal(element, root);
          calls.push("hydrate");
        },
        createRoot(element: unknown) {
          assert.equal(element, root);
          calls.push("create");
          return { render: () => calls.push("render") };
        },
      },
      "./App.tsx": { App() {} },
      "./services/error-reporting.ts": {
        startErrorReporting: () => calls.push("report"),
      },
    };
    const context = vm.createContext({
      require(name: keyof typeof modules) {
        assert.ok(name in modules);
        return modules[name];
      },
      document: {
        getElementById(id: string) {
          assert.equal(id, "root");
          return root;
        },
      },
    });
    new vm.Script(code).runInContext(context);
    assert.deepEqual(
      calls,
      populated ? ["report", "hydrate"] : ["report", "create", "render"],
    );
  });
}
