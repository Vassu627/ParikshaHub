import test from "node:test";
import assert from "node:assert/strict";
import { runAllocation, assertNoOverfill } from "./allocator.js";

const centres = [
  {
    id: "c1",
    districtId: "d1",
    shiftId: "s1",
    totalSeats: 2,
    groundFloorSeats: 1,
    scribeSeats: 1,
  },
];

test("allocation is deterministic", () => {
  const candidates = [
    {
      applicantId: "a2",
      appliedAt: "2026-01-02T00:00:00.000Z",
      districtPrefs: ["d1", "d2", "d3"] as [string, string, string],
      needsGroundFloor: false,
      needsScribe: false,
    },
    {
      applicantId: "a1",
      appliedAt: "2026-01-01T00:00:00.000Z",
      districtPrefs: ["d1", "d2", "d3"] as [string, string, string],
      needsGroundFloor: true,
      needsScribe: false,
    },
  ];
  const r1 = runAllocation(centres, candidates);
  const r2 = runAllocation(centres, candidates);
  assert.equal(r1.checksum, r2.checksum);
  assertNoOverfill(centres, r1.allocations);
  assert.equal(r1.allocations.find((a) => a.applicantId === "a1")?.seatType, "GROUND_FLOOR");
});