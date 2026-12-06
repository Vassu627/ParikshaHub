const base = process.env.GATEWAY_URL ?? "http://localhost:3000";
const paySim = process.env.PAYMENT_SIM_URL ?? "http://localhost:3101";
const ingest = process.env.INGEST_URL ?? "http://localhost:3003";
const allocation = process.env.ALLOCATION_URL ?? "http://localhost:3002";
const apps = process.env.APPLICATIONS_URL ?? "http://localhost:3001";
const scoring = process.env.SCORING_URL ?? "http://localhost:3004";
const results = process.env.RESULTS_URL ?? "http://localhost:3005";
const smsSim = process.env.SMS_SIM_URL ?? "http://localhost:3102";
const waSim = process.env.WHATSAPP_SIM_URL ?? "http://localhost:3103";

const scenario = process.argv[2] ?? "list";
const seed = process.argv[3] ?? process.env.SEED ?? "42";

const STACK_HINT =
  "Start the platform first: open Docker Desktop, then run `docker compose up --build` from the repo root and wait until applications, allocation, ingest, and scoring are up (or hit http://localhost:3000/health).";

async function main() {
  switch (scenario) {
    case "preflight": {
      const scope = process.argv[3];
      if (scope === "minimal") {
        await preflight(["applications", "payment-sim"]);
      } else if (scope === "core") {
        await preflight(["applications", "payment-sim", "allocation", "scoring", "gateway"]);
      } else {
        await preflight();
      }
      break;
    }
    case "1":
      await preflight(["applications", "payment-sim"]);
      await scenario1();
      break;
    case "2":
      await preflight(["allocation"]);
      await scenario2();
      break;
    case "3":
      await preflight(["allocation"]);
      await scenario3();
      break;
    case "4":
      await preflight(["allocation"]);
      await scenario4();
      break;
    case "5":
      await preflight(["allocation"]);
      await scenario5();
      break;
    case "7":
      await preflight(["ingest"]);
      await scenario7();
      break;
    case "9":
      await preflight(["applications", "payment-sim"]);
      await scenario9();
      break;
    case "10":
      await preflight(["scoring"]);
      await scenario10();
      break;
    case "11":
      await preflight(["scoring"]);
      await scenario11();
      break;
    case "12":
      await preflight(["scoring", "results", "gateway"]);
      await scenario12();
      break;
    case "13":
      await preflight(["results", "sms-sim", "whatsapp-sim"]);
      await scenario13();
      break;
    case "16":
      await preflight(["ingest"]);
      await scenario16();
      break;
    case "all":
      await preflight();
      await runScenarioBatch();
      console.log("all scenarios PASS");
      return;
    case "list":
      console.log("scenarios: 1, 2, 3, 4, 5, 7, 9, 10, 11, 12, 13, 16  (seed arg optional)");
      console.log("scenario 9: SCENARIO_9_COUNT (default 120)");
      console.log("all — run full strong-tier batch");
      console.log("preflight        — all services");
      console.log("preflight minimal — applications + payment-sim (1, 9)");
      console.log("preflight core    — no ingest (1, 2, 9, 10, 11, 12, 13)");
      break;
    default:
      throw new Error(`unknown scenario ${scenario}`);
  }
}

async function runScenarioBatch() {
  const steps: Array<[string, () => Promise<void>]> = [
    ["1", scenario1],
    ["2", scenario2],
    ["3", scenario3],
    ["4", scenario4],
    ["5", scenario5],
    ["7", scenario7],
    ["9", scenario9],
    ["10", scenario10],
    ["11", scenario11],
    ["12", scenario12],
    ["13", scenario13],
    ["16", scenario16],
  ];
  for (const [name, fn] of steps) {
    console.log(`--- scenario ${name} ---`);
    await fn();
  }
}

