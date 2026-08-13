import process from "node:process";
import express from "express";

try {
  process.loadEnvFile?.(".env");
} catch {
  // Local .env is optional; production receives environment variables from Compose.
}

process.env.NODE_ENV ??= "development";
const production = process.env.NODE_ENV === "production";
const host = "0.0.0.0";
const port = Number(process.env.PORT ?? 3100);
const outerApp = express();
let vite;

const runtime = production
  ? await import("./build/server/index.js").then((module) => module.createApp())
  : await import("vite").then(async ({ createServer }) => {
      vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
      outerApp.use(vite.middlewares);
      return vite.ssrLoadModule("./server/app.ts").then((module) => module.createApp());
    });

outerApp.use(runtime.app);

const server = outerApp.listen(port, host, () => {
  runtime.start();
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: "info",
    event: "server_started",
    host,
    port,
    environment: production ? "production" : "development",
  }));
});

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: "info",
    event: "server_shutdown_started",
    signal,
  }));

  const closed = new Promise((resolve) => server.close(resolve));
  const deadline = setTimeout(() => process.exit(1), 8_000);
  deadline.unref();
  await runtime.shutdown();
  await closed;
  await vite?.close();
  clearTimeout(deadline);
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: "info",
    event: "server_stopped",
  }));
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
