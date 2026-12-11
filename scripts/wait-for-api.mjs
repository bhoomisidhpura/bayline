// Waits until the API is up and can reach its database.
//   node scripts/wait-for-api.mjs              waits up to 90 seconds
//   WAIT_SECONDS=30 node scripts/wait-for-api.mjs
const url = process.env.API_URL ?? 'http://localhost:4000/api/health';
const limitMs = Number(process.env.WAIT_SECONDS ?? 90) * 1000;
const started = Date.now();

while (Date.now() - started < limitMs) {
  try {
    const res = await fetch(url);
    const body = await res.json();
    if (body.status === 'ok' && body.database === 'up') {
      console.log('The API is ready.');
      process.exit(0);
    }
  } catch {
    // Not up yet. Try again.
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

console.error(`The API did not become healthy within ${limitMs / 1000} seconds (${url}).`);
process.exit(1);
