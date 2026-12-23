import crypto from "node:crypto";
import type { MiddlewareHandler } from "hono";

/**
 * Attaches a unique X-Request-Id header to every request and response so
 * backend logs and frontend errors can be correlated cleanly.
 *
 * @returns Hono middleware handler that populates requestId on the response.
 */
export function requestIdMiddleware(): MiddlewareHandler {
  return async (c, next) => {
    // Reuse a caller-supplied request ID if present and reasonably short, otherwise generate one
    const incoming = c.req.header("x-request-id")?.trim();
    const requestId =
      incoming && incoming.length <= 64 ? incoming : crypto.randomUUID();

    c.set("requestId", requestId);
    c.header("X-Request-Id", requestId);
    await next();
  };
}
