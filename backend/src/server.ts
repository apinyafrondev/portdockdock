import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { env, projectRoot } from "./config/env.js";
import { createDatabase } from "./lib/db.js";
import { logger } from "./lib/logger.js";

/**
 * Boots the HarborPorts Manager backend server bound to loopback (127.0.0.1)
 * and registers graceful shutdown handlers to close HTTP and SQLite cleanly.
 */
function startServer(): void {
  const db = createDatabase(env.DB_PATH, true, env.WORKSPACE_ROOT);
  const app = createApp({
    db,
    workspaceRoot: env.WORKSPACE_ROOT,
    projectRoot,
    corsOrigins: env.CORS_ORIGINS,
  });

  const server = serve({
    fetch: app.fetch,
    hostname: env.HOST,
    port: env.PORT,
  });

  logger.info(
    {
      host: env.HOST,
      port: env.PORT,
      dbPath: env.DB_PATH,
      workspaceRoot: env.WORKSPACE_ROOT,
    },
    "HarborPorts Manager API started"
  );

  registerShutdownHandlers(() => {
    server.close();
    db.close();
  });
}

/**
 * Registers SIGINT and SIGTERM listeners so in-flight HTTP requests and SQLite
 * WAL checkpoints finish cleanly before process exit.
 *
 * @param cleanup - Callback that closes the HTTP server and SQLite connection.
 */
function registerShutdownHandlers(cleanup: () => void): void {
  let shuttingDown = false;

  const shutdown = (signal: string): void => {
    // Guard against duplicate signals causing double-close errors
    if (shuttingDown) return;
    shuttingDown = true;

    logger.info({ signal }, "Graceful shutdown initiated");
    try {
      cleanup();
    } finally {
      process.exit(0);
    }
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  if (process.platform === "win32") {
    process.on("SIGBREAK", () => shutdown("SIGBREAK"));
  }
}

startServer();
