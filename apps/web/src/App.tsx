import { useState } from "react";

const api = import.meta.env.VITE_API_URL ?? "/api";

export function App() {
  const [health, setHealth] = useState<string>("");

  async function check() {
    const res = await fetch(`${api}/applications/health`);
    setHealth(JSON.stringify(await res.json()));
  }

  return (
    <main style={{ fontFamily: "system-ui", margin: "2rem" }}>
      <h1>ParikshaHub</h1>
      <p>Exam operations console (demo UI — core is APIs, events, workers).</p>
      <button type="button" onClick={check}>
        Check applications health
      </button>
      <pre>{health}</pre>
      <p>
        Demo roles (planned): candidate, board admin, centre operator, finance, scanning hub.
      </p>
    </main>
  );
}