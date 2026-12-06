/** Injectable clock for tests (publication minute, deadlines). */
let overrideMs: number | null = null;

export function setClock(isoOrMs: string | number): void {
  overrideMs = typeof isoOrMs === "number" ? isoOrMs : Date.parse(isoOrMs);
}

export function resetClock(): void {
  overrideMs = null;
}

export function now(): Date {
  return overrideMs !== null ? new Date(overrideMs) : new Date();
}

export function nowMs(): number {
  return now().getTime();
}