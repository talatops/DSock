# Harbor — Docker Infrastructure Monitoring

A read-only dashboard for visualising Docker container health, resource utilisation, historical charts, logs, and alert events across multiple hosts — all in one workspace.

![Harbor Dashboard](https://images.hostinger.com/18edc082-a728-439b-b4d5-01312bb54eca/484714dc-edd3-432c-9835-e9c93cc72d2a.png)

---

## What it does

Harbor gives you a single-pane view of your Docker infrastructure:

- **Overview** — system status, key metrics (CPU, memory, network, disk), and historical sparkline charts
- **Containers** — full table of every container across all hosts, filterable by host, with status, CPU %, memory, network I/O, uptime, and restart count
- **Hosts** — per-host resource utilisation for every machine in the workspace
- **Images / Volumes** — inventory of Docker images and volumes
- **Logs** — streamed container log output with timestamps
- **Alerts** — OOM kills, restart events, failed health checks, and CPU threshold breaches

---

## Tech stack

| Layer | Technology |
|---|---|
| Framework | [React Router v8](https://reactrouter.com) (SSR, file-based routing) |
| Runtime | Node.js 20 / [Bun](https://bun.sh) |
| Server | Express 5 |
| Docker API | [dockerode](https://github.com/apocas/dockerode) |
| UI components | [shadcn/ui](https://ui.shadcn.com) + [Radix UI](https://www.radix-ui.com) |
| Charts | [Recharts](https://recharts.org) |
| Styling | Tailwind CSS v3 |
| Build tool | Vite 8 + Rolldown |
| Package manager | Bun (hoisted workspaces) |
| Language | TypeScript |

---

## Project structure

```
Monitoring/
├── apps/
│   └── web/
│       ├── src/
│       │   ├── components/
│       │   │   ├── dashboard/      # Workspace, Metrics, History, ContainerTable, Activity, ResourceView, SystemStatus
│       │   │   └── ui/             # shadcn/ui component library
│       │   ├── data/
│       │   │   └── monitor.ts      # Sample container, host, event, and chart data
│       │   ├── lib/
│       │   │   ├── docker.server.ts    # dockerode wrapper — containers, images, volumes, networks, logs, alerts
│       │   │   ├── api.server.ts       # Shared server-side API helpers
│       │   │   ├── realtime.server.ts  # WebSocket / SSE realtime layer
│       │   │   └── rate-limit.server.ts
│       │   ├── routes/
│       │   │   ├── home.tsx            # Dashboard entry point
│       │   │   ├── api.containers.ts   # GET /api/containers
│       │   │   ├── api.system.ts       # GET /api/system
│       │   │   ├── api.docker-events.ts
│       │   │   ├── api.docker-logs.ts
│       │   │   ├── api.images.ts
│       │   │   ├── api.networks.ts
│       │   │   └── api.volumes.ts
│       │   └── root.tsx
│       ├── server.ts               # Express server entry point
│       ├── vite.config.ts
│       └── package.json
├── package.json                    # Monorepo root (workspaces)
└── bunfig.toml                     # Bun hoisted linker config
```

---

## Prerequisites

- **Node.js** ≥ 20 or **Bun** ≥ 1.0
- **npm** ≥ 10 (comes with Node 20) — or use Bun directly
- **Docker** running locally (optional — the app falls back to demo data if Docker is unreachable)

---

## Getting started

### 1. Install dependencies

Using Bun (recommended):
```bash
bun install
```

Using npm:
```bash
npm install
```

### 2. Configure environment (optional)

The app works out of the box with no environment variables. Copy `.env` in `apps/web/` if you need to override anything:

```bash
cp apps/web/.env apps/web/.env.local
```

Add any server-side secrets there — never use a `VITE_` prefix for secrets, as those are inlined into the browser bundle.

### 3. Run in development

```bash
# from the monorepo root
bun run dev
# or
npm run dev
```

The dev server starts at **http://localhost:3000** with hot module replacement.

### 4. Build for production

```bash
bun run build
# or
npm run build
```

### 5. Start production server

```bash
bun run start
# or
npm run start
```

Production server also listens on port **3000**.

---

## Docker connection

The backend connects to Docker automatically:

- **Linux** — via `/var/run/docker.sock`
- **Windows** — via `//./pipe/docker_engine`
- **Remote** — set the `DOCKER_HOST` environment variable

If Docker is unavailable, the dashboard still loads with the built-in sample dataset (7 containers across 3 hosts).

> **Security note:** Never expose the Docker socket or an unauthenticated Docker API to the public internet. Harbor is designed for internal/trusted network use.

---

## API routes

| Route | Description |
|---|---|
| `GET /api/health` | Health check |
| `GET /api/system` | Host OS info + Docker connection status |
| `GET /api/containers` | List all containers |
| `GET /api/images` | List all images |
| `GET /api/volumes` | List all volumes |
| `GET /api/networks` | List all networks |
| `GET /api/docker-events` | Docker event stream (SSE) |
| `GET /api/docker-logs` | Container log stream |
| `POST /api/metrics` | Aggregated CPU/memory snapshot for all running containers |

---

## Live data

All data is fetched live from the Docker engine on the host. If Docker is unreachable the dashboard shows a disconnected state rather than stale sample data. Run the app on a machine where Docker is installed and the socket is accessible to the Node process.

---

## Available scripts

Run from the monorepo root:

| Command | Description |
|---|---|
| `npm run dev` | Start dev server with HMR |
| `npm run build` | Production build |
| `npm run start` | Start production server |
| `npm run lint` | Run oxlint |
| `npm run typecheck` | Run TypeScript type checks |

---

## License

Private — all rights reserved.
