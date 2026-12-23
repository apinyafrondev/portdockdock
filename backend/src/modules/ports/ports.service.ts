import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { ConflictError, NotFoundError, ValidationError } from "../../lib/errors.js";
import type {
  PortAllocation,
  PortAuditLog,
  PortsRepository,
  ScanWorkspaceRecord,
} from "./ports.repo.js";
import {
  CATEGORY_PORT_RANGES,
  PORT_CATEGORIES,
  type CreatePortInput,
  type CreateWorkspaceInput,
  type ListPortsQuery,
  type PortCategory,
  type UpdatePortInput,
  type UpdateWorkspaceInput,
  type WorkspaceFolderRuleInput,
} from "./ports.schema.js";

export interface PortAllocationWithLive extends PortAllocation {
  isLive: boolean;
}

export interface PortCheckResult {
  port: number;
  available: boolean;
  registered: boolean;
  isLive: boolean;
  allocation: PortAllocation | null;
}

export interface PortSuggestionResult {
  category: PortCategory;
  range: { start: number; end: number; label: string };
  suggestedPort: number;
}

export interface RuntimeInfo {
  platform: NodeJS.Platform;
  workspaceRoot: string;
  projectRoot: string;
}

export interface ScanWorkspaceWithStats extends ScanWorkspaceRecord {
  exists: boolean;
  totalFolders: number;
  includedFolders: number;
  excludedFolders: number;
}

export interface WorkspaceFolderItem {
  folderName: string;
  included: boolean;
  hasExplicitRule: boolean;
  isDefaultIgnored: boolean;
}

export interface ScannedWorkspaceSummary {
  id: number | null;
  label: string;
  path: string;
  exists: boolean;
  scannedFolders: number;
}

export interface ScannedProjectCandidate {
  workspaceId?: number | null;
  workspaceLabel?: string;
  folderName: string;
  projectName: string;
  detectedPort: number | null;
  category: PortCategory;
  techStack: string;
  detectionSource: string;
  alreadyRegistered: boolean;
  conflictWith: string | null;
  imported: boolean;
}

export interface WorkspaceScanResult {
  workspaceRoot: string;
  dryRun: boolean;
  scannedFolders: number;
  detectedWithPorts: number;
  importedCount: number;
  workspaces: ScannedWorkspaceSummary[];
  candidates: ScannedProjectCandidate[];
}

export interface PortsSummary {
  totalRegistered: number;
  liveRunning: number;
  idleOrReserved: number;
  byCategory: Array<{
    category: PortCategory;
    label: string;
    start: number;
    end: number;
    count: number;
    liveCount: number;
  }>;
  nextSuggested: {
    frontend: number;
    backend: number;
    tool: number;
  };
  runtime: RuntimeInfo;
}

const IGNORED_FOLDERS = new Set([
  "node_modules",
  ".git",
  ".agents",
  ".agent",
  "Requirements",
  "kussoriz_design_library",
  "$RECYCLE.BIN",
  "System Volume Information",
]);

/**
 * Expands a leading "~" path segment to the current user's home directory
 * and normalizes the result using the host OS separator rules.
 */
function normalizeWorkspacePath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed === "~") {
    return path.resolve(os.homedir());
  }
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.resolve(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

/**
 * Verifies that a resolved child path stays strictly inside its parent root
 * directory across Windows drive roots, Linux, and macOS.
 */
function isPathInsideRoot(rootDir: string, candidatePath: string): boolean {
  const relativePath = path.relative(rootDir, candidatePath);
  return (
    relativePath.length > 0 &&
    !relativePath.startsWith("..") &&
    !path.isAbsolute(relativePath)
  );
}

/**
 * Checks whether a path exists and is a readable directory on the current host.
 */
function isExistingDirectory(dirPath: string): boolean {
  try {
    return fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Lists immediate non-hidden child directory names sorted alphabetically.
 */
function listChildDirectories(rootDir: string): string[] {
  if (!isExistingDirectory(rootDir)) {
    return [];
  }
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .filter((name) => isPathInsideRoot(rootDir, path.resolve(rootDir, name)))
    .sort((a, b) => a.localeCompare(b));
}

function probeHostPort(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (isOpen: boolean): void => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(isOpen);
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));

    // Only probe loopback to prevent SSRF or outbound network traffic
    socket.connect(port, host);
  });
}

