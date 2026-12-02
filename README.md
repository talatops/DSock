# harbor

**A self-hosted Docker infrastructure monitoring dashboard — every container, every host, one clear picture.**

> _Screenshot placeholder — add `docs/screenshot.png` and update this line._
>
> ![Harbor dashboard screenshot](docs/screenshot.png)

---

## Table of contents

1. [Feature overview](#feature-overview)
2. [Tech stack](#tech-stack)
3. [Architecture](#architecture)
4. [Project structure](#project-structure)
5. [Prerequisites](#prerequisites)
6. [Installation & setup](#installation--setup)
7. [Configuration](#configuration)
8. [Running](#running)
9. [Adding remote hosts](#adding-remote-hosts)
10. [Alert setup](#alert-setup)
11. [Terminal usage](#terminal-usage)
12. [API reference](#api-reference)
13. [Security notes](#security-notes)
14. [License](#license)

---

## Feature overview

### Dashboard & Live Monitoring

- **Overview page** — a single-screen summary of your entire infrastructure: live metrics tiles, a resource-history chart, the container table, and the event feed, all updating every second.
- **System health tile** — displays the active host's hostname, CPU core count, total RAM, 1-minute load average, current RAM used %, and the detected Docker Engine version. Shows an "Online" status badge when Docker is reachable.
- **Live metric cards** — two tiles display the fleet-wide totals: aggregate CPU % across all running containers, and aggregate memory consumption vs the total limit. Each tile shows a mini sparkbar of the top four consumers and names the highest-usage container.
- **Per-container CPU bar chart** — a full-width card lists every running container with an inline usage bar, its CPU %, and its memory usage in MB/GB. Bars turn amber above 75 %.
- **Resource history chart** — a dual-axis area chart (Recharts) plots aggregate CPU % and memory % over time. Time window is selectable: 1 h, 24 h, or 7 d. The chart accumulates one data point per second in the client and renders only the points inside the selected window. Axes are formatted in UTC.
- **Live data bus** — a `LiveDataProvider` React context polls `/api/host-data` every second and distributes containers, metric snapshots, system stats, event alerts, and threshold alerts to all child components without each component making its own requests.
- **Connection status** — every panel shows a green "Live · Docker connected" badge or a clear error strip if Docker is unreachable, so you always know what you are looking at.
- **Data export** — clicking **Export** on any supported view downloads a CSV of all visible container rows (id, name, image, state, status, restarts, created).

### Container Management

- **Container table** — paginated (10 per page) list of all containers with name, image, state badge, restart count, and age. Supports:
  - **Text search** — filters by container name or image name simultaneously.
  - **Status filter** — dropdown for All / Running / Stopped / Other.
  - **Sort by restarts** — click the Restarts column header to sort descending; a highlighted cell flags any container with restarts > 0.
- **Inline actions** — Start, Stop, Restart, and Remove buttons on every row. Stop and Remove show a confirmation dialog before executing.
- **Container detail panel** — click any container name to open a full detail view containing:
  - Status badge, image, platform, created timestamp, restart policy.
  - **Port bindings table** — every container port and its host IP:port binding.
  - **Networks table** — network name, assigned IP address, and gateway for every attached network.
  - **Volume mounts table** — source path, destination path, and mode (rw/ro) for every mount.
  - **Environment variables table** — all env vars with automatic masking: any key matching `password`, `secret`, `key`, `token`, `auth`, or `credential` (case-insensitive) has its value replaced with `****`.
  - **Live log stream** — an SSE-based log viewer that tails the last 200 lines on open and streams new lines in real time. Shows a colored status indicator: connecting (amber) → live (green) → ended / error.
- **Container actions from detail view** — Start, Stop, Restart, Remove, and Open Terminal buttons, each with a confirmation dialog for destructive actions. Navigates back to the table automatically after a successful Remove.

### Interactive Terminal

- **WebSocket PTY** — opens a full pseudo-terminal session inside any running container via `docker exec`. Powered by xterm.js with the FitAddon and WebLinksAddon loaded lazily.
- **Shell auto-detection** — the server probes `/bin/bash` first, then `/bin/sh`, then bare `sh`, executing `echo ok` through each and checking the exit code. The first shell with exit code 0 is used. The detected shell name appears in the terminal's status bar.
- **Terminal environment** — the PTY is started with `TERM=xterm-256color`, cursor blink, 13 px Cascadia Code / JetBrains Mono / Fira Code font stack, 5 000-line scrollback, and a custom dark-green theme.
- **Resize handling** — the terminal calls `docker exec resize` whenever xterm.js fires an `onResize` event, keeping the PTY columns/rows in sync with the panel dimensions. A double-rAF loop ensures the fit runs after the CSS layout is committed.
- **Draggable overlay** — the terminal floats as a fixed panel (760 × 480 px) anchored to the bottom-right by default. Grab the title bar to drag it anywhere on screen. Position is clamped to the viewport bounds.
- **Fullscreen mode** — the Maximize button expands the terminal to fill the entire viewport (`100vw × 100vh`), triggering a re-fit so xterm.js uses the full space. Minimize restores the floating panel size and runs a re-fit.
- **WebSocket protocol** — all messages are JSON. Client sends `{ type: 'input', data: '<base64>' }` for keystrokes and `{ type: 'resize', cols, rows }` for size changes. Server sends `{ type: 'output', data: '<base64>' }`, `{ type: 'ready', shell }`, `{ type: 'exit', code }`, and `{ type: 'error', message }`.
- **Auth-gated WebSocket** — the HTTP upgrade handler checks the session cookie before accepting the WebSocket connection, returning `401 Unauthorized` if the cookie is absent or invalid.

### Docker Compose / Stacks

- **Stack discovery** — the Stacks view queries the Docker API for all containers and groups them by the `com.docker.compose.project` label. Each group becomes a **stack card**.
- **Stack health badge** — `healthy` if all containers in the group are running; `degraded` if at least one is running but not all; `stopped` if none are running.
- **Collapsible stack cards** — each card shows the project name, container count, running count, and health badge. Click the card header to collapse or expand the container list inside.
- **Restart stack** — a **Restart stack** button on each card restarts every container in the group sequentially and reports how many (if any) failed.
- **Standalone containers** — containers without a `com.docker.compose.project` label are listed separately in a Standalone containers section.
- **Pagination** — the stacks list is paginated (5 stacks per page) for large deployments.

### Multi-Host Support

- **Host registry** — hosts are stored in `hosts.json` at the monorepo root. The default host `local` is always present and cannot be removed.
- **Host switcher** — a dropdown in the sidebar lets you switch the active host instantly. All views update to reflect the selected host.
- **Three connection types:**
  - **Local** — connects to the Docker daemon via Unix socket (`/var/run/docker.sock`) or Windows named pipe. No configuration needed.
  - **TCP** — connects to a remote Docker daemon at `host:port` (default 2375). Optional TLS toggle for port 2376.
  - **SSH** — connects to any host reachable over SSH and tunnels Docker API calls through the SSH connection to `/var/run/docker.sock` on the remote machine. Supports both password authentication and SSH key / agent authentication (uses `SSH_AUTH_SOCK`). Keepalive is configured at 20 s intervals, with a 5-strike disconnect threshold.
- **SSH connection pooling** — a single persistent SSH connection and a custom `SshQueuedAgent` (extends `http.Agent`) are cached per host. The agent serialises all Docker HTTP requests through individual SSH forwarded streams to avoid flooding the SSH server.
- **Connection test** — the **Test connection** button in the host form pings the target host and displays the detected Docker Engine version on success.
- **Auto-generated host ID** — typing a display label auto-generates a URL-safe host ID (lowercased, spaces → hyphens, non-alphanumeric stripped). The ID can be manually overridden before saving.
- **Host validation** — the form validates that ID and label are non-empty, ID has no spaces, SSH targets include a `user@host` value, and TCP targets include a host/IP.

### Images & Volumes

- **Images view** — lists all Docker images on the active host with repository:tag, short image ID (12 characters, `sha256:` prefix stripped), compressed size, and age in days. Searchable by tag or ID. Paginated at 10 per page.
- **Volumes view** — lists all Docker volumes with name, driver, mount point (truncated with ellipsis), and reference count (number of containers using the volume). Searchable by name. Paginated at 10 per page.
- Both views have a **Refresh** button that reloads data without navigating away.

### Log Streaming

- **Log browser** — the Logs view lists all containers (running and stopped) in a paginated table (8 per page). Click any row to load its logs.
- **Static log fetch** — fetches the last 200 lines from the Docker API and displays them in a monospace output block. A filter input narrows visible lines client-side without re-fetching.
- **Live log stream (container detail)** — the detail panel uses Server-Sent Events (`/api/logs-stream`) to stream logs in real time, buffering up to 2 000 lines in memory and auto-scrolling to the latest line. The stream tails the last 200 lines on connect.

### Disk Usage & Cleanup

- **Disk overview** — calls `docker system df` through the API and presents the results in two summary cards:
  - **Total Docker disk usage** — sum of images + containers + volumes + build cache, with a colour-coded usage bar (green → amber at 60 % → orange at 80 %).
  - **Reclaimable space** — total bytes that would be freed by a full prune, shown in orange when non-zero.
- **Category breakdown table** — images, containers, volumes, and build cache each show count, total size, reclaimable bytes, and a contextual hint (e.g. "3 unused", "2 running").
- **Selective prune dialog** — clicking **Prune unused data** opens a checklist:
  - Stopped containers (safe)
  - Unused images — dangling + unreferenced (safe)
  - Unused networks (safe)
  - Build cache — marked "largest savings" (safe)
  - Unused volumes — marked "⚠ permanent data loss" and unchecked by default
- After pruning, the view silently refreshes and displays a summary of reclaimed bytes broken down by category (build cache, images, containers).

### Scheduled Restarts

- **Scheduler** — a server-side scheduler (`node-cron`) restarts containers automatically. Jobs persist in `schedules.json` at the monorepo root and are reloaded on server start.
- **Two schedule types:**
  - **Recurring (cron)** — standard five-field cron expression, always evaluated in UTC. Four preset shortcuts are provided (every hour, midnight daily, Sunday 2 am, every 6 hours) plus a **Custom…** option that accepts a free-form expression.
  - **One-shot** — a `datetime-local` picker sets an ISO 8601 timestamp. The job fires once via `setTimeout` and is automatically disabled after firing.
- **Job table** — displays container name, schedule expression, type badge, last run timestamp, last status (ok ✔ / error ⚠ with the error message in a tooltip), enabled toggle, and a delete button.
- **Enable / disable toggle** — clicking the power icon starts or stops the cron task without deleting the job record.

### Alert Thresholds & Notifications

#### Threshold types

There are four independently configurable threshold values, all expressed as percentages (1–100):

| Threshold | What it measures |
|---|---|
| **System CPU load** | Host 1-minute load average as a percentage of the number of CPU cores |
| **System memory used** | Host RAM used % |
| **Container fleet total CPU** | Sum of CPU % across all running containers |
| **Container fleet total memory** | Aggregate memory used % relative to the sum of all container memory limits |

Defaults: system CPU 80 %, system memory 85 %, container CPU 80 %, container memory 85 %.

#### Alert behaviour

- Each threshold fires **once** when first crossed; it does not re-fire on every polling tick while the value remains above the limit.
- In-app threshold alerts appear as dismissible amber banners at the top of the main content area (up to three at a time). Each banner shows the container name (or "system"), metric, current value, threshold, and timestamp.
- The **Alerts** view in the sidebar shows the same event feed as the Overview — restart events, OOM kills, and health-check failures sourced from the Docker event stream, plus threshold breaches.

#### Webhook notifications

- Supports three payload formats selected by a dropdown:
  - **Slack** — `{ "text": "🚨 Harbor Alert: <name> — <METRIC> at <value>% (threshold: <threshold>%)" }`
  - **Discord** — `{ "content": "🚨 Harbor Alert: ..." }`
  - **Generic JSON** — `{ "alert": { containerName, metric, value, threshold, message, timestamp } }`
- A **Send test** button POSTs a test payload to the configured URL immediately.

#### SMTP email notifications

Sends an HTML + plain-text alert email through any SMTP server. Fields:

| Field | Description |
|---|---|
| SMTP host | e.g. `smtp.gmail.com` |
| Port | Default 587 (STARTTLS); use 465 with the SSL/TLS checkbox |
| SSL / TLS | Enables `secure: true` in Nodemailer (port 465 mode) |
| Username | SMTP login username |
| Password | SMTP password or app password |
| From address | Envelope sender |
| Alert recipient (to) | Where alert emails are delivered |

Two test actions: **Verify connection** (calls `transporter.verify()`) and **Send test email** (sends a real email to the configured recipient).

### Authentication & Security

- **Optional password protection** — authentication is controlled entirely by the `HARBOR_PASSWORD_HASH` environment variable. If the variable is unset, the dashboard is accessible without a password (dev mode; default password falls back to `admin`).
- **bcrypt password hashing** — the password is never stored in plaintext. The hash is generated offline (see [Configuration](#configuration)) and placed in the environment.
- **Signed session cookie** — after a successful login the server issues an HTTP-only, `SameSite=Strict` cookie named `harbor_session`. The token is a base64url-encoded payload (`auth:<timestamp>`) plus an HMAC-SHA256 signature computed with `HARBOR_SESSION_SECRET`. Verification uses `timingSafeEqual` to prevent timing attacks.
- **Session lifetime** — 7 days. The cookie's `Max-Age` is set server-side; there is no client-side expiry logic.
- **Sign out** — POSTing `{ action: 'logout' }` to `/api/login` returns a `Set-Cookie` that zeroes `Max-Age`, clearing the session.
- **WebSocket auth** — the terminal WebSocket upgrade is rejected with `401` if the session cookie is absent or invalid.
- **Environment variable masking** — container env vars whose key matches `/password|secret|key|token|auth|credential/i` are displayed as `KEY=****` in the detail panel.
- **Rate limiting** — login attempts are rate-limited via `rate-limiter-flexible`.

### API

All routes under `/api/*` require authentication when `HARBOR_PASSWORD_HASH` is set. See the [API reference](#api-reference) section for the full table.

---

## Tech stack

| Dependency | Version | Purpose |
|---|---|---|
| **React** | 19 | UI component library |
| **React Router** | 8 | SSR framework (file-based routing + loaders) |
| **Vite** | 8 | Build tool and dev server |
| **TypeScript** | 7 | Type safety across the whole codebase |
| **Express** | 5 | HTTP server wrapping React Router's Node adapter |
| **dockerode** | 5 | Node.js Docker API client |
| **ws** | 8 | WebSocket server for the PTY terminal |
| **ssh2** | (via hosts.server) | SSH client for tunnelling Docker API calls |
| **@xterm/xterm** | 5.5 | In-browser terminal emulator |
| **@xterm/addon-fit** | 0.10 | Resizes xterm.js to its container |
| **@xterm/addon-web-links** | 0.11 | Clickable URLs in the terminal |
| **node-cron** | (scheduler) | Cron-expression scheduler for container restarts |
| **nodemailer** | (email) | SMTP email delivery for alert notifications |
| **bcryptjs** | (auth) | bcrypt password hashing |
| **rate-limiter-flexible** | 11 | Login rate limiting |
| **recharts** | 2.15 | Resource history area chart |
| **Radix UI** | various | Accessible UI primitives (dialogs, dropdowns, etc.) |
| **Tailwind CSS** | 3.4 | Utility-first CSS |
| **lucide-react** | 0.469 | Icon library |
| **rolldown** | 1.3 | Fast bundler (used as Vite plugin) |
| **compression** | 1.8 | Gzip response compression in Express |
| **morgan** | 1.12 | HTTP request logging |

---

## Architecture

```
Browser
  │
  │  HTTP/SSR (Express + React Router)
  ▼
┌─────────────────────────────────────────────────┐
│  Express server  (apps/web/server.ts)            │
│                                                  │
│  ┌──────────────┐  ┌───────────────────────────┐│
│  │ React Router │  │  WebSocket server (/terminal)│
│  │ (SSR + API   │  │  - Auth check on upgrade  ││
│  │  routes)     │  │  - docker exec PTY         ││
│  └──────┬───────┘  └───────────────────────────┘│
│         │                                        │
│  ┌──────▼─────────────────────────────────────┐ │
│  │            Server-side libs                 │ │
│  │  hosts.server  — multi-host Docker registry │ │
│  │  auth.server   — bcrypt + HMAC session      │ │
│  │  scheduler.server — node-cron jobs          │ │
│  │  thresholds.server — load/save JSON         │ │
│  │  webhook.server — Slack/Discord/generic POST│ │
│  │  email.server  — Nodemailer SMTP            │ │
│  └──────┬─────────────────────────────────────┘ │
└─────────┼───────────────────────────────────────┘
          │
          │  dockerode (HTTP/Unix socket / SSH tunnel)
          ▼
┌─────────────────────────┐    ┌──────────────────┐
│  Local Docker daemon    │    │  Remote host     │
│  /var/run/docker.sock   │    │  SSH → docker.sock│
└─────────────────────────┘    └──────────────────┘
```

**Data flow for the live dashboard:**

1. `LiveDataProvider` polls `/api/host-data` once per second.
2. The route handler fetches containers, stats, system info, and events from dockerode in parallel for the active host.
3. The response is distributed via React context to `Metrics`, `History`, `ContainerTable`, `Activity`, and `SystemStatus`.
4. Threshold checks run client-side against the returned snapshot; breaches are stored in context state and shown as dismissible banners.

**Log streaming (SSE):**  
`/api/logs-stream` opens a `docker.getContainer(id).logs()` stream and writes each line as an SSE `data:` event. The browser `EventSource` appends lines to a 2 000-line ring buffer.

**Terminal (WebSocket + PTY):**  
The Express server intercepts the HTTP `upgrade` event and hands matching requests to `createTerminalServer()`. That function calls `docker exec` with `Tty: true` and `hijack: true`, then bridges the PTY stream and the WebSocket bidirectionally, with resize forwarded via `exec.resize()`.

**SSH tunnelling:**  
`SshQueuedAgent` extends `http.Agent` and overrides `addRequest` to open an SSH `openssh_forwardOutStreamLocal` channel to `/var/run/docker.sock` for each Docker HTTP request. Requests are serialised through a FIFO queue to avoid parallel SSH channel exhaustion.

---

## Project structure

```
Monitoring/
├── apps/
│   └── web/
│       ├── server.ts                    # Express entry point; mounts React Router + WebSocket terminal
│       ├── package.json
│       ├── .env                         # Environment variables (not committed)
│       └── src/
│           ├── routes.ts                # All route declarations
│           ├── data/
│           │   └── monitor.ts           # Nav items list and shared types
│           ├── lib/
│           │   ├── auth.server.ts       # bcrypt login + HMAC session cookie
│           │   ├── hosts.server.ts      # Multi-host registry; SSH queued agent
│           │   ├── terminal.server.ts   # docker exec WebSocket PTY; shell detection
│           │   ├── scheduler.server.ts  # node-cron scheduler; schedules.json persistence
│           │   ├── thresholds.server.ts # Load/save thresholds.json
│           │   ├── webhook.server.ts    # Slack / Discord / generic webhook sender
│           │   └── email.server.ts      # Nodemailer SMTP alert emails
│           ├── routes/
│           │   ├── home.tsx             # Login page / workspace root
│           │   ├── api.login.ts         # POST login / logout
│           │   ├── api.health.ts        # GET /api/health (public)
│           │   ├── api.system.ts        # GET host system info
│           │   ├── api.containers.ts    # GET container list
│           │   ├── api.container-action.ts  # POST start/stop/restart/remove
│           │   ├── api.container-inspect.ts # POST container inspect
│           │   ├── api.host-data.ts     # GET live polling bundle (containers + stats + events)
│           │   ├── api.hosts.ts         # GET/POST host CRUD + ping
│           │   ├── api.images.ts        # POST list images
│           │   ├── api.volumes.ts       # POST list volumes
│           │   ├── api.networks.ts      # POST list networks
│           │   ├── api.docker-logs.ts   # POST fetch last N log lines
│           │   ├── api.logs-stream.ts   # GET SSE live log stream
│           │   ├── api.docker-events.ts # GET Docker event stream
│           │   ├── api.metrics.ts       # GET container resource stats
│           │   ├── api.stacks.ts        # POST list compose stacks
│           │   ├── api.disk.ts          # POST docker system df / prune
│           │   ├── api.schedules.ts     # GET/POST schedule CRUD
│           │   ├── api.thresholds.ts    # GET/POST threshold settings
│           │   ├── api.webhook-test.ts  # POST send test webhook
│           │   ├── api.email-test.ts    # POST verify SMTP / send test email
│           │   └── api.resource-limits.ts
│           └── components/
│               └── dashboard/
│                   ├── workspace.tsx       # Root layout: sidebar, host switcher, view router
│                   ├── live-data.tsx       # LiveDataProvider context + 1 s polling
│                   ├── metrics.tsx         # CPU + memory metric cards
│                   ├── history.tsx         # Recharts resource history chart
│                   ├── container-table.tsx # Paginated container list with actions
│                   ├── container-detail.tsx # Inspect panel + live log viewer
│                   ├── terminal.tsx        # xterm.js WebSocket PTY overlay
│                   ├── compose-view.tsx    # Docker Compose stack cards
│                   ├── host-manager.tsx    # Host CRUD form
│                   ├── disk-view.tsx       # Disk usage + selective prune
│                   ├── scheduler-view.tsx  # Scheduled restart CRUD
│                   ├── threshold-settings.tsx # Alert threshold + webhook + SMTP config
│                   ├── activity.tsx        # Host health + Docker event feed
│                   ├── resource-view.tsx   # Images / Volumes / Logs views
│                   └── system-status.tsx   # System status strip
├── hosts.json         # Persisted host registry (created on first save)
├── schedules.json     # Persisted schedule jobs (created on first save)
└── thresholds.json    # Persisted alert thresholds (created on first save)
```

---

## Prerequisites

- **Node.js 22** (the `--env-file-if-exists` flag used in the start script requires Node 20.6+; Node 22 is recommended)
- **npm** (or pnpm / yarn — the workspace uses plain npm scripts)
- **Docker** installed and running on the host where Harbor runs (for the local connection type)
- For SSH targets: Docker installed on the remote host, with the SSH user in the `docker` group or granted sudo access

---

## Installation & setup

```bash
# 1. Clone the repository
git clone <repo-url>
cd Monitoring

# 2. Install dependencies
cd apps/web
npm install

# 3. Create the environment file
cp .env.example .env   # or create .env from scratch — see Configuration below
```

If `.env.example` does not exist, create `apps/web/.env` manually with the variables described in the next section.

---

## Configuration

All configuration is done through environment variables in `apps/web/.env`.

| Variable | Required | Default | Description |
|---|---|---|---|
| `HARBOR_PASSWORD_HASH` | No | _(unset = auth disabled)_ | bcrypt hash of your chosen password. When unset, the dashboard is open to anyone on the network. |
| `HARBOR_SESSION_SECRET` | No | `harbor-dev-secret-change-me` | Secret used to sign the session cookie. Must be a long, random string in production. |
| `PORT` | No | `3000` | Port the Express server listens on. |

### Generating a bcrypt password hash

```bash
node -e "import('bcryptjs').then(b => b.hash('yourpassword', 12).then(console.log))"
```

Copy the printed `$2b$12$...` string and set it in `.env`:

```env
HARBOR_PASSWORD_HASH=$2b$12$abc123...
HARBOR_SESSION_SECRET=a-long-random-string-at-least-32-characters
```

### Generating a session secret

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Example `.env`

```env
HARBOR_PASSWORD_HASH=$2b$12$Wd5q...your-hash-here...
HARBOR_SESSION_SECRET=f3a8c2e1d9b04765e8f2a1c3d7e9b0f2a4c6e8d0b2f4a6c8e0d2f4a6c8
PORT=3000
```

---

## Running

### Development (hot reload)

```bash
cd apps/web
npm run dev
```

### Production build

```bash
cd apps/web
npm run build
```

### Production start

```bash
cd apps/web
npm start
```

The server starts on `http://localhost:3000` (or the port set in `PORT`).

### Type checking

```bash
npm run typecheck
```

### Linting

```bash
npm run lint
```

---

## Adding remote hosts

Open the **Hosts** view in the sidebar, then click **Add host**.

### Local (default)

No fields needed beyond the display label. Harbor connects to the Docker daemon via the Unix socket at `/var/run/docker.sock` (Linux/macOS) or the Windows named pipe.

```
Type: Local (Unix socket / Windows pipe)
Label: My Workstation
```

### TCP

Connect to a Docker daemon with its API port exposed.

```
Type: TCP
Label: Production server
Host / IP: 192.168.1.50
Port: 2375
TLS: unchecked (or checked for port 2376 with TLS)
```

> ⚠ Exposing the Docker API over plain TCP without TLS is a security risk. Use TLS or SSH instead.

### SSH

Harbor opens an SSH connection and forwards Docker API requests through it — no need to expose the Docker API port at all.

```
Type: SSH
Label: Kali Linux Server
SSH target: kali@192.168.200.50
SSH port: 22
Password: (enter password, or leave blank to use SSH key / agent)
```

**Requirements on the remote host:**

- Docker must be installed and running.
- The SSH user must be in the `docker` group (`sudo usermod -aG docker <user>`) or have passwordless sudo access.
- SSH must be reachable on the configured port.

**Key-based authentication** — leave the password field blank. Harbor reads `SSH_AUTH_SOCK` from its environment to find a running SSH agent. Make sure the agent has the correct key loaded before starting Harbor.

After filling in the form, click **Test connection** to verify the credentials and see the detected Docker Engine version.

---

## Alert setup

### Configuring thresholds

Open **Settings** in the sidebar. Four threshold sliders are grouped into two cards:

**System alert** (host OS):
- CPU load alert — 1-minute load average as % of CPU core count
- Memory used alert — host RAM used %

**Docker containers alert** (fleet aggregate):
- Total CPU alert — sum of CPU % across all running containers
- Total memory alert — aggregate container memory used %

Adjust the values and click **Save all settings**. Changes take effect immediately on the next polling tick.

### Webhook providers

| Provider | Webhook type to select | URL format |
|---|---|---|
| Slack | `Slack` | `https://hooks.slack.com/services/T.../B.../xxx` |
| Discord | `Discord` | `https://discord.com/api/webhooks/<id>/<token>` |
| Any other (Teams, Mattermost, Zapier, etc.) | `Generic JSON` | Your endpoint URL |

Paste the URL, select the type, and click **Send test** to verify delivery.

### SMTP email providers

| Provider | SMTP host | Port | Notes |
|---|---|---|---|
| Gmail | `smtp.gmail.com` | 587 | Requires an App Password (not your account password) |
| Outlook / Office 365 | `smtp.office365.com` | 587 | |
| SendGrid | `smtp.sendgrid.net` | 587 | Username: `apikey`, password: your API key |
| Mailgun | `smtp.mailgun.org` | 587 | |
| Brevo (Sendinblue) | `smtp-relay.brevo.com` | 587 | |
| Self-hosted / custom | your host | 587 (STARTTLS) or 465 (SSL) | |

Fill in the SMTP fields, then:
1. Click **Verify connection** to test the SMTP handshake without sending mail.
2. Click **Send test email** to deliver a real alert email to the configured recipient.

---

## Terminal usage

### Opening a terminal

There are two entry points:

1. **Container table** — click the green terminal icon (⬢) in the rightmost column of any **running** container row.
2. **Container detail panel** — click the **Terminal** button in the action bar at the top.

The terminal panel opens as a floating overlay in the bottom-right corner of the screen.

### Status bar

The title bar shows the container name and a status indicator:

| Indicator | Meaning |
|---|---|
| Spinning loader | Connecting to the container |
| Amber `Connecting…` | WebSocket opened, waiting for the exec session |
| Green `bash` or `sh` | Session is live; the detected shell is shown |
| Grey `Disconnected` | The process exited or the connection closed |
| Red error message | Something went wrong (e.g. container not running) |

### Keyboard shortcuts

The terminal is a fully functional PTY — all standard shell shortcuts work:

| Key | Action |
|---|---|
| `Ctrl+C` | Interrupt running process |
| `Ctrl+D` | Send EOF / exit shell |
| `Ctrl+L` | Clear screen |
| `Ctrl+A` / `Ctrl+E` | Jump to start / end of line |
| `Ctrl+R` | Reverse history search |
| `Tab` | Tab completion |
| `Ctrl+Z` | Suspend process (bg) |
| Arrow keys | Command history / cursor movement |

### Dragging

Click and hold the **grip icon** (⣿) or any part of the title bar and drag to reposition the panel. The panel is clamped to the viewport so it cannot be dragged off-screen. Dragging is disabled in fullscreen mode.

### Fullscreen

Click the **Maximize** (⬜) icon to expand the terminal to fill the entire viewport. Click **Minimize** (⧉) to return to the floating panel. The terminal re-fits its dimensions in both directions.

### Closing

Click the **✕** button in the title bar. The WebSocket connection and the PTY stream are closed immediately.

---

## API reference

All endpoints require a valid `harbor_session` cookie when `HARBOR_PASSWORD_HASH` is set. The `/api/health` endpoint is always public.

| Method | Path | Description | Auth required |
|---|---|---|---|
| `GET` | `/api/health` | Returns `{ ok: true }`. Used for uptime checks. | No |
| `POST` | `/api/login` | Body `{ password }` to log in; body `{ action: 'logout' }` to sign out. | No |
| `GET` | `/api/system` | Host OS info: hostname, CPU count, memory, load average, Docker version. | Yes |
| `POST` | `/api/containers` | List containers. Body: `{ all?: boolean, hostId: string }`. | Yes |
| `POST` | `/api/container-action` | Perform an action on a container. Body: `{ id, action: 'start'|'stop'|'restart'|'remove', hostId }`. | Yes |
| `POST` | `/api/container-inspect` | Full `docker inspect` output for one container. Body: `{ id, hostId }`. | Yes |
| `GET` | `/api/host-data` | Live polling bundle: containers, metric snapshots, system stats, and Docker events. Query: `?hostId=`. | Yes |
| `GET` | `/api/hosts` | List all configured hosts. | Yes |
| `POST` | `/api/hosts` | Host CRUD and ping. Body: `{ action: 'add'|'update'|'remove'|'ping', host?, id? }`. | Yes |
| `POST` | `/api/images` | List Docker images on a host. Body: `{ hostId }`. | Yes |
| `POST` | `/api/volumes` | List Docker volumes on a host. Body: `{ hostId }`. | Yes |
| `POST` | `/api/networks` | List Docker networks on a host. Body: `{ hostId }`. | Yes |
| `POST` | `/api/docker-logs` | Fetch the last N log lines for a container. Body: `{ id, tail?: number, hostId }`. | Yes |
| `GET` | `/api/logs-stream` | SSE live log stream. Query: `?id=&hostId=&tail=200`. Each event is a JSON-encoded log line string. Ends with a `done` event. | Yes |
| `GET` | `/api/docker-events` | Filtered Docker event stream (SSE). | Yes |
| `GET` | `/api/metrics` | Current resource stats for all running containers. Query: `?hostId=`. | Yes |
| `POST` | `/api/stacks` | List Docker Compose stacks and standalone containers. Body: `{ hostId }`. | Yes |
| `POST` | `/api/disk` | Disk usage or prune. Body: `{ hostId, action: 'df'|'prune', options?: PruneOptions }`. | Yes |
| `GET` | `/api/schedules` | List all scheduled restart jobs. | Yes |
| `POST` | `/api/schedules` | Schedule CRUD. Body: `{ action: 'add'|'toggle'|'remove', job?, id? }`. | Yes |
| `GET` | `/api/thresholds` | Load current threshold + notification settings. | Yes |
| `POST` | `/api/thresholds` | Save threshold + notification settings. Body: full `Thresholds` object. | Yes |
| `POST` | `/api/webhook-test` | Send a test payload to a webhook URL. Body: `{ url, type: 'slack'|'discord'|'generic' }`. | Yes |
| `POST` | `/api/email-test` | Verify SMTP connection or send a test email. Body: `{ smtp: SmtpConfig, mode: 'verify'|'send' }`. | Yes |
| `POST` | `/api/resource-limits` | Get/set container resource limits (CPU / memory). | Yes |
| `WS` | `/terminal` | WebSocket PTY session. Query: `?containerId=&hostId=&cols=&rows=`. Requires `harbor_session` cookie. | Yes |

---

## Security notes

1. **No authentication in dev mode** — if `HARBOR_PASSWORD_HASH` is not set, anyone who can reach the port has full Docker control. Set the variable before exposing Harbor on a network interface other than `127.0.0.1`.

2. **Session secret** — the default secret `harbor-dev-secret-change-me` is public knowledge. Any session cookie signed with this secret can be forged. Set `HARBOR_SESSION_SECRET` to a unique random value in production.

3. **TCP Docker API** — connecting to a remote Docker daemon over plain TCP (port 2375, no TLS) sends all commands in cleartext. Use SSH tunnelling or TLS instead.

4. **SSH credentials** — SSH passwords entered in the host form are stored in `hosts.json` in plaintext. If this is a concern, use key-based auth (leave the password field blank and ensure your SSH agent is running) and restrict read access to `hosts.json`.

5. **Volume prune** — the **Unused volumes** prune option is unchecked by default because it permanently destroys data not referenced by any container, which may include important persistent data stores. Enable it only when you have confirmed the volumes are disposable.

6. **Harbor runs with the Docker socket** — a compromised Harbor instance has the same access to the host as the Docker daemon itself. Run Harbor behind a reverse proxy with TLS and restrict access with firewall rules.

---

## Suggested features to implement

The following capabilities would significantly extend Harbor without conflicting with the existing design:

### High-value additions

- **Real-time push (SSE or WebSocket for the main data bus)** — replace the 1 s polling loop in `LiveDataProvider` with a persistent SSE or WebSocket connection. This would eliminate the latency band and reduce server load on deployments with many hosts.
- **Multi-host parallel overview** — the Overview currently shows one host at a time. A grid or table of all hosts at once — with their running/stopped counts and aggregate resource use — would let operators spot problems across the fleet at a glance.
- **Container resource limits editor** — the `/api/resource-limits` route already exists. A UI panel to view and update CPU shares, CPU quotas, and memory limits for running containers would complete the feature.
- **Docker image pull** — a form to pull a new image by name:tag on any configured host, with live progress streamed over SSE.
- **Container creation wizard** — a guided form to `docker run` a new container: image, name, port bindings, volume mounts, environment variables, restart policy, network.

### Observability

- **Per-container metric history** — currently only fleet totals are charted. Recording and charting CPU/memory per container over time would let users correlate a spike with a specific workload.
- **Container log search and download** — full-text search over historical logs (not just the last 200 lines), plus a button to download the full log file.
- **Alerting on container state changes** — fire a webhook/email when a specific container stops unexpectedly (exit code ≠ 0), not just when aggregate thresholds are crossed.
- **Health-check status display** — Docker health checks (`HEALTHCHECK` in Dockerfiles) already return a status and log; surfacing the last few health-check outputs in the detail panel would save a `docker inspect` trip.

### Operations

- **Compose file upload and deploy** — accept a `docker-compose.yml` upload and run `docker compose up -d` on the target host, with output streamed back.
- **Image cleanup policy** — a rule-based cleaner (e.g. "delete images older than 30 days with no running containers") with a dry-run preview before execution.
- **Scheduled image pulls** — extend the scheduler to also pull the latest image for a container before restarting it, enabling zero-config rolling updates.
- **Volume browser** — list files inside a named volume (by temporarily attaching a lightweight container), allowing operators to inspect or delete specific files without shell access.

### Authentication & multi-tenancy

- **Multiple users** — the current auth model is single-password. Adding named user accounts with per-user permissions (read-only vs admin) would suit teams.
- **OIDC / SSO** — integration with an identity provider (Authelia, Keycloak, GitHub OAuth) for organisations that already have centralised auth.
- **API tokens** — static bearer tokens for scripting and CI pipelines, independent of the browser session cookie.

### Infrastructure

- **TLS termination built-in** — an option to load a certificate and serve on HTTPS directly, without a separate reverse proxy.
- **Notifications on schedule execution** — the scheduler records `lastStatus` but does not send a webhook/email when a scheduled restart fails. Plumbing the notification stack into the scheduler would close that gap.
- **Persistent metric storage** — currently the resource history lives only in the browser's React state and is lost on refresh. Storing data points server-side (e.g. SQLite) would enable persistent 7-day charts and cross-session comparisons.

---

## License

This project does not currently include a license file. Add a `LICENSE` file to the repository root to declare the terms under which others may use, modify, and distribute the code.
