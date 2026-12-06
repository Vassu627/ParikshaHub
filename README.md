# ParikshaHub

Take-home implementation for **Algohire · Software Engineer (Full Stack)** — exam operations from application through results.

## One-command setup

Requires **Docker Desktop** running and Compose v2.

```bash
git clone <your-repo-url>
cd parikshahub
npm run up
```

This starts Postgres, Redis, RabbitMQ, all services, workers (admit-cards, scoring, notifications), payment/SMS/WhatsApp simulators, and the UI.

If you see `dockerDesktopLinuxEngine: The system cannot find the file specified`, start **Docker Desktop** and wait until the engine is running, then retry.

Host Postgres conflict: DB is exposed on **5433** by default (`POSTGRES_HOST_PORT`).

| URL | Purpose |
|-----|---------|
| http://localhost:5173 | React UI |
| http://localhost:3000 | API gateway (`/api/*`) |
| http://localhost:15672 | RabbitMQ management (`pariksha` / `pariksha`) |

### Public deployment

Deploy via [Render Blueprint](https://render.com) using `render.yaml` (wire managed Postgres, Redis, and RabbitMQ into the `parikshahub-data` env group).

**Live URL:** `https://<your-gateway>.onrender.com/health` — replace after deploy.

## Tests

```bash
npm install
npm run build
npm test
```

Strong-tier scenario batch (stack must be up):

```bash
npm run test:scenarios
```

## Scenario runner

With the stack running:

```bash
npm run scenario -- 1
npm run scenario -- list
npm run scenario -- all
```

Scenarios in the runner: **1, 2, 3, 4, 5, 7, 9, 10, 11, 12, 13, 16**.

Scenario **9** scale: `SCENARIO_9_COUNT=120` (default).

```bash
npm run scenario -- preflight
```

## Load test

```bash
TARGET=http://localhost:3000/health CONCURRENCY=100 DURATION_SEC=15 npm run load-test
```

## Scale / restart a worker

```bash
docker compose up -d --scale worker-admit-cards=3
docker compose stop scoring
```

Results remain readable from the results service when scoring is stopped (scenario 12).

## Documents

- [docs/solution.md](docs/solution.md) — requirements, architecture, scenario matrix
- [docs/events.md](docs/events.md) — events and queues
- [docs/openapi.yaml](docs/openapi.yaml) — HTTP API sketch
- [docs/operations.md](docs/operations.md) — admit release & result day numbers

## Live URL & video

_Add before submission: your Render gateway URL and a 3-minute walkthrough link._