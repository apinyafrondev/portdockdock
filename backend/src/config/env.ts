import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const currentFileDir = path.dirname(fileURLToPath(import.meta.url));
// Project root is three levels above src/config/env.ts (harborports_manager/)
export const projectRoot = path.resolve(currentFileDir, "..", "..", "..");
// Default workspace root is the parent Kussoriz directory
const defaultWorkspaceRoot = path.resolve(projectRoot, "..");
const defaultDbPath = path.join(projectRoot, "data", "harborports.sqlite");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1024).max(65535).default(5011),
  DB_PATH: z.string().min(1).default(defaultDbPath),
  WORKSPACE_ROOT: z.string().min(1).default(defaultWorkspaceRoot),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:5010,http://127.0.0.1:5010")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
    ),
});

export type AppEnv = z.infer<typeof envSchema>;

/**
 * Parses and validates environment variables once at startup so the server
 * fails fast if any port, path, or origin setting is malformed.
 *
 * @param rawEnv - Source environment dictionary (defaults to process.env).
 * @returns Strictly typed and validated environment configuration.
 * @throws {Error} When any environment variable fails Zod validation.
 */
export function loadEnv(rawEnv: Record<string, string | undefined> = process.env): AppEnv {
  // Use safeParse so we can format clear, actionable error messages on boot
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return parsed.data;
}

export const env: AppEnv = loadEnv();