async function scenario3() {
  const examId = `exam-cancel-${seed}-${Date.now()}`;
  const centreA = `c-s3-a-${examId}`;
  const centreB = `c-s3-b-${examId}`;
  await json(`${allocation}/centres/seed`, {
    method: "POST",
    body: JSON.stringify({
      centres: [
        {
          id: centreA,
          examId,
          districtId: "d1",
          shiftId: "s1",
          totalSeats: 30,
          groundFloorSeats: 3,
          scribeSeats: 1,
        },
        {
          id: centreB,
          examId,
          districtId: "d1",
          shiftId: "s1",
          totalSeats: 30,
          groundFloorSeats: 3,
          scribeSeats: 1,
        },
      ],
    }),
  });
  for (let i = 0; i < 25; i++) {
    await json(`${allocation}/candidates`, {
      method: "POST",
      body: JSON.stringify({
        applicantId: `cancel-${examId}-${i}`,
        examId,
        appliedAt: new Date(Date.UTC(2026, 0, 10, 0, 0, i)).toISOString(),
        districtPrefs: ["d1", "d2", "d3"],
      }),
    });
  }
  const run = await json(`${allocation}/allocation/run`, {
    method: "POST",
    body: JSON.stringify({ examId }),
  });
  const atA = run.allocations.find((a: { centreId: string }) => a.centreId === centreA);
  if (!atA) throw new Error("no candidate at centre A before cancel");
  const victim = atA.applicantId as string;
  await json(`${allocation}/centres/${centreA}/cancel`, { method: "POST", body: "{}" });
  const after = await json(`${allocation}/allocations/${victim}`);
  if (after.centreId === centreA) throw new Error("displaced candidate still at cancelled centre");
  if (after.centreId !== centreB) throw new Error("expected relocation to surviving centre");
  await json(`${allocation}/admit-cards/urgent`, {
    method: "POST",
    body: JSON.stringify({ applicantId: victim }),
  });
  const cardDeadline = Date.now() + 20_000;
  let cardReady = false;
  while (Date.now() < cardDeadline) {
    const card = await json(`${allocation}/admit-cards/${victim}/status`);
    if (card.status === "READY") {
      cardReady = true;
      break;
    }
    await sleep(400);
  }
  if (!cardReady) throw new Error("expected reissued admit card after cancel");
  console.log("scenario 3 PASS", { movedTo: after.centreId });
}

async function scenario5() {
  const examId = `exam-urgent-${seed}`;
  await json(`${allocation}/centres/seed`, {
    method: "POST",
    body: JSON.stringify({
      centres: [
        {
          id: "c-s5-1",
          examId,
          districtId: "d1",
          shiftId: "s1",
          totalSeats: 50,
          groundFloorSeats: 5,
          scribeSeats: 2,
        },
      ],
    }),
  });
  const n = 40;
  for (let i = 0; i < n; i++) {
    await json(`${allocation}/candidates`, {
      method: "POST",
      body: JSON.stringify({
        applicantId: `urgent-${seed}-${i}`,
        examId,
        appliedAt: new Date(Date.UTC(2026, 0, 15, 0, 0, i)).toISOString(),
        districtPrefs: ["d1", "d2", "d3"],
      }),
    });
  }
  await json(`${allocation}/allocation/run`, { method: "POST", body: JSON.stringify({ examId }) });
  await json(`${allocation}/admit-cards/bulk`, { method: "POST", body: JSON.stringify({ examId }) });
  const jump = `urgent-${seed}-${n - 1}`;
  const tail = `urgent-${seed}-${n - 2}`;
  await json(`${allocation}/admit-cards/urgent`, {
    method: "POST",
    body: JSON.stringify({ applicantId: jump }),
  });
  const deadline = Date.now() + 15_000;
  let jumpReady = false;
  let tailStillQueued = false;
  while (Date.now() < deadline) {
    const stJump = await json(`${allocation}/admit-cards/${jump}/status`);
    if (stJump.status === "READY") {
      jumpReady = true;
      const stTail = await json(`${allocation}/admit-cards/${tail}/status`);
      if (stTail.status !== "READY") tailStillQueued = true;
      break;
    }
    await sleep(200);
  }
  if (!jumpReady) throw new Error("urgent card not ready in time");
  if (!tailStillQueued) throw new Error("urgent should finish ahead of bulk tail");
  console.log("scenario 5 PASS");
}

