import type Database from "better-sqlite3";
import { Hono } from "hono";
import { toSafeHttpError } from "./lib/errors.js";
import { logger } from "./lib/logger.js";
import { requestIdMiddleware } from "./middleware/request-id.js";
import { registerSecurityMiddleware } from "./middleware/security-headers.js";
import { PortsRepository } from "./modules/ports/ports.repo.js";
import { createPortsRoutes } from "./modules/ports/ports.routes.js";
import { PortsService, probeLocalPort } from "./modules/ports/ports.service.js";

export interface CreateAppOptions {
  db: Database.Database;
  workspaceRoot: string;
  projectRoot?: string;
  corsOrigins: string[];
  portProber?: (port: number) => Promise<boolean>;
}

/**
 * Assembles the Hono HTTP application with request tracing, security headers,
 * health endpoints, port management routes, and safe global error handling.
 *
 * @param options - Runtime dependencies injected for production or tests.
 * @returns Configured Hono application instance.
 */
export function createApp(options: CreateAppOptions): Hono {
  const app = new Hono();

  // Attach request tracing IDs before all other middleware
  app.use("*", requestIdMiddleware());

  // Apply defensive headers, explicit CORS allowlist, and body size caps
  registerSecurityMiddleware(app, options.corsOrigins);

  // Liveness endpoint: confirms the Node.js event loop is responsive
  app.get("/healthz", (c) => {
    return c.json({
      status: "ok",
      service: "harborports_manager",
      timestamp: new Date().toISOString(),
    });
  });

  // Readiness endpoint: verifies SQLite is open and accepts simple queries
  app.get("/readyz", (c) => {
    options.db.prepare("SELECT 1").get();
    return c.json({
      status: "ready",
      database: "sqlite-wal",
      timestamp: new Date().toISOString(),
    });
  });

  const portsRepo = new PortsRepository(options.db);
  const portsService = new PortsService(
    portsRepo,
    options.workspaceRoot,
    options.portProber ?? probeLocalPort,
    options.projectRoot
  );

  app.route("/api/ports", createPortsRoutes(portsService));

  // Standardized 404 payload for unknown API paths
  app.notFound((c) => {
    return c.json(
      {
        error: {
          code: "NOT_FOUND",
          message: `Route ${c.req.method} ${c.req.path} does not exist.`,
        },
      },
      404
    );
  });

  // Global error handler maps AppError and unexpected failures into safe JSON
  app.onError((err, c) => {
    const safe = toSafeHttpError(err);
    if (safe.statusCode >= 500) {
      logger.error(
        {
          requestId: c.res.headers.get("X-Request-Id"),
          method: c.req.method,
          path: c.req.path,
          errorName: err instanceof Error ? err.name : "UnknownError",
        },
        "Unhandled server error"
      );
    }
    return c.json(safe.body, safe.statusCode);
  });

  return app;
}
