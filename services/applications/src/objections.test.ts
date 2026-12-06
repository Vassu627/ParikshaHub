import test from "node:test";
import assert from "node:assert/strict";

test("refund callbacks apply at most once", () => {
  type Refund = { status: string; events: string[] };
  function apply(r: Refund, eventId: string): Refund {
    if (r.events.includes(eventId)) return r;
    const events = [...r.events, eventId];
    if (r.status === "COMPLETED") return { ...r, events };
    return { status: "COMPLETED", events };
  }
  let r: Refund = { status: "PENDING", events: [] };
  r = apply(r, "e1");
  r = apply(r, "e1");
  r = apply(r, "e2");
  assert.equal(r.status, "COMPLETED");
  assert.equal(r.events.length, 2);
});