async function scenario11() {
  const examId = `exam-rescore-${seed}`;
  const sheets = Array.from({ length: 8 }, (_, i) => `sheet-rs-${seed}-${i}`);
  const job = await json(`${scoring}/rescore/start`, {
    method: "POST",
    body: JSON.stringify({ examId, keyVersion: 1, sheetIds: sheets }),
  });
  const deadline = Date.now() + 30_000;
  let completed = false;
  while (Date.now() < deadline) {
    const st = await json(`${scoring}/rescore/${job.id}`);
    if (st.status === "COMPLETED") {
      completed = true;
      break;
    }
    await sleep(400);
  }
  if (!completed) throw new Error("rescore job did not complete");
  console.log("scenario 11 PASS", { jobId: job.id, total: sheets.length });
}

async function scenario12() {
  const examId = `exam-read-${seed}`;
  const applicantId = `cand-read-${seed}`;
  const announceAt = new Date(Date.UTC(2026, 3, 1, 10, 0, 0)).toISOString();
  await json(`${scoring}/results/publish-readmodel`, {
    method: "POST",
    body: JSON.stringify({
      examId,
      announceAt,
      entries: [{ applicantId, marks: 88, rank: 1, revision: 1 }],
    }),
  });
  await json(`${results}/internal/clock`, {
    method: "POST",
    body: JSON.stringify({ iso: new Date(Date.UTC(2026, 3, 1, 12, 0, 0)).toISOString() }),
  });
  const viaGateway = await json(
    `${base}/api/results/results/${examId}/candidates/${applicantId}`
  );
  if (viaGateway.marks !== 88) throw new Error("read model mismatch via gateway");
  const direct = await json(`${results}/results/${examId}/candidates/${applicantId}`);
  if (direct.marks !== 88) throw new Error("read model mismatch direct");
  const scoringDown = await fetch(`${scoring}/health`, { signal: AbortSignal.timeout(1500) }).catch(() => null);
  if (scoringDown?.ok) {
    const still = await json(`${results}/results/${examId}/candidates/${applicantId}`);
    if (still.marks !== 88) throw new Error("read model should not depend on scoring liveness");
  }
  console.log("scenario 12 PASS");
}

async function scenario13() {
  await sleep(2000);
  const examId = `exam-notify-${seed}-${Date.now()}`;
  const ids = [`n-${seed}-1`, `n-${seed}-2`, `n-${seed}-3`];
  const queued = await json(`${results}/internal/notify-batch`, {
    method: "POST",
    body: JSON.stringify({ examId, applicantIds: ids }),
  });
  if (queued.queued !== ids.length) throw new Error("notify-batch did not queue all ids");

  const notifyDeadline = Date.now() + 30_000;
  let dedupeKeys = 0;
  while (Date.now() < notifyDeadline) {
    dedupeKeys = await countRedisKeys(`notif:sms:*:${examId}:result_published`);
    if (dedupeKeys >= ids.length) break;
    await sleep(500);
  }
  if (dedupeKeys < ids.length) {
    throw new Error(`expected redis dedupe keys for deliveries, got ${dedupeKeys}`);
  }

  const keysAfterFirst = dedupeKeys;
  await json(`${results}/internal/notify-batch`, {
    method: "POST",
    body: JSON.stringify({ examId, applicantIds: ids }),
  });
  await sleep(2000);
  const keysAfterSecond = await countRedisKeys(`notif:sms:*:${examId}:result_published`);
  if (keysAfterSecond > keysAfterFirst) {
    throw new Error("duplicate notifications across retry batch");
  }
  console.log("scenario 13 PASS", { dedupeKeys: keysAfterFirst });
}