/**
 * Performs a fast, non-blocking dual-stack TCP connection probe against both
 * 127.0.0.1 (IPv4) and ::1 (IPv6) loopback addresses to determine whether a
 * local process is actively listening on that port across Windows, Linux, and macOS.
 *
 * @param port - Local TCP port number to probe (1024-65535).
 * @param timeoutMs - Connection timeout in milliseconds (defaults to 250ms).
 * @returns Promise resolving to true if a service accepts connections, false otherwise.
 */
export async function probeLocalPort(port: number, timeoutMs = 250): Promise<boolean> {
  const [ipv4Open, ipv6Open] = await Promise.all([
    probeHostPort("127.0.0.1", port, timeoutMs),
    probeHostPort("::1", port, timeoutMs),
  ]);
  return ipv4Open || ipv6Open;
}

/**
 * Safely reads a UTF-8 text file if it exists and is under a safe byte cap,
 * returning null when missing or unreadable.
 *
 * @param filePath - Absolute file path inside the workspace.
 * @returns File content string or null if not found.
 */
function readTextIfExists(filePath: string): string | null {
  try {
    const stat = fs.statSync(filePath);
    // Guard against accidentally reading huge files during workspace scanning
    if (!stat.isFile() || stat.size > 256 * 1024) {
      return null;
    }
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return null;
  }
}

/**
 * Inspects a single project folder to infer its tech stack, category, and any
 * explicitly configured local port from package.json, vite.config.*, or .env*.
 *
 * @param workspaceRoot - Absolute path of the Kussoriz workspace.
 * @param folderName - Direct child directory name to inspect.
 * @returns Detected metadata for the folder.
 */
