const SENSITIVE_KEY_PATTERN = /(password|token|secret|authorization|cookie|apikey|api_key)/i;

/**
 * Recursively clones log metadata and redacts sensitive fields so credentials
 * or headers can never leak into stdout/stderr logs.
 *
 * @param value - Arbitrary structured metadata to sanitize before logging.
 * @returns Sanitized copy with sensitive values replaced by "[REDACTED]".
 */
function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item));
  }

  if (value !== null && typeof value === "object") {
    const sanitized: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      // Mask any field whose name resembles a credential or auth header
      sanitized[key] = SENSITIVE_KEY_PATTERN.test(key) ? "[REDACTED]" : redactValue(entry);
    }
    return sanitized;
  }

  return value;
}

/**
 * Emits a structured single-line JSON log record to stdout or stderr.
 *
 * @param level - Severity level ("info", "warn", or "error").
 * @param context - Structured key-value metadata for debugging and tracing.
 * @param message - Short human-readable log message.
 */
function writeLog(
  level: "info" | "warn" | "error",
  context: Record<string, unknown>,
  message: string
): void {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(redactValue(context) as Record<string, unknown>),
  };

  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
    return;
  }
  console.log(line);
}

/**
 * Minimal structured logger with automatic secret redaction.
 */
export const logger = {
  /**
   * Logs an informational event.
   *
   * @param context - Structured metadata attached to the event.
   * @param message - Plain-English event summary.
   */
  info(context: Record<string, unknown>, message: string): void {
    writeLog("info", context, message);
  },

  /**
   * Logs a recoverable warning event.
   *
   * @param context - Structured metadata attached to the warning.
   * @param message - Plain-English warning summary.
   */
  warn(context: Record<string, unknown>, message: string): void {
    writeLog("warn", context, message);
  },

  /**
   * Logs an unexpected error event.
   *
   * @param context - Structured metadata (e.g., requestId, error name).
   * @param message - Plain-English error summary.
   */
  error(context: Record<string, unknown>, message: string): void {
    writeLog("error", context, message);
  },
};
