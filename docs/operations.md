# Operations

## Local Compose topology

| Tier | Components |
|------|------------|
| Stateless | gateway, applications, allocation, ingest, scoring, results, workers, simulators |
| Stateful | Postgres (5433→5432), Redis, RabbitMQ, `objectdata` volume |

Scale workers: `docker compose up -d --scale worker-admit-cards=10 --scale worker-scoring=4`.

## Admit card release — numbers

Assumptions: **9,00,000** cards, **~120 KB** PDF each, object store on NVMe-backed volume, **2 vCPU** per admit worker, `ADMIT_SLEEP_MS=0` in production.

| Workers | Cards/min/worker (measured ~28 @100ms artif. delay locally) | Wall time |
|---------|----------------------------------------------------------------|-----------|
| 10 | ~1,700 | **~8.8 h** |
| 25 | ~4,250 | **~3.5 h** |
| 40 | ~6,800 | **~2.2 h** |

RabbitMQ `jobs.admit-cards.bulk` depth alert: **> 50,000** for 15 minutes → scale workers +2.

Urgent queue SLA: **p95 < 90 s** during release weekend (monitor `jobs.admit-cards.urgent` age).

## Result day — numbers

Assumptions: **9,00,000** lookups in first **2 h**, read model in Redis (1 key/candidate ≈ 200 B → **~180 MB** working set).

| Stage | Target |
|-------|--------|
| Publication gate | `announceAt` enforced in results service only |
| Peak RPS | **1,250 RPS** sustained on `GET /results/:examId/candidates/:id` |
| Gateway replicas | **6** × 2 vCPU (20k RPS egress bound) |
| Redis | 1 primary + 1 replica, **99.9%** cache hit after warm |
| Scoring service down | Reads succeed from Redis; writes queue in Rabbit until workers return |

Breaks first without cache: Postgres connection pool on scoring write path (mitigation: keep reads on results only).

## Monitoring

- Queue depth: admit bulk/urgent, rescoring, notifications
- Payment intents **PENDING > 10 min**
- DLQ rate **> 0.1%** of acked messages
- SMS sim 502 rate → trigger WhatsApp fallback ratio alert

## Cost sketch (monthly, cloud exam window)

| Component | USD (order of magnitude) |
|-----------|--------------------------|
| 6× gateway/app nodes | 240 |
| Managed Postgres (HA) | 180 |
| RabbitMQ + Redis | 90 |
| Object storage + egress (1 TB sheets + cards) | 120–350 |
| SMS / WhatsApp (9L × ₹0.20 equiv.) | burst ~18k INR in sim |