import { randomUUID } from "node:crypto";

export const CORRELATION_HEADER = "x-correlation-id";

export function correlationId(from?: string | null): string {
  return from && from.trim().length > 0 ? from.trim() : randomUUID();
}