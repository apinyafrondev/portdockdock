import { z } from "zod";

export const PORT_CATEGORIES = [
  "frontend",
  "backend",
  "fullstack",
  "database",
  "tool",
  "other",
] as const;

export const PORT_PROTOCOLS = ["http", "https", "tcp", "ws"] as const;
export const PORT_STATUSES = ["active", "reserved", "deprecated"] as const;
export const PORT_SOURCES = ["manual", "scanner", "cli"] as const;

export type PortCategory = (typeof PORT_CATEGORIES)[number];
export type PortProtocol = (typeof PORT_PROTOCOLS)[number];
export type PortStatus = (typeof PORT_STATUSES)[number];
export type PortSource = (typeof PORT_SOURCES)[number];

/**
 * Default port allocation ranges per category used by the auto-suggest feature.
 */
export const CATEGORY_PORT_RANGES: Record<
  PortCategory,
  { label: string; start: number; end: number }
> = {
  frontend: { label: "Frontend / Web", start: 3000, end: 3999 },
  backend: { label: "Backend / API", start: 4000, end: 4999 },
  tool: { label: "Tools / Admin", start: 5010, end: 5999 },
  database: { label: "Database / Infra", start: 6000, end: 6999 },
  fullstack: { label: "Fullstack", start: 7000, end: 7999 },
  other: { label: "Other Services", start: 8000, end: 8999 },
};

export const createPortSchema = z.object({
  projectName: z.string().trim().min(1, "Project name is required").max(120),
  folderName: z.string().trim().max(120).optional().nullable(),
  serviceName: z.string().trim().min(1).max(60).default("main"),
  port: z.coerce
    .number()
    .int("Port must be an integer")
    .min(1024, "Port must be between 1024 and 65535")
    .max(65535, "Port must be between 1024 and 65535"),
  category: z.enum(PORT_CATEGORIES).default("frontend"),
  protocol: z.enum(PORT_PROTOCOLS).default("http"),
  techStack: z.string().trim().max(160).optional().nullable(),
  status: z.enum(PORT_STATUSES).default("active"),
  localUrl: z.string().trim().max(240).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  source: z.enum(PORT_SOURCES).default("manual"),
});

export const updatePortSchema = createPortSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const listPortsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.enum(PORT_CATEGORIES).optional(),
  status: z.enum(PORT_STATUSES).optional(),
  live: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});

export const checkPortQuerySchema = z.object({
  port: z.coerce
    .number()
    .int("Port must be an integer")
    .min(1024, "Port must be between 1024 and 65535")
    .max(65535, "Port must be between 1024 and 65535"),
});

export const suggestPortQuerySchema = z.object({
  category: z.enum(PORT_CATEGORIES).default("frontend"),
});

export const scanWorkspaceBodySchema = z.object({
  dryRun: z.boolean().default(true),
  workspaceIds: z.array(z.coerce.number().int().positive()).optional(),
});

export const createWorkspaceSchema = z.object({
  label: z.string().trim().min(1).max(80).optional(),
  path: z.string().trim().min(1, "Workspace path is required").max(500),
  enabled: z.boolean().default(true),
});

export const updateWorkspaceSchema = z
  .object({
    label: z.string().trim().min(1, "Label cannot be empty").max(80).optional(),
    path: z.string().trim().min(1, "Workspace path cannot be empty").max(500).optional(),
    enabled: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

const folderNameSchema = z
  .string()
  .trim()
  .min(1, "Folder name is required")
  .max(255)
  .refine(
    (name) =>
      name !== "." &&
      name !== ".." &&
      !name.includes("/") &&
      !name.includes("\\") &&
      !name.includes("\0"),
    { message: "Folder name must be a single directory name without path separators" }
  );

export const updateWorkspaceFoldersSchema = z.object({
  rules: z
    .array(
      z.object({
        folderName: folderNameSchema,
        included: z.boolean(),
      })
    )
    .max(1000),
});

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive("ID must be a positive integer"),
});

export const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type CreatePortInput = z.infer<typeof createPortSchema>;
export type UpdatePortInput = z.infer<typeof updatePortSchema>;
export type ListPortsQuery = z.infer<typeof listPortsQuerySchema>;
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
export type WorkspaceFolderRuleInput = z.infer<typeof updateWorkspaceFoldersSchema>["rules"][number];