async function countRedisKeys(pattern: string) {
  const { execSync } = await import("node:child_process");
  try {
    const out = execSync(`docker exec algohire-redis-1 redis-cli KEYS "${pattern}"`, {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    });
    const lines = out.trim().split("\n").filter(Boolean);
    return lines.length;
  } catch {
    return 0;
  }
}

async function scenario16() {
  const batchId = `batch-bad-${seed}`;
  const sheetId = `sheet-bad-${seed}`;
  const s1 = await json(`${ingest}/uploads/start`, {
    method: "POST",
    body: JSON.stringify({ batchId, sheetId, districtHub: "hub-bad", totalBytes: 100 }),
  });
  const corrupt = await json(`${ingest}/uploads/${s1.session.id}/complete`, {
    method: "POST",
    body: JSON.stringify({ corrupt: true }),
  });
  if (!corrupt.corrupt) throw new Error("expected corrupt flag");
  const reports = await json(`${ingest}/reports/corrupt`);
  const found = reports.some((r: { sheetId: string }) => r.sheetId === sheetId);
  if (!found) throw new Error("corrupt report not listed");
  console.log("scenario 16 PASS", { sheetId });
}

async function scenario1() {
  const applicant = await json(`${apps}/applicants`, {
    method: "POST",
    body: JSON.stringify({
      examId: "exam-demo",
      fullName: "Scenario One",
      dob: "1998-05-01",
    }),
  });
  const key = `pay-${seed}-${Date.now()}`;
  const intent = await json(`${apps}/payments/initiate`, {
    method: "POST",
    body: JSON.stringify({ applicantId: applicant.id, idempotencyKey: key }),
  });
  await fetch(`${apps}/payments/start-gateway`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      paymentIntentId: intent.id,
      idempotencyKey: key,
      mode: "timeout-then-duplicate-callback",
    }),
  });
  await sleep(2500);
  const payments = await json(`${apps}/payments/by-applicant/${applicant.id}`);
  const succeeded = payments.filter((p: { status: string }) => p.status === "SUCCEEDED");
  if (succeeded.length !== 1) throw new Error(`expected 1 success, got ${succeeded.length}`);
  console.log("scenario 1 PASS");
}

async function scenario2() {
  const examId = `exam-alloc-${seed}`;
  await json(`${allocation}/centres/seed`, {
    method: "POST",
    body: JSON.stringify({
      centres: [
        {
          id: "c-s2-1",
          examId,
          districtId: "d1",
          shiftId: "s1",
          totalSeats: 100,
          groundFloorSeats: 10,
          scribeSeats: 5,
        },
      ],
    }),
  });
  const candidates = Array.from({ length: 150 }, (_, i) => ({
    applicantId: `cand-${seed}-${i}`,
    examId,
    appliedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
    districtPrefs: ["d1", "d2", "d3"],
    needsGroundFloor: i < 8,
    needsScribe: i >= 8 && i < 12,
  }));
  for (const c of candidates) {
    await json(`${allocation}/candidates`, { method: "POST", body: JSON.stringify(c) });
  }
  const r1 = await json(`${allocation}/allocation/run`, {
    method: "POST",
    body: JSON.stringify({ examId }),
  });
  const r2 = await json(`${allocation}/allocation/run`, {
    method: "POST",
    body: JSON.stringify({ examId }),
  });
  if (r1.checksum !== r2.checksum) throw new Error("allocation not deterministic");
  console.log("scenario 2 PASS", { allocated: r1.allocations.length });
}

