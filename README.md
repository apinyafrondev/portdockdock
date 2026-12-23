# HarborPorts Manager (`harborports_manager`)

Centralized local port and project registry for the Kussoriz workspace.

## Tech Stack

- **Backend**: Node.js + TypeScript + Hono + Zod + `better-sqlite3` (WAL mode) + `nodemon`
- **Frontend**: React + TypeScript + Vite.js + `lucide-react` (Light / Dark mode, responsive sidebar)
- **Default Ports**:
  - Frontend Dashboard: `http://localhost:5010`
  - Backend REST API: `http://127.0.0.1:5011`

## Quick Start

```bash
cd /Users/sliverlab/workstation_mac/Kussoriz/harborports_manager
npm install
npm --prefix backend install
npm --prefix frontend install
npm run dev
```

## CLI Commands (Works Offline Without Running Server)

```bash
npm run port:list
npm run port:suggest -- frontend
npm run port:suggest -- backend
npm run port:check -- 3047
npm run port:register -- --project my_app --port 3005 --category frontend --stack "React + Vite"
npm run port:scan -- --import
```