function inspectProjectFolder(
  workspaceRoot: string,
  folderName: string
): {
  projectName: string;
  detectedPort: number | null;
  category: PortCategory;
  techStack: string;
  detectionSource: string;
} {
  const folderPath = path.resolve(workspaceRoot, folderName);
  let projectName = folderName;
  let detectedPort: number | null = null;
  let detectionSource = "none";
  const stackHints = new Set<string>();
  let category: PortCategory = "other";

  // 1. Inspect package.json for project name, dependencies, and port flags in scripts
  const pkgRaw = readTextIfExists(path.join(folderPath, "package.json"));
  if (pkgRaw) {
    try {
      const pkg = JSON.parse(pkgRaw) as {
        name?: string;
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };

      if (typeof pkg.name === "string" && pkg.name.trim().length > 0) {
        projectName = pkg.name.trim();
      }

      const allDeps = {
        ...(pkg.dependencies ?? {}),
        ...(pkg.devDependencies ?? {}),
      };

      if (allDeps.next) {
        stackHints.add("Next.js");
        category = "frontend";
      }
      if (allDeps.vite) {
        stackHints.add("Vite");
        category = "frontend";
      }
      if (allDeps.react) {
        stackHints.add("React");
        if (category === "other") category = "frontend";
      }
      if (allDeps.expo) {
        stackHints.add("Expo");
        category = "frontend";
      }
      if (allDeps.remotion) {
        stackHints.add("Remotion");
        category = "tool";
      }
      if (allDeps.hono) {
        stackHints.add("Hono");
        category = "backend";
      }
      if (allDeps.express) {
        stackHints.add("Express");
        category = "backend";
      }
      if (allDeps.fastify) {
        stackHints.add("Fastify");
        category = "backend";
      }
      if (allDeps["better-sqlite3"]) {
        stackHints.add("SQLite");
      }

      const scriptsText = Object.values(pkg.scripts ?? {}).join(" ");
      if (scriptsText.includes("app/server/main.ts") || scriptsText.includes("server")) {
        if (category === "other") category = "backend";
        if (stackHints.size === 0) stackHints.add("Node.js");
      }

      const scriptPortMatch = scriptsText.match(/(?:--port|-p)\s+(\d{4,5})/);
      if (scriptPortMatch?.[1]) {
        const parsed = Number.parseInt(scriptPortMatch[1], 10);
        if (parsed >= 1024 && parsed <= 65535) {
          detectedPort = parsed;
          detectionSource = "package.json";
        }
      }
    } catch {
      // Ignore malformed package.json files so scanning other projects continues cleanly
    }
  }

  // 2. Inspect vite.config.{ts,js,mjs} for server.port declarations
  if (detectedPort === null) {
    for (const filename of ["vite.config.ts", "vite.config.js", "vite.config.mjs"]) {
      const content = readTextIfExists(path.join(folderPath, filename));
      if (!content) continue;
      const match = content.match(/port\s*:\s*(\d{4,5})/);
      if (match?.[1]) {
        const parsed = Number.parseInt(match[1], 10);
        if (parsed >= 1024 && parsed <= 65535) {
          detectedPort = parsed;
          detectionSource = filename;
          break;
        }
      }
    }
  }

  // 3. Inspect .env / .env.local / .env.example for PORT= or VITE_PORT=
  if (detectedPort === null) {
    for (const filename of [".env", ".env.local", ".env.example"]) {
      const content = readTextIfExists(path.join(folderPath, filename));
      if (!content) continue;
      const match = content.match(/^(?:PORT|VITE_PORT|APP_PORT)\s*=\s*(\d{4,5})/m);
      if (match?.[1]) {
        const parsed = Number.parseInt(match[1], 10);
        if (parsed >= 1024 && parsed <= 65535) {
          detectedPort = parsed;
          detectionSource = filename;
          break;
        }
      }
    }
  }

  // Refine category based on folder naming conventions when still generic
  if (category === "other") {
    if (folderName.includes("admin") || folderName.includes("manager")) {
      category = "tool";
    } else if (folderName.includes("api") || folderName.includes("server")) {
      category = "backend";
    } else if (folderName.includes("website") || folderName.includes("web")) {
      category = "frontend";
    }
  }

  const techStack =
    stackHints.size > 0 ? Array.from(stackHints).join(" + ") : "Node.js / Web";

  return {
    projectName,
    detectedPort,
    category,
    techStack,
    detectionSource,
  };
}

/**
 * Framework-agnostic business service for managing Kussoriz port allocations,
 * live TCP status checks, smart port suggestions, and workspace scanning.
 */
export class PortsService {
  private readonly repo: PortsRepository;
  private readonly workspaceRoot: string;
  private readonly projectRoot: string;
  private readonly portProber: (port: number) => Promise<boolean>;

  /**
   * Creates a PortsService with injected repository, workspace root, and optional
   * custom port prober and project root.
   *
   * @param repo - PortsRepository backed by better-sqlite3.
   * @param workspaceRoot - Absolute path to the default workspace directory.
   * @param portProber - Function that probes whether a local TCP port is listening.
   * @param projectRoot - Absolute path to harborports_manager root directory.
   */
  constructor(
    repo: PortsRepository,
    workspaceRoot: string,
    portProber: (port: number) => Promise<boolean> = probeLocalPort,
    projectRoot?: string
  ) {
    this.repo = repo;
    this.workspaceRoot = path.resolve(workspaceRoot);
    this.projectRoot = path.resolve(
      projectRoot ?? path.join(this.workspaceRoot, "harborports_manager")
    );
    this.portProber = portProber;
  }

  /**
   * Lists port allocations and optionally enriches each entry with live TCP status.
   *
   * @param query - Validated filter and live-probe options.
   * @returns Array of port allocations with live status boolean.
   */
  public async listPorts(query: ListPortsQuery): Promise<PortAllocationWithLive[]> {
    const items = this.repo.findAll({
      search: query.search,
      category: query.category,
      status: query.status,
    });

    if (!query.live) {
      return items.map((item) => ({ ...item, isLive: false }));
    }

    // Probe all ports concurrently so checking 20+ entries finishes in ~250ms
    const liveFlags = await Promise.all(items.map((item) => this.portProber(item.port)));
    return items.map((item, idx) => ({
      ...item,
      isLive: liveFlags[idx] ?? false,
    }));
  }

