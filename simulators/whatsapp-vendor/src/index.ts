import express from "express";

const port = Number(process.env.PORT ?? 3103);
const deliveredIds = new Set<string>();
const app = express();
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true, service: "whatsapp-sim" }));

app.post("/send", (req, res) => {
  const { messageId, to } = req.body as { messageId: string; to: string };
  deliveredIds.add(messageId);
  res.json({ status: "DELIVERED", messageId, to, receiptLate: true });
});

app.get("/stats", (_req, res) => res.json({ sent: deliveredIds.size }));

app.post("/stats/reset", (_req, res) => {
  deliveredIds.clear();
  res.json({ ok: true });
});

app.listen(port, () => console.log(`whatsapp-sim on ${port}`));