async function scenario4() {
  const examId = `exam-admit-${seed}`;
  await json(`${allocation}/centres/seed`, {
    method: "POST",
    body: JSON.stringify({
      centres: [
        {
          id: "c-s4-1",
          examId,
          districtId: "d1",
          shiftId: "s1",
          totalSeats: 50,
          groundFloorSeats: 5,
          scribeSeats: 2,
        },
      ],
    }),
  });
  for (let i = 0; i < 20; i++) {
    await json(`${allocation}/candidates`, {
      method: "POST",
      body: JSON.stringify({
        applicantId: `admit-${seed}-${i}`,
        examId,
        appliedAt: new Date(Date.UTC(2026, 1, 1, 0, 0, i)).toISOString(),
        districtPrefs: ["d1", "d2", "d3"],
      }),
    });
  }
  await json(`${allocation}/allocation/run`, { method: "POST", body: JSON.stringify({ examId }) });
  await json(`${allocation}/admit-cards/bulk`, { method: "POST", body: JSON.stringify({ examId }) });
  await sleep(5000);
  let ready = 0;
  for (let i = 0; i < 20; i++) {
    const st = await json(`${allocation}/admit-cards/admit-${seed}-${i}/status`);
    if (st.status === "READY") ready += 1;
  }
  if (ready < 15) throw new Error(`expected most cards ready, got ${ready}/20`);
  console.log("scenario 4 PASS", { ready });
}

async function scenario7() {
  const batchId = `batch-${seed}`;
  const sheetId = `sheet-${seed}`;
  const content = Buffer.from(`sheet-data-${seed}`);
  const b64 = content.toString("base64");

  const s1 = await json(`${ingest}/uploads/start`, {
    method: "POST",
    body: JSON.stringify({ batchId, sheetId, districtHub: "hub-1", totalBytes: content.length }),
  });
  await fetch(`${ingest}/uploads/${s1.session.id}/chunk`, {
    method: "PUT",
    headers: { "content-type": "application/octet-stream" },
    body: content.subarray(0, 10),
  });
  const done = await json(`${ingest}/uploads/${s1.session.id}/complete`, {
    method: "POST",
    body: JSON.stringify({ contentBase64: b64 }),
  });
  const dup = await json(`${ingest}/uploads/start`, {
    method: "POST",
    body: JSON.stringify({ batchId, sheetId: `${sheetId}-dup`, districtHub: "hub-2", totalBytes: content.length }),
  });
  const dupDone = await json(`${ingest}/uploads/${dup.session.id}/complete`, {
    method: "POST",
    body: JSON.stringify({ contentBase64: b64 }),
  });
  if (!dupDone.duplicate) throw new Error("expected duplicate batch detection");
  console.log("scenario 7 PASS", { sheetId: done.sheet?.sheetId });
}

async function scenario9() {
  const examId = `exam-obj-${seed}-${Date.now()}`;
  const count = Number(process.env.SCENARIO_9_COUNT ?? 120);
  const applicant = await json(`${apps}/applicants`, {
    method: "POST",
    body: JSON.stringify({
      examId,
      fullName: "Scenario Nine",
      dob: "1997-03-15",
    }),
  });

  const filed: Array<{ objection: { id: string; questionNumber: number }; paymentIntent: { id: string; idempotencyKey: string } }> = [];

  for (let i = 0; i < count; i++) {
    const row = await json(`${apps}/objections/file`, {
      method: "POST",
      body: JSON.stringify({
        applicantId: applicant.id,
        examId,
        questionNumber: i + 1,
        idempotencyKey: `obj-${examId}-${i}`,
      }),
    });
    filed.push(row);
    await fetch(`${apps}/payments/start-gateway`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        paymentIntentId: row.paymentIntent.id,
        idempotencyKey: row.paymentIntent.idempotencyKey,
      }),
    });
    if (count <= 60) await sleep(120);
    else if (i > 0 && i % 50 === 0) await sleep(500);
  }

  const payDeadline = Date.now() + Math.max(15_000, count * 120);
  while (Date.now() < payDeadline) {
    const mid = await json(`${apps}/objections/stats/${examId}`);
    if (mid.paid === count) break;
    await sleep(500);
  }

  const toAdjudicate = filed.map((row, i) => ({
    objectionId: row.objection.id,
    upheld: i % 3 === 0,
  }));
  const upheldCount = toAdjudicate.filter((x) => x.upheld).length;

  await json(`${apps}/objections/adjudicate`, {
    method: "POST",
    body: JSON.stringify({ items: toAdjudicate }),
  });

  await sleep(1500);

  const stats = await json(`${apps}/objections/stats/${examId}`);
  if (stats.paid !== count) {
    throw new Error(`expected ${count} paid objections, got ${stats.paid} (set SCENARIO_9_COUNT or wait for payments)`);
  }
  if (stats.upheld !== upheldCount) {
    throw new Error(`expected ${upheldCount} upheld, got ${stats.upheld}`);
  }
  if (stats.refundsCompleted !== upheldCount) {
    throw new Error(
      `expected ${upheldCount} refunds, got ${stats.refundsCompleted} (invariant: refund exactly once)`
    );
  }

  console.log("scenario 9 PASS", { count, upheldCount, refundsCompleted: stats.refundsCompleted });
}

