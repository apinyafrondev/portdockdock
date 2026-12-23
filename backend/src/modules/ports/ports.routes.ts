import { Hono } from "hono";
import type { ZodType, ZodTypeDef } from "zod";
import { ValidationError } from "../../lib/errors.js";
import {
  auditQuerySchema,
  checkPortQuerySchema,
  createPortSchema,
  createWorkspaceSchema,
  idParamSchema,
  listPortsQuerySchema,
  scanWorkspaceBodySchema,
  suggestPortQuerySchema,
  updatePortSchema,
  updateWorkspaceFoldersSchema,
  updateWorkspaceSchema,
} from "./ports.schema.js";
import type { PortsService } from "./ports.service.js";

/**
 * Validates untrusted input against a Zod schema and throws a structured
 * ValidationError (HTTP 400) if any field fails validation.
 *
 * @param schema - Zod schema to validate against.
 * @param input - Untrusted query, param, or JSON body data.
 * @returns Strongly typed validated output.
 * @throws {ValidationError} When input does not conform to the schema.
 */
function parseOrThrow<T>(schema: ZodType<T, ZodTypeDef, unknown>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError("Request validation failed.", result.error.flatten());
  }
  return result.data;
}

/**
 * Parses the JSON body of an incoming Hono request safely, converting malformed
 * JSON syntax errors into a 400 ValidationError instead of an unhandled 500.
 *
 * @param readJson - Callback returning the parsed JSON promise from Hono context.
 * @returns Parsed JSON payload.
 * @throws {ValidationError} When the request body is not valid JSON.
 */
async function readJsonBody(readJson: () => Promise<unknown>): Promise<unknown> {
  try {
    return await readJson();
  } catch {
    throw new ValidationError("Request body must be valid JSON.");
  }
}

/**
 * Builds the Hono router for all /api/ports endpoints, keeping HTTP parsing
 * cleanly separated from business rules in PortsService.
 *
 * @param service - Initialized PortsService instance.
 * @returns Mounted Hono sub-application.
 */
export function createPortsRoutes(service: PortsService): Hono {
  const router = new Hono();

  // List registered ports with optional search/category/status filters and live TCP probe
  router.get("/", async (c) => {
    const query = parseOrThrow(listPortsQuerySchema, {
      search: c.req.query("search"),
      category: c.req.query("category"),
      status: c.req.query("status"),
      live: c.req.query("live"),
    });
    const items = await service.listPorts(query);
    return c.json({ data: items });
  });

  // Aggregated dashboard KPIs, category distribution, and next available port slots
  router.get("/summary", async (c) => {
    const summary = await service.getSummary();
    return c.json({ data: summary });
  });

  // Check whether a specific port is registered in SQLite or currently listening on OS
  router.get("/check", async (c) => {
    const { port } = parseOrThrow(checkPortQuerySchema, {
      port: c.req.query("port"),
    });
    const result = await service.checkPort(port);
    return c.json({ data: result });
  });

  // Suggest the next free port in a category's designated range
  router.get("/suggest", async (c) => {
    const { category } = parseOrThrow(suggestPortQuerySchema, {
      category: c.req.query("category"),
    });
    const suggestion = await service.suggestNextPort(category);
    return c.json({ data: suggestion });
  });

  // Recent audit trail of port allocations, updates, scans, and releases
  router.get("/audit", (c) => {
    const { limit } = parseOrThrow(auditQuerySchema, {
      limit: c.req.query("limit"),
    });
    const logs = service.getAuditLogs(limit);
    return c.json({ data: logs });
  });

  // List configured scan workspaces with host existence and subfolder counts
  router.get("/workspaces", (c) => {
    const workspaces = service.listWorkspaces();
    return c.json({ data: workspaces });
  });

  // Register a new workspace root directory to scan
  router.post("/workspaces", async (c) => {
    const rawBody = await readJsonBody(() => c.req.json());
    const input = parseOrThrow(createWorkspaceSchema, rawBody);
    const created = service.createWorkspace(input);
    return c.json({ data: created }, 201);
  });

  // Update workspace label, path, or enabled toggle
  router.patch("/workspaces/:id", async (c) => {
    const { id } = parseOrThrow(idParamSchema, { id: c.req.param("id") });
    const rawBody = await readJsonBody(() => c.req.json());
    const patch = parseOrThrow(updateWorkspaceSchema, rawBody);
    const updated = service.updateWorkspace(id, patch);
    return c.json({ data: updated });
  });

  // Remove a configured scan workspace and its subfolder rules
  router.delete("/workspaces/:id", (c) => {
    const { id } = parseOrThrow(idParamSchema, { id: c.req.param("id") });
    const deleted = service.deleteWorkspace(id);
    return c.json({ data: deleted });
  });

  // List immediate subfolders inside a workspace and their include/exclude state
  router.get("/workspaces/:id/folders", (c) => {
    const { id } = parseOrThrow(idParamSchema, { id: c.req.param("id") });
    const result = service.listWorkspaceFolders(id);
    return c.json({ data: result });
  });

  // Save subfolder include/exclude selections for a workspace
  router.put("/workspaces/:id/folders", async (c) => {
    const { id } = parseOrThrow(idParamSchema, { id: c.req.param("id") });
    const rawBody = await readJsonBody(() => c.req.json());
    const { rules } = parseOrThrow(updateWorkspaceFoldersSchema, rawBody);
    const result = service.updateWorkspaceFolders(id, rules);
    return c.json({ data: result });
  });

  // Scan configured workspace directories (dryRun: true for preview, false to import)
  router.post("/scan", async (c) => {
    const rawBody = await readJsonBody(() => c.req.json().catch(() => ({})));
    const { dryRun, workspaceIds } = parseOrThrow(scanWorkspaceBodySchema, rawBody);
    const result = service.scanWorkspace({ dryRun, workspaceIds });
    return c.json({ data: result });
  });

  // Register a new port allocation
  router.post("/", async (c) => {
    const rawBody = await readJsonBody(() => c.req.json());
    const input = parseOrThrow(createPortSchema, rawBody);
    const created = service.createPort(input);
    return c.json({ data: created }, 201);
  });

  // Update an existing port allocation by ID
  router.patch("/:id", async (c) => {
    const { id } = parseOrThrow(idParamSchema, { id: c.req.param("id") });
    const rawBody = await readJsonBody(() => c.req.json());
    const patch = parseOrThrow(updatePortSchema, rawBody);
    const updated = service.updatePort(id, patch);
    return c.json({ data: updated });
  });

  // Release (delete) a port allocation by ID
  router.delete("/:id", (c) => {
    const { id } = parseOrThrow(idParamSchema, { id: c.req.param("id") });
    const deleted = service.deletePort(id);
    return c.json({ data: deleted });
  });

  return router;
}
