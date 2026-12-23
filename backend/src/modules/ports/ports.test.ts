import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { createDatabase } from "../../lib/db.js";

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
});
