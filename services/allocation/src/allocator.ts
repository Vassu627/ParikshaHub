import { createHash } from "node:crypto";

export type CentreInput = {
  id: string;
  districtId: string;
  shiftId: string;
  totalSeats: number;
  groundFloorSeats: number;
  scribeSeats: number;
};

export type CandidateInput = {
  applicantId: string;
  appliedAt: string;
  districtPrefs: [string, string, string];
  needsGroundFloor: boolean;
  needsScribe: boolean;
};

export type AllocationResult = {
  applicantId: string;
  centreId: string;
  seatType: "STANDARD" | "GROUND_FLOOR" | "SCRIBE";
};

type CentreState = CentreInput & {
  used: number;
  usedGround: number;
  usedScribe: number;
};

/** Deterministic: sort by application time, then id; district prefs in order. */
export function runAllocation(
  centres: CentreInput[],
  candidates: CandidateInput[]
): { allocations: AllocationResult[]; checksum: string; unallocated: string[] } {
  const sorted = [...candidates].sort((a, b) => {
    const t = a.appliedAt.localeCompare(b.appliedAt);
    if (t !== 0) return t;
    return a.applicantId.localeCompare(b.applicantId);
  });

  const byDistrictShift = new Map<string, CentreState[]>();
  for (const c of centres) {
    const key = `${c.districtId}:${c.shiftId}`;
    const list = byDistrictShift.get(key) ?? [];
    list.push({ ...c, used: 0, usedGround: 0, usedScribe: 0 });
    byDistrictShift.set(key, list);
  }
  for (const list of byDistrictShift.values()) {
    list.sort((a, b) => a.id.localeCompare(b.id));
  }

  const allocations: AllocationResult[] = [];
  const unallocated: string[] = [];

  for (const cand of sorted) {
    let placed = false;
    for (const districtId of cand.districtPrefs) {
      if (placed) break;
      for (const [key, list] of byDistrictShift) {
        if (!key.startsWith(`${districtId}:`)) continue;
        for (const centre of list) {
          if (centre.used >= centre.totalSeats) continue;

          let seatType: AllocationResult["seatType"] = "STANDARD";
          if (cand.needsScribe) {
            if (centre.usedScribe >= centre.scribeSeats) continue;
            seatType = "SCRIBE";
            centre.usedScribe += 1;
          } else if (cand.needsGroundFloor) {
            if (centre.usedGround >= centre.groundFloorSeats) continue;
            seatType = "GROUND_FLOOR";
            centre.usedGround += 1;
          }

          centre.used += 1;
          allocations.push({ applicantId: cand.applicantId, centreId: centre.id, seatType });
          placed = true;
          break;
        }
        if (placed) break;
      }
    }
    if (!placed) unallocated.push(cand.applicantId);
  }

  const checksum = createHash("sha256")
    .update(JSON.stringify(allocations))
    .digest("hex");

  return { allocations, checksum, unallocated };
}

export function assertNoOverfill(
  centres: CentreInput[],
  allocations: AllocationResult[]
): void {
  const counts = new Map<string, number>();
  for (const a of allocations) {
    counts.set(a.centreId, (counts.get(a.centreId) ?? 0) + 1);
  }
  for (const c of centres) {
    const n = counts.get(c.id) ?? 0;
    if (n > c.totalSeats) {
      throw new Error(`centre ${c.id} overfilled: ${n}/${c.totalSeats}`);
    }
  }
}