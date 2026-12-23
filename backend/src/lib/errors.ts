import type { ContentfulStatusCode } from "hono/utils/http-status";

/**
 * Base application error that maps cleanly to a safe, predictable HTTP response
 * without leaking internal stack traces or raw SQLite messages to clients.
 */
export class AppError extends Error {
  public readonly statusCode: ContentfulStatusCode;
  public readonly code: string;
  public readonly details?: unknown;

  /**
   * Creates a typed application error with HTTP status and machine-readable code.
   *
   * @param message - Safe human-readable error message for API consumers.
   * @param statusCode - HTTP status code to send back (e.g., 400, 404, 409).
   * @param code - Stable uppercase error identifier (e.g., PORT_CONFLICT).
   * @param details - Optional structured context (such as Zod field errors).
   */
  constructor(
    message: string,
    statusCode: ContentfulStatusCode,
    code: string,
    details?: unknown
  ) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * Represents a client input validation failure (HTTP 400).
 */
export class ValidationError extends AppError {
  /**
   * Creates a 400 Bad Request error with optional field-level validation issues.
   *
   * @param message - Summary of what failed validation.
   * @param details - Optional array or map of field errors.
   */
  constructor(message: string, details?: unknown) {
    super(message, 400, "VALIDATION_ERROR", details);
  }
}

/**
 * Represents a missing resource error (HTTP 404).
 */
export class NotFoundError extends AppError {
  /**
   * Creates a 404 Not Found error for missing port allocations.
   *
   * @param message - Description of the missing resource.
   */
  constructor(message: string) {
    super(message, 404, "NOT_FOUND");
  }
}

/**
 * Represents a duplicate port or uniqueness conflict (HTTP 409).
 */
export class ConflictError extends AppError {
  /**
   * Creates a 409 Conflict error when a port is already reserved.
   *
   * @param message - Description of the port conflict.
   * @param details - Optional metadata about the conflicting allocation.
   */
  constructor(message: string, details?: unknown) {
    super(message, 409, "PORT_CONFLICT", details);
  }
}

/**
 * Normalizes any thrown value into a safe HTTP error payload so raw internal
 * errors and stack traces are never exposed to API callers.
 *
 * @param err - Unknown error caught by the Hono global error handler.
 * @returns HTTP status code and JSON-serializable error body.
 */
export function toSafeHttpError(err: unknown): {
  statusCode: ContentfulStatusCode;
  body: { error: { code: string; message: string; details?: unknown } };
} {
  // Known AppError instances already carry safe, client-facing messages
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      body: {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      },
    };
  }

  // Fallback for unexpected exceptions: hide internals and return generic 500
  return {
    statusCode: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected internal error occurred.",
      },
    },
  };
}
