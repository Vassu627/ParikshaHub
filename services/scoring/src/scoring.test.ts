import test from "node:test";
import assert from "node:assert/strict";
import { scoreSheet } from "./scoring.js";

test("revised key: dropped question gives everyone +1", () => {
  const responses = { 1: "A", 2: "B" };
  const v1 = scoreSheet(responses, { answers: { "1": "A", "2": "C" }, dropped: [] });
  const v2 = scoreSheet(responses, { answers: { "1": "A", "2": "C" }, dropped: [2] });
  assert.equal(v2.raw - v1.raw, 1.25);
});