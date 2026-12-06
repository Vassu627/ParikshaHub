import amqp, { type Channel } from "amqplib";

type AmqpConnection = Awaited<ReturnType<typeof amqp.connect>>;
import { randomUUID } from "node:crypto";
import { EVENT_VERSION, type Envelope } from "./types.js";

const EXCHANGE = "pariksha.events";

export class EventBroker {
  private conn: AmqpConnection | null = null;
  private ch: Channel | null = null;

  constructor(private readonly url: string) {}

  async connect(): Promise<void> {
    this.conn = await amqp.connect(this.url);
    this.ch = await this.conn.createChannel();
    await this.ch.assertExchange(EXCHANGE, "topic", { durable: true });
  }

  async publish<T extends string, P>(
    routingKey: T,
    payload: P,
    correlationId: string
  ): Promise<Envelope<T, P>> {
    if (!this.ch) throw new Error("broker not connected");
    const envelope: Envelope<T, P> = {
      eventId: randomUUID(),
      type: routingKey,
      version: EVENT_VERSION,
      occurredAt: new Date().toISOString(),
      correlationId,
      payload,
    };
    this.ch.publish(
      EXCHANGE,
      routingKey,
      Buffer.from(JSON.stringify(envelope)),
      { persistent: true, messageId: envelope.eventId, headers: { version: EVENT_VERSION } }
    );
    return envelope;
  }

  async subscribe(
    pattern: string,
    handler: (envelope: Envelope<string, unknown>) => Promise<void>
  ): Promise<void> {
    if (!this.ch) throw new Error("broker not connected");
    const q = await this.ch.assertQueue("", { exclusive: true });
    await this.ch.bindQueue(q.queue, EXCHANGE, pattern);
    await this.ch.consume(q.queue, async (msg) => {
      if (!msg) return;
      try {
        const body = JSON.parse(msg.content.toString()) as Envelope<string, unknown>;
        await handler(body);
        this.ch!.ack(msg);
      } catch (e) {
        console.error("handler error", e);
        this.ch!.nack(msg, false, false);
      }
    });
  }

  async close(): Promise<void> {
    await this.ch?.close();
    await this.conn?.close();
  }
}

export const QUEUES = {
  admitCardsBulk: "jobs.admit-cards.bulk",
  admitCardsUrgent: "jobs.admit-cards.urgent",
  scoringRescore: "jobs.scoring.rescore",
  notifications: "jobs.notifications.send",
  dlq: "jobs.dlq",
} as const;

export async function assertJobQueue(ch: Channel, name: string): Promise<void> {
  // Keep queue args stable across services (RabbitMQ rejects re-declare with new args).
  await ch.assertQueue(name, { durable: true });
  await ch.assertQueue(QUEUES.dlq, { durable: true });
}