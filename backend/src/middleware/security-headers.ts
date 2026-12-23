import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { ValidationError } from "../lib/errors.js";

/**
 * Registers baseline HTTP security controls: defensive headers, explicit CORS
 * allowlist (no wildcard with credentials), and request payload size caps.
 *
 * @param app - Target Hono application instance.
 * @param allowedOrigins - Explicit list of permitted frontend origins.
 */
export function registerSecurityMiddleware(app: Hono, allowedOrigins: string[]): void {
  // Set standard defensive HTTP headers (nosniff, frameguard, referrer-policy)
  app.use("*", secureHeaders());

  // Allow only explicitly configured local frontend origins
  app.use(
    "/api/*",
    cors({
      origin: (origin) => (allowedOrigins.includes(origin) ? origin : ""),
      allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "X-Request-Id"],
      maxAge: 600,
    })
  );

  // Cap JSON request payloads at 100 KB to prevent memory abuse on local APIs
  app.use(
    "/api/*",
    bodyLimit({
      maxSize: 100 * 1024,
      onError: () => {
        throw new ValidationError("Request body exceeds the 100 KB limit.");
      },
    })
  );
}
