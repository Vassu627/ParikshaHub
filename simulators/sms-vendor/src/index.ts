import express from "express";

const port = Number(process.env.PORT ?? 3102);
const dropRate = Number(process.env.SMS_DROP_RATE ?? 0.02);
let sentLastSecond = 0;
const deliveredIds = new Set<string>();

const app = express();
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true, service: "sms-sim" }));

app.post("/send", (req, res) => {
  const { messageId, to } = req.body as { messageId: string; to: string };
  sentLastSecond += 1;
  if (sentLastSecond > 100) {
    return res.status(429).json({ error: "rate_limited" });
  }
  const drop = hash(messageId) % 100 < dropRate * 100;
  if (drop) {
    return res.status(502).json({ error: "silently_dropped", messageId, to });
  }
  deliveredIds.add(messageId);
  res.json({ status: "SENT", messageId, to });
});

app.get("/stats", (_req, res) => res.json({ sent: deliveredIds.size }));

app.post("/stats/reset", (_req, res) => {
  deliveredIds.clear();
  res.json({ ok: true });
});

setInterval(() => {
  sentLastSecond = 0;
}, 1000);

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

app.listen(port, () => console.log(`sms-sim on ${port}`));