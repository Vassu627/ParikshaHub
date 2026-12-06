# Events & queues

## Topic exchange

- **Name**: `pariksha.events` (topic, durable)

| Routing key | Version | Producer | Consumers | Payload |
|-------------|---------|----------|-----------|---------|
| `payment.succeeded` | 1 | applications | (allocation trigger — future) | applicantId, gatewayPaymentId, amountPaise, idempotencyKey |
| `allocation.completed` | 1 | allocation | — | runId, examId, allocatedCount, checksum |
| `sheet.uploaded` | 1 | ingest | scoring (future) | sheetId, objectKey, contentHash, batchId, districtHub |
| `answer_key.revised` | 1 | scoring | audit, workers | examId, shiftId, keyVersion, reason |

Envelope: `eventId`, `type`, `version`, `occurredAt`, `correlationId`, `payload`.

**Retry**: consumer nack without requeue → manual DLQ policy (to be tightened).

## Job queues

| Queue | Producer | Worker | Priority |
|-------|----------|--------|----------|
| `jobs.admit-cards.bulk` | allocation | worker-admit-cards | low |
| `jobs.admit-cards.urgent` | allocation (future) | worker-admit-cards | high (second consumer binding) |
| `jobs.scoring.rescore` | scoring | worker-scoring | normal |
| `jobs.dlq` | — | ops | — |

Messages are JSON; workers must be idempotent.