async function scenario10() {
  const examId = `exam-score-${seed}-${Date.now()}`;
  await json(`${scoring}/keys`, {
    method: "POST",
    body: JSON.stringify({
      examId,
      shiftId: "s1",
      version: 1,
      answers: { "1": "A", "2": "B", "3": "C" },
      dropped: [],
    }),
  });
  await json(`${scoring}/score/demo`, {
    method: "POST",
    body: JSON.stringify({
      sheetId: `sh-${seed}`,
      objectKey: `obj/${seed}`,
      keyVersion: 1,
      examId,
      shiftId: "s1",
      responses: { 1: "A", 2: "X", 3: "C" },
    }),
  });
  const before = await json(`${scoring}/score/demo`, {
    method: "POST",
    body: JSON.stringify({
      sheetId: `sh-${seed}`,
      objectKey: `obj/${seed}`,
      keyVersion: 1,
      examId,
      shiftId: "s1",
      responses: { 1: "A", 2: "X", 3: "C" },
    }),
  });
  await json(`${scoring}/keys/revise`, {
    method: "POST",
    body: JSON.stringify({
      examId,
      shiftId: "s1",
      version: 2,
      answers: { "1": "A", "2": "B", "3": "C" },
      dropped: [2],
      reason: "revised after objections",
    }),
  });
  const after = await json(`${scoring}/score/demo`, {
    method: "POST",
    body: JSON.stringify({
      sheetId: `sh-${seed}`,
      objectKey: `obj/${seed}`,
      keyVersion: 2,
      examId,
      shiftId: "s1",
      responses: { 1: "A", 2: "X", 3: "C" },
    }),
  });
  if (after.rawMarks <= before.rawMarks) throw new Error("expected marks to increase after drop");
  console.log("scenario 10 PASS", { before: before.rawMarks, after: after.rawMarks });
}

const healthTargets: Record<string, string> = {
  applications: `${apps}/health`,
  allocation: `${allocation}/health`,
  ingest: `${ingest}/health`,
  scoring: `${scoring}/health`,
  results: `${results}/health`,
  gateway: `${base}/health`,
  "payment-sim": `${paySim}/health`,
  "sms-sim": `${smsSim}/health`,
  "whatsapp-sim": `${process.env.WHATSAPP_SIM_URL ?? "http://localhost:3103"}/health`,
};

async function preflight(only?: string[]) {
  const names = only ?? Object.keys(healthTargets);
  const down: string[] = [];
  for (const name of names) {
    const url = healthTargets[name];
    if (!url) continue;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) down.push(`${name} (${url} -> ${res.status})`);
      else console.log(`ok  ${name}`);
    } catch {
      down.push(`${name} (${url})`);
    }
  }
  if (down.length > 0) {
    console.error("Services not reachable:\n  " + down.join("\n  "));
    console.error(STACK_HINT);
    process.exit(1);
  }
}

async function json(url: string, init?: RequestInit) {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.cause && typeof err.cause === "object" && "code" in err.cause && err.cause.code === "ECONNREFUSED") {
      console.error(`Connection refused: ${url}`);
      console.error(STACK_HINT);
    }
    throw e;
  }
  if (!res.ok) throw new Error(`${url} -> ${res.status} ${await res.text()}`);
  return res.json();
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

main().catch((e) => {
  console.error("FAIL", e);
  process.exit(1);
});