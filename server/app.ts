import "react-router";
import { EventEmitter } from "node:events";
import express, { type Response } from "express";
import { createRequestHandler } from "@react-router/express";
import { closeDatabase, verifyDatabase } from "../app/lib/db.server";
import { log } from "../app/lib/log.server";
import { createSimulator } from "../app/lib/monitor.server";
import type { GraphUpdatedEvent } from "../app/lib/types";

export function createApp() {
  const app = express();
  const updates = new EventEmitter();
  const connections = new Set<Response>();
  const processStartedAt = Math.floor(Date.now() / 1_000);
  const simulator = createSimulator((event) => updates.emit("graph-updated", event));

  app.disable("x-powered-by");

  app.get("/healthz", (_request, response) => {
    response.set("Cache-Control", "no-store").json({
      status: "ok",
      uptimeSeconds: Math.floor(process.uptime()),
      simulatorEnabled: process.env.SIMULATOR_ENABLED !== "false",
    });
  });

  app.get("/events", (request, response) => {
    response.status(200);
    response.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    response.flushHeaders();
    response.write("retry: 3000\n\n");
    response.write(`: connected ${processStartedAt}\n\n`);
    connections.add(response);

    const send = (event: GraphUpdatedEvent) => {
      response.write(`id: ${processStartedAt}-${event.sequence}\n`);
      response.write("event: graph-updated\n");
      response.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    updates.on("graph-updated", send);
    const heartbeat = setInterval(() => response.write(": heartbeat\n\n"), 15_000);
    log("info", "sse_connected", { remoteAddress: request.ip, active: connections.size });

    let closed = false;
    request.on("close", () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      updates.off("graph-updated", send);
      connections.delete(response);
      log("info", "sse_disconnected", { remoteAddress: request.ip, active: connections.size });
    });
  });

  if (process.env.NODE_ENV === "production") {
    app.use(
      "/assets",
      express.static("build/client/assets", { immutable: true, maxAge: "1y" }),
    );
    app.use(express.static("build/client", { maxAge: "1h" }));
  }

  app.use(
    createRequestHandler({
      build: () => import("virtual:react-router/server-build"),
    }),
  );

  return {
    app,
    start() {
      void verifyDatabase();
      simulator.start();
    },
    async shutdown() {
      simulator.stop();
      for (const response of connections) response.end();
      connections.clear();
      updates.removeAllListeners();
      await closeDatabase();
      log("info", "application_resources_closed");
    },
  };
}
