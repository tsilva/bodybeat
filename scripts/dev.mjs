import { createServer as createViteServer } from "vite";
import { createServer as createPortProbe } from "node:net";
const args = process.argv.slice(2);
const portIndex = args.indexOf("--port");
const requested = portIndex < 0 ? "auto" : args[portIndex + 1];
if (requested !== "auto" && !/^\d+$/.test(requested ?? ""))
  throw new Error("Use --port auto or a port number.");
async function availablePort() {
  const probe = createPortProbe();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = probe.address().port;
  await new Promise((resolve, reject) =>
    probe.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}
// Vite treats numeric 0 as its default; allocate an ephemeral port explicitly.
const server = await createViteServer({
  server: {
    host: "127.0.0.1",
    port: requested === "auto" ? await availablePort() : Number(requested),
    strictPort: true,
  },
  worker: { format: "es" },
});
await server.listen();
server.printUrls();
