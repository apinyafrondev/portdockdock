# HarborPorts Manager (`harborports_manager`)

Centralized local port and project registry for **Windows**, **macOS**, and **Linux**.

## Tech Stack

- **Backend**: Node.js (>= 22) + TypeScript + Hono + Zod + `better-sqlite3` (WAL mode) + `nodemon`
- **Frontend**: React + TypeScript + Vite.js + `lucide-react` (Light / Dark mode, responsive sidebar)
- **Default Ports**:
  - Frontend Dashboard: `http://127.0.0.1:5010` (`http://localhost:5010`)
  - Backend REST API: `http://127.0.0.1:5011`

## Cross-Platform Quick Start

### macOS / Linux

```bash
cd harborports_manager
npm install
npm --prefix backend install
npm --prefix frontend install
npm run dev
```

### Windows

```powershell
cd harborports_manager
npm.cmd install
npm.cmd --prefix backend install
npm.cmd --prefix frontend install
npm.cmd run dev
```

> If PowerShell allows running `.ps1` scripts on your machine, you can use `npm` instead of `npm.cmd`. If PowerShell blocks `npm.ps1` with an execution policy error, use `npm.cmd` or Command Prompt (`cmd.exe`).

## Environment Variables (Optional)

| Variable | Default | Description |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Loopback interface to bind the API server |
| `PORT` | `5011` | Backend API port |
| `DB_PATH` | `<projectRoot>/data/harborports.sqlite` | Path to SQLite database file |
| `WORKSPACE_ROOT` | `<parent-of-projectRoot>` | Default scan workspace seeded on first run |
| `CORS_ORIGINS` | `http://localhost:5010,http://127.0.0.1:5010` | Comma-separated allowed frontend origins |

## Workspace & Folder Selection

You can configure multiple scan workspace directories and choose which subfolders to include or exclude:

- From the Web UI: open **Workspace Scanner** to add/remove workspace roots, toggle enabled status, and click **Folders** to select subfolders before rescanning.
- When opening the same SQLite file on a different OS, paths that do not exist on the current host are marked as **Missing** and safely skipped during scans.

## CLI Commands (Works Offline Without Running Server)

Replace `npm` with `npm.cmd` on Windows PowerShell if script execution is restricted.

```bash
npm run port:list
npm run port:suggest -- frontend
npm run port:suggest -- backend
npm run port:check -- 3047
npm run port:register -- --project my_app --port 3005 --category frontend --stack "React + Vite"

# Scan configured workspaces (preview by default, --import to save)
npm run port:scan
npm run port:scan -- --import
npm run port:scan -- --workspace-id 1

# Manage scan workspaces from CLI
npm run port:workspace -- list
npm run port:workspace -- add --path "<WORKSPACE_DIR>" --label "Side Projects"
npm run port:workspace -- toggle --id 2 --enabled false
npm run port:workspace -- remove --id 2
```
