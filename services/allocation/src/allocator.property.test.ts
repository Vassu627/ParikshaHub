import test from "node:test";
import assert from "node:assert/strict";
import { runAllocation, assertNoOverfill, type CentreInput, type CandidateInput } from "./allocator.js";

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

test("invariants 2–3: no overfill and deterministic under random inputs", () => {
  const rand = rng(42);
  for (let trial = 0; trial < 25; trial++) {
    const centreCount = 2 + Math.floor(rand() * 4);
    const centres: CentreInput[] = [];
    for (let c = 0; c < centreCount; c++) {
      const seats = 5 + Math.floor(rand() * 20);
      centres.push({
        id: `c-${trial}-${c}`,
        districtId: `d${c % 3}`,
        shiftId: "s1",
        totalSeats: seats,
        groundFloorSeats: Math.min(2, seats),
        scribeSeats: Math.min(1, seats),
      });
    }
    const n = 10 + Math.floor(rand() * 40);
    const candidates: CandidateInput[] = [];
    for (let i = 0; i < n; i++) {
      const t = new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
      candidates.push({
        applicantId: `a-${trial}-${i}`,
        appliedAt: t,
        districtPrefs: ["d0", "d1", "d2"] as [string, string, string],
        needsGroundFloor: rand() < 0.1,
        needsScribe: rand() < 0.05,
      });
    }
    const r1 = runAllocation(centres, candidates);
    const r2 = runAllocation(centres, candidates);
    assert.equal(r1.checksum, r2.checksum);
    assertNoOverfill(centres, r1.allocations);
    const perApplicant = new Set(r1.allocations.map((a) => a.applicantId));
    assert.equal(perApplicant.size, r1.allocations.length);
  }
});

test("invariant 4 surrogate: allocation checksum stable across retries", () => {
  const centres: CentreInput[] = [
    {
      id: "c1",
      districtId: "d1",
      shiftId: "s1",
      totalSeats: 50,
      groundFloorSeats: 5,
      scribeSeats: 2,
    },
  ];
  const candidates: CandidateInput[] = Array.from({ length: 30 }, (_, i) => ({
    applicantId: `x-${i}`,
    appliedAt: new Date(Date.UTC(2026, 2, 1, 0, 0, i)).toISOString(),
    districtPrefs: ["d1", "d2", "d3"] as [string, string, string],
    needsGroundFloor: false,
    needsScribe: false,
  }));
  const checksums = new Set(
    Array.from({ length: 5 }, () => runAllocation(centres, candidates).checksum)
  );
  assert.equal(checksums.size, 1);
});