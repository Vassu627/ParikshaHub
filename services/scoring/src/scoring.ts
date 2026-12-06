export type KeyDef = {
  answers: Record<string, string | string[]>;
  dropped: number[];
};

export function scoreSheet(
  responses: Record<number, string | null>,
  key: KeyDef
): { raw: number; wrongCount: number } {
  let raw = 0;
  let wrongCount = 0;
  const dropped = new Set(key.dropped);
  for (let q = 1; q <= 150; q++) {
    if (dropped.has(q)) {
      raw += 1;
      continue;
    }
    const ans = key.answers[String(q)];
    if (!ans) continue;
    const response = responses[q] ?? null;
    if (!response) continue;
    const acceptable = Array.isArray(ans) ? ans : [ans];
    if (acceptable.includes(response)) raw += 1;
    else {
      raw -= 0.25;
      wrongCount += 1;
    }
  }
  return { raw, wrongCount };
}

export function normalise(
  raw: number,
  shiftMean: number,
  shiftStd: number,
  overallMean: number,
  overallStd: number
): number {
  if (shiftStd === 0) return Number(overallMean.toFixed(2));
  const v = ((raw - shiftMean) / shiftStd) * overallStd + overallMean;
  return Number(v.toFixed(2));
}