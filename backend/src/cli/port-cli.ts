import { env, projectRoot } from "../config/env.js";
import { createDatabase } from "../lib/db.js";
import { PortsRepository } from "../modules/ports/ports.repo.js";
import {
  PORT_CATEGORIES,
  createPortSchema,
  createWorkspaceSchema,
  type PortCategory,
} from "../modules/ports/ports.schema.js";
import { PortsService } from "../modules/ports/ports.service.js";

/**
 * Parses CLI flag pairs (e.g., --project foo --port 3005) into a key-value map.
 *
 * @param args - Raw CLI argument slice after the subcommand.
 * @returns Dictionary of flag names to string values.
 */
function parseFlags(args: string[]): Record<string, string> {
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (!token || !token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = args[i + 1];
    if (next && !next.startsWith("--")) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = "true";
    }
  }
  return flags;
}

/**
 * Prints usage documentation for the HarborPorts CLI tool.
 */
function printUsage(): void {
  console.log(
    [
      "HarborPorts Manager CLI (Kussoriz Port Registry)",
      "",
      "Commands:",
      "  list                                 List all registered ports with live status",
      "  check <port>                         Check if a port is free in SQLite and on OS",
      "  suggest [category]                   Suggest next available port (frontend|backend|tool|database|fullstack|other)",
      "  register --project <name> --port <n> [--category <cat>] [--service <svc>] [--stack <text>]",
      "  scan [--import] [--workspace-id <id>]  Scan configured workspaces (preview by default, --import to save)",
      "  workspace list                       List configured scan workspaces",
      "  workspace add --path <dir> [--label <name>]",
      "  workspace toggle --id <id> --enabled <true|false>",
      "  workspace remove --id <id>",
    ].join("\n")
  );
}

/**
 * Executes the requested HarborPorts CLI subcommand directly against SQLite
 * so developers and AI agents can check and reserve ports even when the HTTP
 * server is not running.
 */
async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);

  if (!command || command === "--help" || command === "-h") {
    printUsage();
    return;
  }

  const db = createDatabase(env.DB_PATH, true, env.WORKSPACE_ROOT);
  try {
    const repo = new PortsRepository(db);
    const service = new PortsService(repo, env.WORKSPACE_ROOT, undefined, projectRoot);

    if (command === "list") {
      const items = await service.listPorts({ live: true });
      if (items.length === 0) {
        console.log("No ports registered.");
        return;
      }
      for (const item of items) {
        const liveLabel = item.isLive ? "RUNNING" : "IDLE";
        console.log(
          `${String(item.port).padEnd(6)} | ${liveLabel.padEnd(7)} | ${item.category.padEnd(9)} | ${item.projectName} (${item.serviceName})`
        );
      }
      return;
    }

    if (command === "check") {
      const portNum = Number.parseInt(rest[0] ?? "", 10);
      if (Number.isNaN(portNum) || portNum < 1024 || portNum > 65535) {
        console.error("Error: Provide a valid port number between 1024 and 65535.");
        process.exitCode = 1;
        return;
      }
      const result = await service.checkPort(portNum);
      console.log(JSON.stringify(result, null, 2));
      if (!result.available) {
        process.exitCode = 2;
      }
      return;
    }

    if (command === "suggest") {
      const requested = (rest[0] ?? "frontend") as PortCategory;
      if (!PORT_CATEGORIES.includes(requested)) {
        console.error(
          `Error: Invalid category "${requested}". Valid values: ${PORT_CATEGORIES.join(", ")}`
        );
        process.exitCode = 1;
        return;
      }
      const suggestion = await service.suggestNextPort(requested);
      console.log(JSON.stringify(suggestion, null, 2));
      return;
    }

    if (command === "register") {
      const flags = parseFlags(rest);
      const parsed = createPortSchema.safeParse({
        projectName: flags.project,
        folderName: flags.folder ?? flags.project,
        serviceName: flags.service ?? "main",
        port: flags.port,
        category: flags.category ?? "frontend",
        protocol: flags.protocol ?? "http",
        techStack: flags.stack ?? null,
        status: flags.status ?? "active",
        notes: flags.notes ?? null,
        source: "cli",
      });

      if (!parsed.success) {
        console.error("Validation error:", parsed.error.flatten().fieldErrors);
        process.exitCode = 1;
        return;
      }

      const created = service.createPort(parsed.data);
      console.log(JSON.stringify(created, null, 2));
      return;
    }

    if (command === "scan") {
      const shouldImport = rest.includes("--import");
      const flags = parseFlags(rest);
      let workspaceIds: number[] | undefined;
      if (flags["workspace-id"]) {
        const wsId = Number.parseInt(flags["workspace-id"], 10);
        if (Number.isNaN(wsId) || wsId <= 0) {
          console.error("Error: Provide a valid positive --workspace-id.");
          process.exitCode = 1;
          return;
        }
        workspaceIds = [wsId];
      }
      const result = service.scanWorkspace({ dryRun: !shouldImport, workspaceIds });
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    if (command === "workspace") {
      const [subcommand, ...subRest] = rest;
      const flags = parseFlags(subRest);

      if (!subcommand || subcommand === "list") {
        const workspaces = service.listWorkspaces();
        console.log(JSON.stringify(workspaces, null, 2));
        return;
      }

      if (subcommand === "add") {
        const parsed = createWorkspaceSchema.safeParse({
          label: flags.label,
          path: flags.path,
          enabled: flags.enabled ? flags.enabled !== "false" : true,
        });
        if (!parsed.success) {
          console.error("Validation error:", parsed.error.flatten().fieldErrors);
          process.exitCode = 1;
          return;
        }
        const created = service.createWorkspace(parsed.data);
        console.log(JSON.stringify(created, null, 2));
        return;
      }

      if (subcommand === "toggle") {
        const id = Number.parseInt(flags.id ?? "", 10);
        if (Number.isNaN(id) || id <= 0 || !flags.enabled) {
          console.error("Usage: workspace toggle --id <id> --enabled <true|false>");
          process.exitCode = 1;
          return;
        }
        const updated = service.updateWorkspace(id, {
          enabled: flags.enabled === "true",
        });
        console.log(JSON.stringify(updated, null, 2));
        return;
      }

      if (subcommand === "remove") {
        const id = Number.parseInt(flags.id ?? "", 10);
        if (Number.isNaN(id) || id <= 0) {
          console.error("Usage: workspace remove --id <id>");
          process.exitCode = 1;
          return;
        }
        const deleted = service.deleteWorkspace(id);
        console.log(JSON.stringify(deleted, null, 2));
        return;
      }

      console.error(`Unknown workspace subcommand: ${subcommand}`);
      process.exitCode = 1;
      return;
    }

    console.error(`Unknown command: ${command}`);
    printUsage();
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
