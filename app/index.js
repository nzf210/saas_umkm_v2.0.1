import pg from 'pg';
import { readFile } from 'node:fs/promises';

const pool = new pg.Pool();

pool.on('error', (err) => console.error('pg pool error', err));

const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
await pool.query(schema);

const { createApp } = await import('./server.js');
const port = +(process.env.PORT || 3000);
// UMKM-064.2: limit per menit per IP; 0 mematikan bucket. Store default memori
// (satu instance); isi store Redis saat deploy multi-instance.
const rateLimit = {
  windowMs: +(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
  limits: {
    auth: +(process.env.RATE_LIMIT_AUTH ?? 20),
    api: +(process.env.RATE_LIMIT_API ?? 600),
    export: +(process.env.RATE_LIMIT_EXPORT ?? 30),
  },
};
const server = createApp({ pool, rateLimit });
server.on('error', (err) => {
  console.error('umkm-app error', err);
  process.exit(1);
});
server.listen(port, () => console.log(`umkm-app listening on :${port}`));

function shutdown(signal) {
  console.log(`umkm-app ${signal}, menutup...`);
  server.close(async () => {
    await pool.end().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
