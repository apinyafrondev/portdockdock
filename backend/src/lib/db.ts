import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

/**
 * Opens and initializes the SQLite database using better-sqlite3, creating
 * parent directories if needed, enabling WAL mode, running idempotent schema
 * migrations, and seeding HarborPorts Manager's own default ports.
 *
 * @param dbPath - Filesystem path to the SQLite file, or ":memory:" for tests.
 * @param seedDefaults - Whether to seed default HarborPorts ports (5010, 5011) if empty.
 * @returns Configured better-sqlite3 Database instance.
 */
export function createDatabase(dbPath: string, seedDefaults = true): Database.Database {
  // Ensure the data directory exists before opening a file-backed database
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);

  // Enable WAL mode so the HTTP server and CLI can read/write concurrently without lock errors
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 3000");

  initializeSchema(db);

  if (seedDefaults) {
    seedDefaultPorts(db);
  }

  return db;
}

/**
 * Runs idempotent DDL statements to ensure all required tables and indexes exist.
 *
 * @param db - Active better-sqlite3 database connection.
 */
function initializeSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS port_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_name TEXT NOT NULL,
      folder_name TEXT,
      service_name TEXT NOT NULL DEFAULT 'main',
      port INTEGER NOT NULL UNIQUE CHECK (port >= 1024 AND port <= 65535),
      category TEXT NOT NULL CHECK (category IN ('frontend', 'backend', 'fullstack', 'database', 'tool', 'other')),
      protocol TEXT NOT NULL DEFAULT 'http' CHECK (protocol IN ('http', 'https', 'tcp', 'ws')),
      tech_stack TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reserved', 'deprecated')),
      local_url TEXT,
      notes TEXT,
      source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'scanner', 'cli')),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE INDEX IF NOT EXISTS idx_port_allocations_category
      ON port_allocations (category);

    CREATE INDEX IF NOT EXISTS idx_port_allocations_project
      ON port_allocations (project_name);

    CREATE TABLE IF NOT EXISTS port_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete', 'scan_import', 'system_seed')),
      port INTEGER NOT NULL,
      project_name TEXT NOT NULL,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE INDEX IF NOT EXISTS idx_port_audit_logs_created
      ON port_audit_logs (created_at DESC);
  `);
}

/**
 * Seeds HarborPorts Manager's own Frontend (5010) and Backend API (5011) ports
 * if they are not yet registered, preventing accidental collisions with itself.
 *
 * @param db - Active better-sqlite3 database connection.
 */
function seedDefaultPorts(db: Database.Database): void {
  const existingStmt = db.prepare("SELECT id FROM port_allocations WHERE port = ?");
  const insertPortStmt = db.prepare(`
    INSERT INTO port_allocations (
      project_name, folder_name, service_name, port, category,
      protocol, tech_stack, status, local_url, notes, source
    ) VALUES (
      @project_name, @folder_name, @service_name, @port, @category,
      @protocol, @tech_stack, @status, @local_url, @notes, @source
    )
  `);
  const insertAuditStmt = db.prepare(`
    INSERT INTO port_audit_logs (action, port, project_name, details)
    VALUES ('system_seed', @port, @project_name, @details)
  `);

  const defaults = [
    {
      project_name: "harborports_manager",
      folder_name: "harborports_manager",
      service_name: "frontend",
      port: 5010,
      category: "tool",
      protocol: "http",
      tech_stack: "React + Vite + TypeScript",
      status: "active",
      local_url: "http://localhost:5010",
      notes: "HarborPorts Manager Dashboard UI",
      source: "manual",
      details: "Seeded HarborPorts Manager Dashboard frontend port (5010)",
    },
    {
      project_name: "harborports_manager",
      folder_name: "harborports_manager",
      service_name: "backend",
      port: 5011,
      category: "tool",
      protocol: "http",
      tech_stack: "Node.js + Hono + better-sqlite3",
      status: "active",
      local_url: "http://127.0.0.1:5011",
      notes: "HarborPorts Manager REST API",
      source: "manual",
      details: "Seeded HarborPorts Manager Backend API port (5011)",
    },
  ];

  // Wrap seed checks inside a transaction so both ports are inserted atomically
  const seedTx = db.transaction(() => {
    for (const item of defaults) {
      const exists = existingStmt.get(item.port);
      if (!exists) {
        insertPortStmt.run(item);
        insertAuditStmt.run({
          port: item.port,
          project_name: item.project_name,
          details: item.details,
        });
      }
    }
  });

  seedTx();
}
