import type Database from "better-sqlite3";
import type {
  CreatePortInput,
  PortCategory,
  PortProtocol,
  PortSource,
  PortStatus,
  UpdatePortInput,
  WorkspaceFolderRuleInput,
} from "./ports.schema.js";

export interface PortAllocation {
  id: number;
  projectName: string;
  folderName: string | null;
  serviceName: string;
  port: number;
  category: PortCategory;
  protocol: PortProtocol;
  techStack: string | null;
  status: PortStatus;
  localUrl: string | null;
  notes: string | null;
  source: PortSource;
  createdAt: string;
  updatedAt: string;
}

export interface PortAuditLog {
  id: number;
  action: "create" | "update" | "delete" | "scan_import" | "system_seed";
  port: number;
  projectName: string;
  details: string | null;
  createdAt: string;
}

export interface ScanWorkspaceRecord {
  id: number;
  label: string;
  path: string;
  enabled: boolean;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ScanFolderRule {
  id: number;
  workspaceId: number;
  folderName: string;
  included: boolean;
  updatedAt: string;
}

interface RawPortRow {
  id: number;
  project_name: string;
  folder_name: string | null;
  service_name: string;
  port: number;
  category: PortCategory;
  protocol: PortProtocol;
  tech_stack: string | null;
  status: PortStatus;
  local_url: string | null;
  notes: string | null;
  source: PortSource;
  created_at: string;
  updated_at: string;
}

interface RawAuditRow {
  id: number;
  action: PortAuditLog["action"];
  port: number;
  project_name: string;
  details: string | null;
  created_at: string;
}

interface RawWorkspaceRow {
  id: number;
  label: string;
  path: string;
  enabled: number;
  is_default: number;
  created_at: string;
  updated_at: string;
}

interface RawFolderRuleRow {
  id: number;
  workspace_id: number;
  folder_name: string;
  included: number;
  updated_at: string;
}

/**
 * Maps a raw SQLite snake_case row from port_allocations into a clean camelCase object.
 *
 * @param row - Raw database row from better-sqlite3.
 * @returns Strongly typed PortAllocation entity.
 */
function mapPortRow(row: RawPortRow): PortAllocation {
  return {
    id: row.id,
    projectName: row.project_name,
    folderName: row.folder_name,
    serviceName: row.service_name,
    port: row.port,
    category: row.category,
    protocol: row.protocol,
    techStack: row.tech_stack,
    status: row.status,
    localUrl: row.local_url,
    notes: row.notes,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Maps a raw SQLite row from port_audit_logs into a camelCase audit record.
 *
 * @param row - Raw audit log row from better-sqlite3.
 * @returns Strongly typed PortAuditLog entity.
 */
function mapAuditRow(row: RawAuditRow): PortAuditLog {
  return {
    id: row.id,
    action: row.action,
    port: row.port,
    projectName: row.project_name,
    details: row.details,
    createdAt: row.created_at,
  };
}

function mapWorkspaceRow(row: RawWorkspaceRow): ScanWorkspaceRecord {
  return {
    id: row.id,
    label: row.label,
    path: row.path,
    enabled: row.enabled === 1,
    isDefault: row.is_default === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapFolderRuleRow(row: RawFolderRuleRow): ScanFolderRule {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    folderName: row.folder_name,
    included: row.included === 1,
    updatedAt: row.updated_at,
  };
}

/**
 * Repository encapsulating all parameterized SQLite queries for port allocations
 * and audit logs so business logic stays decoupled from SQL syntax.
 */
export class PortsRepository {
  private readonly db: Database.Database;

  /**
   * Creates a PortsRepository bound to a better-sqlite3 database instance.
   *
   * @param db - Initialized better-sqlite3 database connection.
   */
  constructor(db: Database.Database) {
    this.db = db;
  }

  /**
   * Lists port allocations matching optional search, category, and status filters,
   * ordered ascending by port number.
   *
   * @param filters - Optional search string, category, and status constraints.
   * @returns Array of matching PortAllocation records.
   */
  public findAll(filters?: {
    search?: string;
    category?: PortCategory;
    status?: PortStatus;
  }): PortAllocation[] {
    const conditions: string[] = [];
    const params: Record<string, unknown> = {};

    if (filters?.category) {
      conditions.push("category = @category");
      params.category = filters.category;
    }

    if (filters?.status) {
      conditions.push("status = @status");
      params.status = filters.status;
    }

    if (filters?.search && filters.search.trim().length > 0) {
      // Search across project name, folder, service, tech stack, notes, and port number
      conditions.push(
        "(project_name LIKE @search OR folder_name LIKE @search OR service_name LIKE @search OR tech_stack LIKE @search OR notes LIKE @search OR CAST(port AS TEXT) LIKE @search)"
      );
      params.search = `%${filters.search.trim()}%`;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const sql = `SELECT * FROM port_allocations ${whereClause} ORDER BY port ASC`;

    const rows = this.db.prepare(sql).all(params) as RawPortRow[];
    return rows.map(mapPortRow);
  }

  /**
   * Finds a single port allocation by its numeric primary key.
   *
   * @param id - Primary key of the allocation.
   * @returns Matching PortAllocation or null if not found.
   */
  public findById(id: number): PortAllocation | null {
    const row = this.db
      .prepare("SELECT * FROM port_allocations WHERE id = ?")
      .get(id) as RawPortRow | undefined;
    return row ? mapPortRow(row) : null;
  }

  /**
   * Finds a single port allocation by its unique TCP port number.
   *
   * @param port - TCP port number (1024-65535).
   * @returns Matching PortAllocation or null if the port is not registered.
   */
  public findByPort(port: number): PortAllocation | null {
    const row = this.db
      .prepare("SELECT * FROM port_allocations WHERE port = ?")
      .get(port) as RawPortRow | undefined;
    return row ? mapPortRow(row) : null;
  }

  /**
   * Returns a Set of all currently registered port numbers for fast lookup
   * during port suggestion and workspace scanning.
   *
   * @returns Set of registered TCP port numbers.
   */
  public findAllUsedPorts(): Set<number> {
    const rows = this.db
      .prepare("SELECT port FROM port_allocations")
      .all() as Array<{ port: number }>;
    return new Set(rows.map((r) => r.port));
  }

  /**
   * Inserts a new port allocation and records an audit log entry inside a single
   * atomic transaction.
   *
   * @param input - Validated port creation payload.
   * @param auditAction - Audit action label ("create" or "scan_import").
   * @param auditDetail - Human-readable audit description.
   * @returns Newly created PortAllocation record.
   */
  public create(
    input: CreatePortInput,
    auditAction: "create" | "scan_import" = "create",
    auditDetail?: string
  ): PortAllocation {
    const localUrl =
      input.localUrl && input.localUrl.length > 0
        ? input.localUrl
        : `${input.protocol === "https" ? "https" : "http"}://localhost:${input.port}`;

    const insertTx = this.db.transaction(() => {
      const result = this.db
        .prepare(
          `INSERT INTO port_allocations (
            project_name, folder_name, service_name, port, category,
            protocol, tech_stack, status, local_url, notes, source
          ) VALUES (
            @projectName, @folderName, @serviceName, @port, @category,
            @protocol, @techStack, @status, @localUrl, @notes, @source
          )`
        )
        .run({
          projectName: input.projectName,
          folderName: input.folderName ?? null,
          serviceName: input.serviceName,
          port: input.port,
          category: input.category,
          protocol: input.protocol,
          techStack: input.techStack ?? null,
          status: input.status,
          localUrl,
          notes: input.notes ?? null,
          source: input.source,
        });

      const createdId = Number(result.lastInsertRowid);
      const detail =
        auditDetail ?? `Registered ${input.category} port (${input.serviceName})`;

      this.db
        .prepare(
          `INSERT INTO port_audit_logs (action, port, project_name, details)
           VALUES (@action, @port, @projectName, @details)`
        )
        .run({
          action: auditAction,
          port: input.port,
          projectName: input.projectName,
          details: detail,
        });

      const created = this.findById(createdId);
      if (!created) {
        throw new Error("Failed to read newly inserted port allocation.");
      }
      return created;
    });

    return insertTx();
  }

  /**
   * Updates an existing port allocation and appends an audit log entry atomically.
   *
   * @param id - Primary key of the allocation to update.
   * @param patch - Validated partial fields to modify.
   * @returns Updated PortAllocation record or null if the ID does not exist.
   */
  public update(id: number, patch: UpdatePortInput): PortAllocation | null {
    const existing = this.findById(id);
    if (!existing) {
      return null;
    }

    const nextPort = patch.port ?? existing.port;
    const nextProtocol = patch.protocol ?? existing.protocol;
    const nextProjectName = patch.projectName ?? existing.projectName;
    const nextLocalUrl =
      patch.localUrl !== undefined
        ? patch.localUrl
        : patch.port !== undefined
          ? `${nextProtocol === "https" ? "https" : "http"}://localhost:${nextPort}`
          : existing.localUrl;

    const updateTx = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE port_allocations
           SET project_name = @projectName,
               folder_name = @folderName,
               service_name = @serviceName,
               port = @port,
               category = @category,
               protocol = @protocol,
               tech_stack = @techStack,
               status = @status,
               local_url = @localUrl,
               notes = @notes,
               source = @source,
               updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = @id`
        )
        .run({
          id,
          projectName: nextProjectName,
          folderName: patch.folderName !== undefined ? patch.folderName : existing.folderName,
          serviceName: patch.serviceName ?? existing.serviceName,
          port: nextPort,
          category: patch.category ?? existing.category,
          protocol: nextProtocol,
          techStack: patch.techStack !== undefined ? patch.techStack : existing.techStack,
          status: patch.status ?? existing.status,
          localUrl: nextLocalUrl,
          notes: patch.notes !== undefined ? patch.notes : existing.notes,
          source: patch.source ?? existing.source,
        });

      const changedKeys = Object.keys(patch).join(", ");
      this.db
        .prepare(
          `INSERT INTO port_audit_logs (action, port, project_name, details)
           VALUES ('update', @port, @projectName, @details)`
        )
        .run({
          port: nextPort,
          projectName: nextProjectName,
          details: `Updated fields: ${changedKeys}`,
        });

      return this.findById(id);
    });

    return updateTx();
  }

  /**
   * Deletes a port allocation by ID and writes a release entry to the audit log.
   *
   * @param id - Primary key of the allocation to delete.
   * @returns Deleted PortAllocation snapshot, or null if not found.
   */
  public delete(id: number): PortAllocation | null {
    const existing = this.findById(id);
    if (!existing) {
      return null;
    }

    const deleteTx = this.db.transaction(() => {
      this.db.prepare("DELETE FROM port_allocations WHERE id = ?").run(id);
      this.db
        .prepare(
          `INSERT INTO port_audit_logs (action, port, project_name, details)
           VALUES ('delete', @port, @projectName, @details)`
        )
        .run({
          port: existing.port,
          projectName: existing.projectName,
          details: `Released ${existing.category} port (${existing.serviceName})`,
        });
      return existing;
    });

    return deleteTx();
  }

  /**
   * Fetches the most recent audit log entries ordered newest first.
   *
   * @param limit - Maximum number of log entries to return (1-200).
   * @returns Array of PortAuditLog records.
   */
  public findRecentAuditLogs(limit: number): PortAuditLog[] {
    const rows = this.db
      .prepare("SELECT * FROM port_audit_logs ORDER BY id DESC LIMIT ?")
      .all(limit) as RawAuditRow[];
    return rows.map(mapAuditRow);
  }

  /**
   * Lists all configured scan workspaces ordered with default first, then ID.
   */
  public listWorkspaces(): ScanWorkspaceRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM scan_workspaces ORDER BY is_default DESC, id ASC")
      .all() as RawWorkspaceRow[];
    return rows.map(mapWorkspaceRow);
  }

  /**
   * Finds a scan workspace by primary key.
   */
  public findWorkspaceById(id: number): ScanWorkspaceRecord | null {
    const row = this.db
      .prepare("SELECT * FROM scan_workspaces WHERE id = ?")
      .get(id) as RawWorkspaceRow | undefined;
    return row ? mapWorkspaceRow(row) : null;
  }

  /**
   * Finds a scan workspace by its normalized filesystem path.
   */
  public findWorkspaceByPath(normalizedPath: string): ScanWorkspaceRecord | null {
    const row = this.db
      .prepare("SELECT * FROM scan_workspaces WHERE path = ?")
      .get(normalizedPath) as RawWorkspaceRow | undefined;
    return row ? mapWorkspaceRow(row) : null;
  }

  /**
   * Inserts a new scan workspace record.
   */
  public createWorkspace(input: {
    label: string;
    path: string;
    enabled: boolean;
    isDefault?: boolean;
  }): ScanWorkspaceRecord {
    const result = this.db
      .prepare(
        `INSERT INTO scan_workspaces (label, path, enabled, is_default)
         VALUES (@label, @path, @enabled, @isDefault)`
      )
      .run({
        label: input.label,
        path: input.path,
        enabled: input.enabled ? 1 : 0,
        isDefault: input.isDefault ? 1 : 0,
      });

    const created = this.findWorkspaceById(Number(result.lastInsertRowid));
    if (!created) {
      throw new Error("Failed to read newly inserted scan workspace.");
    }
    return created;
  }

  /**
   * Updates an existing scan workspace record.
   */
  public updateWorkspace(
    id: number,
    patch: { label?: string; path?: string; enabled?: boolean }
  ): ScanWorkspaceRecord | null {
    const existing = this.findWorkspaceById(id);
    if (!existing) {
      return null;
    }

    this.db
      .prepare(
        `UPDATE scan_workspaces
         SET label = @label,
             path = @path,
             enabled = @enabled,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = @id`
      )
      .run({
        id,
        label: patch.label ?? existing.label,
        path: patch.path ?? existing.path,
        enabled: (patch.enabled ?? existing.enabled) ? 1 : 0,
      });

    return this.findWorkspaceById(id);
  }

  /**
   * Deletes a scan workspace record (cascading its folder rules).
   */
  public deleteWorkspace(id: number): ScanWorkspaceRecord | null {
    const existing = this.findWorkspaceById(id);
    if (!existing) {
      return null;
    }

    this.db.prepare("DELETE FROM scan_workspaces WHERE id = ?").run(id);
    return existing;
  }

  /**
   * Lists persisted subfolder include/exclude rules for a workspace.
   */
  public findFolderRulesByWorkspace(workspaceId: number): ScanFolderRule[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM scan_folder_rules WHERE workspace_id = ? ORDER BY folder_name ASC"
      )
      .all(workspaceId) as RawFolderRuleRow[];
    return rows.map(mapFolderRuleRow);
  }

  /**
   * Upserts a batch of subfolder include/exclude rules inside a transaction.
   */
  public upsertFolderRules(workspaceId: number, rules: WorkspaceFolderRuleInput[]): void {
    const stmt = this.db.prepare(
      `INSERT INTO scan_folder_rules (workspace_id, folder_name, included)
       VALUES (@workspaceId, @folderName, @included)
       ON CONFLICT (workspace_id, folder_name) DO UPDATE SET
         included = excluded.included,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
    );

    const tx = this.db.transaction(() => {
      for (const rule of rules) {
        stmt.run({
          workspaceId,
          folderName: rule.folderName,
          included: rule.included ? 1 : 0,
        });
      }
    });

    tx();
  }
}
