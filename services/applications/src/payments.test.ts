import test from "node:test";
import assert from "node:assert/strict";

/** Pure invariant checks for scenario 1 (duplicate callbacks). */
test("only one success charge per applicant intent", () => {
  type Intent = { status: string; callbacks: string[] };
  function applyCallback(intent: Intent, eventId: string): Intent {
    if (intent.callbacks.includes(eventId)) return intent;
    const callbacks = [...intent.callbacks, eventId];
    if (intent.status === "SUCCEEDED") return { ...intent, callbacks };
    return { status: "SUCCEEDED", callbacks };
  }
  let intent: Intent = { status: "PENDING", callbacks: [] };
  intent = applyCallback(intent, "evt-1");
  intent = applyCallback(intent, "evt-1");
  intent = applyCallback(intent, "evt-2");
  assert.equal(intent.status, "SUCCEEDED");
  assert.equal(intent.callbacks.length, 2);
});