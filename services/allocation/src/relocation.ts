import type { AllocationResult, CandidateInput, CentreInput } from "./allocator.js";
import { runAllocation } from "./allocator.js";

/** Re-seat only displaced candidates; keep everyone else fixed (scenario 3). */
export function reallocateDisplaced(
  centres: CentreInput[],
  allCandidates: CandidateInput[],
  displacedIds: Set<string>,
  fixedAllocations: AllocationResult[]
): { allocations: AllocationResult[]; unallocated: string[] } {
  const activeCentres = centres.filter((c) => c.totalSeats > 0);
  const displaced = allCandidates.filter((c) => displacedIds.has(c.applicantId));
  const byCentre = new Map<string, number>();
  for (const a of fixedAllocations) {
    byCentre.set(a.centreId, (byCentre.get(a.centreId) ?? 0) + 1);
  }

  const centresWithRemainder = activeCentres.map((c) => ({
    ...c,
    totalSeats: Math.max(0, c.totalSeats - (byCentre.get(c.id) ?? 0)),
    groundFloorSeats: Math.max(
      0,
      c.groundFloorSeats -
        fixedAllocations.filter(
          (a) => a.centreId === c.id && a.seatType === "GROUND_FLOOR"
        ).length
    ),
    scribeSeats: Math.max(
      0,
      c.scribeSeats -
        fixedAllocations.filter((a) => a.centreId === c.id && a.seatType === "SCRIBE").length
    ),
  }));

  const { allocations: moved, unallocated } = runAllocation(centresWithRemainder, displaced);
  return { allocations: [...fixedAllocations, ...moved], unallocated };
}