  /**
   * Computes KPI summary metrics, per-category counts, live counts, and next
   * available port suggestions for the Dashboard Overview.
   *
   * @returns Aggregated PortsSummary object.
   */
  public async getSummary(): Promise<PortsSummary> {
    const all = await this.listPorts({ live: true });
    const liveRunning = all.filter((item) => item.isLive).length;

    const byCategory = PORT_CATEGORIES.map((category) => {
      const range = CATEGORY_PORT_RANGES[category];
      const matches = all.filter((item) => item.category === category);
      return {
        category,
        label: range.label,
        start: range.start,
        end: range.end,
        count: matches.length,
        liveCount: matches.filter((item) => item.isLive).length,
      };
    });

    const [fe, be, tool] = await Promise.all([
      this.suggestNextPort("frontend"),
      this.suggestNextPort("backend"),
      this.suggestNextPort("tool"),
    ]);

    return {
      totalRegistered: all.length,
      liveRunning,
      idleOrReserved: all.length - liveRunning,
      byCategory,
      nextSuggested: {
        frontend: fe.suggestedPort,
        backend: be.suggestedPort,
        tool: tool.suggestedPort,
      },
      runtime: {
        platform: process.platform,
        workspaceRoot: this.workspaceRoot,
        projectRoot: this.projectRoot,
      },
    };
  }

  /**
   * Checks a specific port against both the SQLite registry and live OS sockets.
   *
   * @param port - TCP port number to verify (1024-65535).
   * @returns Detailed availability status including any conflicting allocation.
   */
  public async checkPort(port: number): Promise<PortCheckResult> {
    const allocation = this.repo.findByPort(port);
    const isLive = await this.portProber(port);

    return {
      port,
      available: allocation === null && !isLive,
      registered: allocation !== null,
      isLive,
      allocation,
    };
  }

  /**
   * Finds the first port inside a category's designated range that is neither
   * registered in SQLite nor currently listening on 127.0.0.1.
   *
   * @param category - Target project category (frontend, backend, tool, etc.).
   * @returns Suggested free port along with the category range metadata.
   * @throws {ConflictError} When every port in the category range is exhausted.
   */
  public async suggestNextPort(category: PortCategory): Promise<PortSuggestionResult> {
    const range = CATEGORY_PORT_RANGES[category];
    const usedPorts = this.repo.findAllUsedPorts();

    for (let candidate = range.start; candidate <= range.end; candidate += 1) {
      if (usedPorts.has(candidate)) {
        continue;
      }

      // Verify the OS does not already have an unregistered process on this port
      const isLive = await this.portProber(candidate);
      if (!isLive) {
        return {
          category,
          range,
          suggestedPort: candidate,
        };
      }
    }

    throw new ConflictError(
      `No available ports found in ${range.label} range (${range.start}-${range.end}).`
    );
  }

  /**
   * Registers a new port allocation after verifying that the port is not already
   * reserved in SQLite.
   *
   * @param input - Validated port allocation payload.
   * @returns Newly created PortAllocation.
   * @throws {ConflictError} When another project already owns the requested port.
   */
  public createPort(input: CreatePortInput): PortAllocation {
    const conflict = this.repo.findByPort(input.port);
    if (conflict) {
      throw new ConflictError(
        `Port ${input.port} is already reserved by ${conflict.projectName} (${conflict.serviceName}).`,
        {
          conflictId: conflict.id,
          projectName: conflict.projectName,
          serviceName: conflict.serviceName,
        }
      );
    }

    return this.repo.create(input, "create");
  }

