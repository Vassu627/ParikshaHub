import express from "express";
import { createProxyMiddleware } from "http-proxy-middleware";

const port = Number(process.env.PORT ?? 3000);
const app = express();

app.get("/health", (_req, res) => res.json({ ok: true, service: "gateway" }));

const routes: Record<string, string> = {
  "/api/applications": process.env.APPLICATIONS_URL ?? "http://localhost:3001",
  "/api/allocation": process.env.ALLOCATION_URL ?? "http://localhost:3002",
  "/api/ingest": process.env.INGEST_URL ?? "http://localhost:3003",
  "/api/scoring": process.env.SCORING_URL ?? "http://localhost:3004",
  "/api/results": process.env.RESULTS_URL ?? "http://localhost:3005",
};

for (const [path, target] of Object.entries(routes)) {
  app.use(
    path,
    createProxyMiddleware({
      target,
      changeOrigin: true,
      pathRewrite: (p) => p.replace(path, ""),
    })
  );
}

app.listen(port, () => console.log(`gateway on ${port}`));