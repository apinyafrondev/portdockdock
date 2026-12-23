import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { createDatabase } from "../../lib/db.js";
import { probeLocalPort } from "./ports.service.js";

describe("HarborPorts Manager API", () => {
  const tempDirs: string[] = [];

  /**
   * Creates an isolated temporary workspace directory for scanner tests.
   *
   * @returns Absolute path to the temporary workspace directory.
   */
  function createTempWorkspace(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harborports-test-"));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0, tempDirs.length)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("seeds default ports (5010, 5011) and responds on health endpoints", async () => {
    const db = createDatabase(":memory:", true);
    const app = createApp({
      db,
      workspaceRoot: createTempWorkspace(),
      corsOrigins: ["http://localhost:5010"],
      portProber: async (port) => port === 5011,
    });

    const healthRes = await app.request("/healthz");
    expect(healthRes.status).toBe(200);

    const readyRes = await app.request("/readyz");
    expect(readyRes.status).toBe(200);

    const listRes = await app.request("/api/ports?live=true");
    expect(listRes.status).toBe(200);
    const body = (await listRes.json()) as { data: Array<{ port: number; isLive: boolean }> };
    expect(body.data.map((item) => item.port)).toEqual([5010, 5011]);
    expect(body.data.find((item) => item.port === 5011)?.isLive).toBe(true);
    expect(body.data.find((item) => item.port === 5010)?.isLive).toBe(false);

    db.close();
  });

  it("supports full CRUD and rejects duplicate ports with 409 Conflict", async () => {
    const db = createDatabase(":memory:", false);
    const app = createApp({
      db,
      workspaceRoot: createTempWorkspace(),
      corsOrigins: ["http://localhost:5010"],
      portProber: async () => false,
    });

    // Create first port
    const createRes = await app.request("/api/ports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectName: "kussoriz_billing",
        serviceName: "api",
        port: 4010,
        category: "backend",
        techStack: "Node.js + Hono",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { data: { id: number; port: number } };
    expect(created.data.port).toBe(4010);

    // Duplicate port must fail with 409
    const dupRes = await app.request("/api/ports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectName: "another_service",
        port: 4010,
        category: "backend",
      }),
    });
    expect(dupRes.status).toBe(409);

    // Update port details
    const patchRes = await app.request(`/api/ports/${created.data.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "reserved", port: 4012 }),
    });
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as { data: { port: number; status: string } };
    expect(updated.data.port).toBe(4012);
    expect(updated.data.status).toBe("reserved");

    // Delete port
    const deleteRes = await app.request(`/api/ports/${created.data.id}`, {
      method: "DELETE",
    });
    expect(deleteRes.status).toBe(200);

    // Audit log should record create, update, and delete
    const auditRes = await app.request("/api/ports/audit?limit=10");
    const auditBody = (await auditRes.json()) as { data: Array<{ action: string }> };
    expect(auditBody.data.map((entry) => entry.action)).toEqual([
      "delete",
      "update",
      "create",
    ]);

    db.close();
  });

  it("suggests next available port skipping both DB reservations and live OS ports", async () => {
    const db = createDatabase(":memory:", false);
    const app = createApp({
      db,
      workspaceRoot: createTempWorkspace(),
      corsOrigins: ["http://localhost:5010"],
      // Simulate port 3001 already listening on OS even though not in DB
      portProber: async (port) => port === 3001,
    });

    await app.request("/api/ports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectName: "web_one",
        port: 3000,
        category: "frontend",
      }),
    });

    const suggestRes = await app.request("/api/ports/suggest?category=frontend");
    expect(suggestRes.status).toBe(200);
    const body = (await suggestRes.json()) as { data: { suggestedPort: number } };
    // 3000 is in DB, 3001 is live on OS -> must suggest 3002
    expect(body.data.suggestedPort).toBe(3002);

    db.close();
  });

  it("scans workspace folders and imports detected ports cleanly", async () => {
    const workspace = createTempWorkspace();
    const projectDir = path.join(workspace, "demo_vite_app");
    fs.mkdirSync(projectDir);
    fs.writeFileSync(
      path.join(projectDir, "package.json"),
      JSON.stringify({ name: "demo_vite_app", dependencies: { react: "^19.0.0", vite: "^6.0.0" } })
    );
    fs.writeFileSync(
      path.join(projectDir, "vite.config.ts"),
      "export default { server: { port: 3049 } };"
    );

    const db = createDatabase(":memory:", false);
    const app = createApp({
      db,
      workspaceRoot: workspace,
      corsOrigins: ["http://localhost:5010"],
      portProber: async () => false,
    });

    // Dry run should preview without writing
    const previewRes = await app.request("/api/ports/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dryRun: true }),
    });
    expect(previewRes.status).toBe(200);
    const preview = (await previewRes.json()) as {
      data: { detectedWithPorts: number; importedCount: number };
    };
    expect(preview.data.detectedWithPorts).toBe(1);
    expect(preview.data.importedCount).toBe(0);

    // Actual import should persist port 3049
    const importRes = await app.request("/api/ports/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dryRun: false }),
    });
    expect(importRes.status).toBe(200);
    const imported = (await importRes.json()) as { data: { importedCount: number } };
    expect(imported.data.importedCount).toBe(1);

    const checkRes = await app.request("/api/ports/check?port=3049");
    const checkBody = (await checkRes.json()) as {
      data: { registered: boolean; available: boolean };
    };
    expect(checkBody.data.registered).toBe(true);
    expect(checkBody.data.available).toBe(false);

    db.close();
  });

  it("returns 400 ValidationError for invalid port numbers", async () => {
    const db = createDatabase(":memory:", false);
    const app = createApp({
      db,
      workspaceRoot: createTempWorkspace(),
      corsOrigins: ["http://localhost:5010"],
      portProber: async () => false,
    });

    const res = await app.request("/api/ports/check?port=80");
    expect(res.status).toBe(400);

    db.close();
  });

  it("returns runtime metadata from /api/ports/summary", async () => {
    const workspace = createTempWorkspace();
    const projectDir = path.join(workspace, "harborports_manager");
    const db = createDatabase(":memory:", false, workspace);
    const app = createApp({
      db,
      workspaceRoot: workspace,
      projectRoot: projectDir,
      corsOrigins: ["http://localhost:5010"],
      portProber: async () => false,
    });

    const res = await app.request("/api/ports/summary");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { runtime: { platform: string; workspaceRoot: string; projectRoot: string } };
    };
    expect(body.data.runtime.platform).toBe(process.platform);
    expect(body.data.runtime.workspaceRoot).toBe(path.resolve(workspace));
    expect(body.data.runtime.projectRoot).toBe(path.resolve(projectDir));

    db.close();
  });

  it("manages multiple scan workspaces and per-subfolder include/exclude rules", async () => {
    const wsA = createTempWorkspace();
    const wsB = createTempWorkspace();

    const appKeep = path.join(wsA, "app_keep");
    const appSkip = path.join(wsA, "app_skip");
    const sysDir = path.join(wsA, "$RECYCLE.BIN");
    const appB = path.join(wsB, "app_b");

    fs.mkdirSync(appKeep);
    fs.writeFileSync(
      path.join(appKeep, "package.json"),
      JSON.stringify({ name: "app_keep", dependencies: { react: "^19.0.0", vite: "^6.0.0" } })
    );
    fs.writeFileSync(path.join(appKeep, "vite.config.ts"), "export default { server: { port: 3101 } };");

    fs.mkdirSync(appSkip);
    fs.writeFileSync(
      path.join(appSkip, "package.json"),
      JSON.stringify({ name: "app_skip", dependencies: { react: "^19.0.0", vite: "^6.0.0" } })
    );
    fs.writeFileSync(path.join(appSkip, "vite.config.ts"), "export default { server: { port: 3102 } };");

    fs.mkdirSync(sysDir);

    fs.mkdirSync(appB);
    fs.writeFileSync(
      path.join(appB, "package.json"),
      JSON.stringify({ name: "app_b", dependencies: { hono: "^4.0.0" } })
    );
    fs.writeFileSync(path.join(appB, ".env"), "PORT=4101\n");

    const db = createDatabase(":memory:", false, wsA);
    const app = createApp({
      db,
      workspaceRoot: wsA,
      corsOrigins: ["http://localhost:5010"],
      portProber: async () => false,
    });

    // Seeded default workspace should exist
    const listRes = await app.request("/api/ports/workspaces");
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      data: Array<{ id: number; path: string; exists: boolean; isDefault: boolean }>;
    };
    expect(listBody.data).toHaveLength(1);
    expect(listBody.data[0]?.isDefault).toBe(true);
    expect(listBody.data[0]?.exists).toBe(true);
    const wsAId = listBody.data[0]!.id;

    // Adding a duplicate path must return 409
    const dupRes = await app.request("/api/ports/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: wsA }),
    });
    expect(dupRes.status).toBe(409);

    // Adding a nonexistent path must return 400
    const missingRes = await app.request("/api/ports/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: path.join(wsA, "does_not_exist") }),
    });
    expect(missingRes.status).toBe(400);

    // Add second workspace
    const addBRes = await app.request("/api/ports/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "Second WS", path: wsB }),
    });
    expect(addBRes.status).toBe(201);
    const addedB = (await addBRes.json()) as { data: { id: number; label: string } };
    expect(addedB.data.label).toBe("Second WS");

    // Exclude app_skip in workspace A
    const saveRulesRes = await app.request(`/api/ports/workspaces/${wsAId}/folders`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rules: [{ folderName: "app_skip", included: false }],
      }),
    });
    expect(saveRulesRes.status).toBe(200);

    // Invalid folderName with path separator must fail with 400
    const badRuleRes = await app.request(`/api/ports/workspaces/${wsAId}/folders`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rules: [{ folderName: "../outside", included: false }],
      }),
    });
    expect(badRuleRes.status).toBe(400);

    // Scan should include app_keep & app_b, and skip app_skip & $RECYCLE.BIN
    const scanRes = await app.request("/api/ports/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dryRun: true }),
    });
    expect(scanRes.status).toBe(200);
    const scanBody = (await scanRes.json()) as {
      data: { scannedFolders: number; candidates: Array<{ folderName: string; workspaceLabel?: string }> };
    };
    const foundNames = scanBody.data.candidates.map((c) => c.folderName).sort();
    expect(foundNames).toEqual(["app_b", "app_keep"]);
    expect(scanBody.data.scannedFolders).toBe(2);

    // Disable workspace B and verify it is skipped
    const toggleRes = await app.request(`/api/ports/workspaces/${addedB.data.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    });
    expect(toggleRes.status).toBe(200);

    const scanAfterToggle = await app.request("/api/ports/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dryRun: true }),
    });
    const scanAfterBody = (await scanAfterToggle.json()) as {
      data: { candidates: Array<{ folderName: string }> };
    };
    expect(scanAfterBody.data.candidates.map((c) => c.folderName)).toEqual(["app_keep"]);

    // Insert a stale cross-OS workspace path directly and ensure scan skips it cleanly
    db.prepare(
      "INSERT INTO scan_workspaces (label, path, enabled, is_default) VALUES (?, ?, 1, 0)"
    ).run("Missing OS Path", path.join(os.tmpdir(), "harborports-missing-" + Date.now()));

    const scanWithMissing = await app.request("/api/ports/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dryRun: true }),
    });
    expect(scanWithMissing.status).toBe(200);
    const missingBody = (await scanWithMissing.json()) as {
      data: { workspaces: Array<{ label: string; exists: boolean }> };
    };
    expect(missingBody.data.workspaces.find((w) => w.label === "Missing OS Path")?.exists).toBe(
      false
    );

    // Delete workspace B
    const delRes = await app.request(`/api/ports/workspaces/${addedB.data.id}`, {
      method: "DELETE",
    });
    expect(delRes.status).toBe(200);

    db.close();
  });

  it("probeLocalPort detects an active IPv4 loopback listener", async () => {
    const server = net.createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    try {
      expect(port).toBeGreaterThan(0);
      expect(await probeLocalPort(port, 400)).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    expect(await probeLocalPort(port, 250)).toBe(false);
  });
});