  /**
   * Updates an existing port allocation, checking for port uniqueness when the
   * port number itself is changed.
   *
   * @param id - Primary key of the allocation to update.
   * @param patch - Validated partial update fields.
   * @returns Updated PortAllocation.
   * @throws {NotFoundError} When no allocation exists with the given ID.
   * @throws {ConflictError} When the new port number belongs to a different entry.
   */
  public updatePort(id: number, patch: UpdatePortInput): PortAllocation {
    const existing = this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError(`Port allocation with id ${id} was not found.`);
    }

    if (patch.port !== undefined && patch.port !== existing.port) {
      const conflict = this.repo.findByPort(patch.port);
      if (conflict && conflict.id !== id) {
        throw new ConflictError(
          `Port ${patch.port} is already reserved by ${conflict.projectName} (${conflict.serviceName}).`,
          {
            conflictId: conflict.id,
            projectName: conflict.projectName,
            serviceName: conflict.serviceName,
          }
        );
      }
    }

    const updated = this.repo.update(id, patch);
    if (!updated) {
      throw new NotFoundError(`Port allocation with id ${id} was not found.`);
    }
    return updated;
  }

  /**
   * Releases (deletes) a port allocation by ID.
   *
   * @param id - Primary key of the allocation to delete.
   * @returns Deleted PortAllocation snapshot.
   * @throws {NotFoundError} When no allocation exists with the given ID.
   */
  public deletePort(id: number): PortAllocation {
    const deleted = this.repo.delete(id);
    if (!deleted) {
      throw new NotFoundError(`Port allocation with id ${id} was not found.`);
    }
    return deleted;
  }

  /**
   * Lists configured scan workspaces enriched with host availability and
   * subfolder selection counts.
   */
  public listWorkspaces(): ScanWorkspaceWithStats[] {
    const workspaces = this.repo.listWorkspaces();
    return workspaces.map((ws) => {
      const exists = isExistingDirectory(ws.path);
      if (!exists) {
        return {
          ...ws,
          exists: false,
          totalFolders: 0,
          includedFolders: 0,
          excludedFolders: 0,
        };
      }

      const folders = listChildDirectories(ws.path);
      const rules = new Map(
        this.repo
          .findFolderRulesByWorkspace(ws.id)
          .map((rule) => [rule.folderName, rule.included])
      );

      let includedFolders = 0;
      for (const folderName of folders) {
        const included = rules.has(folderName)
          ? Boolean(rules.get(folderName))
          : !IGNORED_FOLDERS.has(folderName);
        if (included) includedFolders += 1;
      }

      return {
        ...ws,
        exists: true,
        totalFolders: folders.length,
        includedFolders,
        excludedFolders: folders.length - includedFolders,
      };
    });
  }

  /**
   * Registers a new workspace directory for scanning after validating that it
   * exists on the current host and is not already registered.
   */
  public createWorkspace(input: CreateWorkspaceInput): ScanWorkspaceWithStats {
    const normalizedPath = normalizeWorkspacePath(input.path);
    if (!isExistingDirectory(normalizedPath)) {
      throw new ValidationError(
        `Workspace path does not exist or is not a directory: ${normalizedPath}`
      );
    }

    const existing = this.repo.findWorkspaceByPath(normalizedPath);
    if (existing) {
      throw new ConflictError(
        `Workspace path is already registered as "${existing.label}".`
      );
    }

    const label = input.label?.trim() || path.basename(normalizedPath) || normalizedPath;
    const created = this.repo.createWorkspace({
      label,
      path: normalizedPath,
      enabled: input.enabled,
    });

    const stats = this.listWorkspaces().find((ws) => ws.id === created.id);
    if (stats) return stats;

    return {
      ...created,
      exists: true,
      totalFolders: 0,
      includedFolders: 0,
      excludedFolders: 0,
    };
  }

  /**
   * Updates label, path, or enabled toggle for an existing scan workspace.
   */
  public updateWorkspace(id: number, patch: UpdateWorkspaceInput): ScanWorkspaceWithStats {
    const existing = this.repo.findWorkspaceById(id);
    if (!existing) {
      throw new NotFoundError(`Scan workspace with id ${id} was not found.`);
    }

    let nextPath: string | undefined;
    if (patch.path !== undefined) {
      nextPath = normalizeWorkspacePath(patch.path);
      if (!isExistingDirectory(nextPath)) {
        throw new ValidationError(
          `Workspace path does not exist or is not a directory: ${nextPath}`
        );
      }
      const conflict = this.repo.findWorkspaceByPath(nextPath);
      if (conflict && conflict.id !== id) {
        throw new ConflictError(
          `Workspace path is already registered as "${conflict.label}".`
        );
      }
    }

    this.repo.updateWorkspace(id, {
      label: patch.label,
      path: nextPath,
      enabled: patch.enabled,
    });

    const updated = this.listWorkspaces().find((ws) => ws.id === id);
    if (!updated) {
      throw new NotFoundError(`Scan workspace with id ${id} was not found.`);
    }
    return updated;
  }

  /**
   * Deletes a configured scan workspace and its subfolder rules.
   */
  public deleteWorkspace(id: number): ScanWorkspaceRecord {
    const deleted = this.repo.deleteWorkspace(id);
    if (!deleted) {
      throw new NotFoundError(`Scan workspace with id ${id} was not found.`);
    }
    return deleted;
  }

  /**
   * Lists immediate subdirectories in a workspace with their current include/exclude state.
   */
  public listWorkspaceFolders(workspaceId: number): {
    workspace: ScanWorkspaceRecord;
    exists: boolean;
    folders: WorkspaceFolderItem[];
  } {
    const workspace = this.repo.findWorkspaceById(workspaceId);
    if (!workspace) {
      throw new NotFoundError(`Scan workspace with id ${workspaceId} was not found.`);
    }

    const exists = isExistingDirectory(workspace.path);
    if (!exists) {
      return { workspace, exists: false, folders: [] };
    }

    const rules = new Map(
      this.repo
        .findFolderRulesByWorkspace(workspaceId)
        .map((rule) => [rule.folderName, rule.included])
    );
    const dirs = listChildDirectories(workspace.path);
    const folders: WorkspaceFolderItem[] = dirs.map((folderName) => {
      const isDefaultIgnored = IGNORED_FOLDERS.has(folderName);
      const hasExplicitRule = rules.has(folderName);
      const included = hasExplicitRule
        ? Boolean(rules.get(folderName))
        : !isDefaultIgnored;

      return {
        folderName,
        included,
        hasExplicitRule,
        isDefaultIgnored,
      };
    });

    return { workspace, exists: true, folders };
  }

  /**
   * Persists subfolder include/exclude toggles for a scan workspace.
   */
  public updateWorkspaceFolders(
    workspaceId: number,
    rules: WorkspaceFolderRuleInput[]
  ): {
    workspace: ScanWorkspaceRecord;
    exists: boolean;
    folders: WorkspaceFolderItem[];
  } {
    const workspace = this.repo.findWorkspaceById(workspaceId);
    if (!workspace) {
      throw new NotFoundError(`Scan workspace with id ${workspaceId} was not found.`);
    }

    this.repo.upsertFolderRules(workspaceId, rules);
    return this.listWorkspaceFolders(workspaceId);
  }

  /**
   * Scans enabled configured workspaces (or specific workspace IDs), honoring
   * per-subfolder include/exclude rules, and optionally imports missing ports.
   *
   * Falls back to scanning the default workspaceRoot when scan_workspaces is empty.
   *
   * @param options - dryRun flag (default true) and optional workspaceIds filter.
   * @returns Aggregated scan summary across all targeted workspaces.
   */
  public scanWorkspace(options: { dryRun?: boolean; workspaceIds?: number[] } = {}): WorkspaceScanResult {
    const dryRun = options.dryRun ?? true;
    const allWorkspaces = this.repo.listWorkspaces();

    const targets: Array<{
      id: number | null;
      label: string;
      path: string;
      rules: Map<string, boolean>;
    }> = [];

    if (options.workspaceIds && options.workspaceIds.length > 0) {
      const idSet = new Set(options.workspaceIds);
      for (const ws of allWorkspaces) {
        if (!idSet.has(ws.id)) continue;
        const rules = new Map(
          this.repo
            .findFolderRulesByWorkspace(ws.id)
            .map((rule) => [rule.folderName, rule.included])
        );
        targets.push({ id: ws.id, label: ws.label, path: ws.path, rules });
      }
    } else if (allWorkspaces.length > 0) {
      for (const ws of allWorkspaces) {
        if (!ws.enabled) continue;
        const rules = new Map(
          this.repo
            .findFolderRulesByWorkspace(ws.id)
            .map((rule) => [rule.folderName, rule.included])
        );
        targets.push({ id: ws.id, label: ws.label, path: ws.path, rules });
      }
    } else {
      targets.push({
        id: null,
        label: path.basename(this.workspaceRoot) || this.workspaceRoot,
        path: this.workspaceRoot,
        rules: new Map(),
      });
    }

    const candidates: ScannedProjectCandidate[] = [];
    const workspaceSummaries: ScannedWorkspaceSummary[] = [];
    let totalScannedFolders = 0;
    let importedCount = 0;

    for (const target of targets) {
      const exists = isExistingDirectory(target.path);
      if (!exists) {
        workspaceSummaries.push({
          id: target.id,
          label: target.label,
          path: target.path,
          exists: false,
          scannedFolders: 0,
        });
        continue;
      }

      const directories = listChildDirectories(target.path).filter((folderName) => {
        if (target.rules.has(folderName)) {
          return Boolean(target.rules.get(folderName));
        }
        return !IGNORED_FOLDERS.has(folderName);
      });

      totalScannedFolders += directories.length;
      workspaceSummaries.push({
        id: target.id,
        label: target.label,
        path: target.path,
        exists: true,
        scannedFolders: directories.length,
      });

      for (const folderName of directories) {
        const info = inspectProjectFolder(target.path, folderName);
        let alreadyRegistered = false;
        let conflictWith: string | null = null;
        let imported = false;

        if (info.detectedPort !== null) {
          const existing = this.repo.findByPort(info.detectedPort);
          if (existing) {
            alreadyRegistered = true;
            if (existing.folderName !== folderName && existing.projectName !== info.projectName) {
              conflictWith = `${existing.projectName} (${existing.serviceName})`;
            }
          } else if (!dryRun) {
            this.repo.create(
              {
                projectName: info.projectName,
                folderName,
                serviceName: "main",
                port: info.detectedPort,
                category: info.category,
                protocol: "http",
                techStack: info.techStack,
                status: "active",
                localUrl: `http://localhost:${info.detectedPort}`,
                notes: `Auto-detected from ${info.detectionSource} (${target.label})`,
                source: "scanner",
              },
              "scan_import",
              `Imported from workspace scan: ${target.label} (${info.detectionSource})`
            );
            alreadyRegistered = true;
            imported = true;
            importedCount += 1;
          }
        }

        candidates.push({
          workspaceId: target.id,
          workspaceLabel: target.label,
          folderName,
          projectName: info.projectName,
          detectedPort: info.detectedPort,
          category: info.category,
          techStack: info.techStack,
          detectionSource: info.detectionSource,
          alreadyRegistered,
          conflictWith,
          imported,
        });
      }
    }

    return {
      workspaceRoot: this.workspaceRoot,
      dryRun,
      scannedFolders: totalScannedFolders,
      detectedWithPorts: candidates.filter((c) => c.detectedPort !== null).length,
      importedCount,
      workspaces: workspaceSummaries,
      candidates,
    };
  }

  /**
   * Returns recent port registry audit log entries.
   *
   * @param limit - Maximum number of rows to fetch.
   * @returns Array of PortAuditLog records ordered newest first.
   */
  public getAuditLogs(limit: number): PortAuditLog[] {
    return this.repo.findRecentAuditLogs(limit);
  }
}
