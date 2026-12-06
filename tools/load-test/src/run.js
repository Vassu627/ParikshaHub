const url = process.env.TARGET ?? "http://localhost:3000/health";
const concurrent = Number(process.env.CONCURRENCY ?? 50);
const seconds = Number(process.env.DURATION_SEC ?? 10);

let ok = 0;
let fail = 0;
const start = Date.now();

async function worker() {
  while (Date.now() - start < seconds * 1000) {
    try {
      const res = await fetch(url);
      if (res.ok) ok++;
      else fail++;
    } catch {
      fail++;
    }
  }
}

await Promise.all(Array.from({ length: concurrent }, () => worker()));
const elapsed = (Date.now() - start) / 1000;
console.log({ url, concurrent, seconds, ok, fail, rps: (ok / elapsed).toFixed(1) });