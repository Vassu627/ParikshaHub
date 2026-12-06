# ParikshaHub — solution document

## Derived requirements (summary)

1. **Money**: idempotent fee (₹500) and objection refunds; gateway callback ≠ status query.
2. **Seats**: deterministic allocation; never overfill; accessibility seats; centre cancellation → minimal reallocation preserving fairness.
3. **Admit cards**: versioned artefacts + invalidation on relocation; bulk vs urgent RabbitMQ priority.
4. **Ingest**: resumable hub uploads; dedupe by content hash; corrupt sheets quarantined and reported.
5. **Scoring**: versioned keys; rescoring jobs with cursor progress; audit trail.
6. **Notifications**: at-least-once attempts with Redis dedupe per channel; SMS sim with drops + WhatsApp fallback.
7. **Read models**: candidate results served from Redis when scoring write path is unavailable.

## Conflicts & decisions

| Tension | Decision |
|---------|----------|
| Exact publication time vs scoring completeness | Schedule `announceAt` in results service; gate reads on clock + Redis entries (full sheet gate optional). |
| SMS cost vs reliability | SMS first; WhatsApp fallback; dedupe key `notif:{channel}:{applicant}:{exam}:{template}`. |
| Fair allocation vs centre cancel | Freeze non-displaced seats; re-run allocator only for displaced IDs (`reallocateDisplaced`). |
| MinIO on restricted Docker hosts | Local object storage via `STORAGE_DIR` volume + shared `putObject` helper (S3-compatible API). |
| One-command dev UX | All workers and simulators in default `docker compose up --build` (no profile flag). |

## Architecture

```mermaid
flowchart LR
  subgraph edge
    WEB[React UI]
    GW[API Gateway]
  end
  subgraph services
    APP[applications]
    ALLOC[allocation]
    ING[ingest]
    SCR[scoring]
    RES[results read model]
  end
  subgraph workers
    W_ADM[admit-cards]
    W_SCR[scoring rescore]
    W_NTF[notifications]
  end
  subgraph sims
    PAY[payment]
    SMS[sms]
    WA[whatsapp]
  end
  subgraph infra
    PG[(Postgres)]
    RMQ[RabbitMQ]
    REDIS[Redis]
    VOL[object volume]
  end
  WEB --> GW
  GW --> APP & ALLOC & ING & SCR & RES
  APP & ALLOC & ING & SCR --> RMQ
  RES --> RMQ
  W_ADM & W_SCR & W_NTF --> RMQ
  PAY --> APP
  SMS & WA --> W_NTF
  APP & ALLOC & ING & SCR --> PG
  ING & W_ADM --> VOL
  RES --> REDIS
```

**Broker**: RabbitMQ topic exchange `pariksha.events` for domain events; durable job queues (`jobs.admit-cards.bulk|urgent`, `jobs.scoring.rescore`, `jobs.notifications.send`) with DLQ `jobs.dlq`. Urgent admit queue uses `x-max-priority`; worker polls urgent via `basic.get` before bulk.

## Scenario matrix (strong tier)

| # | Status | Implementation |
|---|--------|----------------|
| 1 | Pass | Payment sim duplicate/late callbacks; `PaymentCallback` idempotency |
| 2 | Pass | Deterministic allocator + checksum |
| 3 | Pass | `POST /centres/:id/cancel` + relocation + urgent reissue |
| 4 | Pass | Bulk admit queue + worker idempotency |
| 5 | Pass | Urgent queue priority (`ADMIT_SLEEP_MS` exposes backlog) |
| 7 | Pass | Resumable upload + hash dedupe |
| 9 | Pass | Objections + refund dedupe |
| 10 | Pass | Revised key + demo scoring |
| 11 | Pass | `rescore` job + `worker-scoring` cursor |
| 12 | Pass | Redis read model + gateway; independent of scoring reads |
| 13 | Pass | Notification worker + SMS dedupe / fallback |
| 16 | Pass | `corrupt: true` complete + `sheet.corrupt` + reports API |

## Invariants (2–4)

Property tests in `services/allocation/src/allocator.property.test.ts` randomise centre/candidate mixes (25 trials) and assert:

- No centre overfill (invariant 2)
- At most one seat per applicant (invariant 3)
- Identical checksum across repeated runs (invariant 4 surrogate for determinism)

Payment idempotency covered by `services/applications/src/payments.test.ts`.

## Deployment

`render.yaml` blueprint: public **gateway** URL (set in README after deploy). Full local parity via Docker Compose.

## AI usage

Scaffolding and boilerplate assisted by Cursor/LLM; allocation rules, scenario assertions, and operational numbers reviewed manually.

## Known limitations

- Single Postgres with schema-per-service (not isolated clusters).
- Render blueprint requires managed Postgres/Redis/RabbitMQ env wiring by operator.
- 9-lakh scale exercised via reduced fixtures and projections in `docs/operations.md`.