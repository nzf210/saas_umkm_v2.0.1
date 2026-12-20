// Deploy app lokal: jalankan app/index.js, tunggu /api/v1/ready (DB siap), simpan log+PID.
// Dipakai node "Deploy App" workflow 06 (gate deploy). Tidak ada daemon/PM2: satu proses per deploy,
// proses lama di port yang sama dimatikan dulu. Upgrade ke systemd/supervisor bila butuh restart otomatis.
//
// Perbaikan flow deploy:
// - Memakai /api/v1/ready (cek DB) bukan hanya /health (proses hidup).
// - Verifikasi pid yang baru benar-benar milik deploy ini (cocokkan pid di respons).
// - Menunggu port lama benar-benar bebas sebelum spawn, dan membunuh proses yang memegang port
//   lewat PID file / scan /proc bila PID file hilang (mis. deploy sebelumnya crash).
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP_DIR = join(ROOT, 'app');
const STATE_DIR = join(ROOT, '.deploy');
const PORT = Number(process.env.UMKM_APP_PORT || 3000);
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const HEALTH = `${BASE}/health`;
const READY = `${BASE}/ready`;

function readEnv(file) {
  try {
    return Object.fromEntries(
      readFileSync(file, 'utf8').split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#') && l.includes('='))
        .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
    );
  } catch {
    return {};
  }
}

async function getJson(url, timeoutMs = 1000) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    const body = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, body };
  } catch {
    return { ok: false, status: 0, body: null };
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

function readPid(pidFile) {
  try {
    const raw = readFileSync(pidFile, 'utf8').trim();
    return /^\d+$/.test(raw) ? Number(raw) : null;
  } catch {
    return null;
  }
}

// Cari proses node yang memegang port ini lewat /proc (tanpa bergantung lsof/ss).
function pidsOnPort(port) {
  const out = [];
  try {
    const inodes = new Set();
    for (const file of ['/proc/net/tcp', '/proc/net/tcp6']) {
      let raw = '';
      try { raw = readFileSync(file, 'utf8'); } catch { continue; }
      for (const line of raw.split('\n').slice(1)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length < 10) continue;
        const local = cols[1];
        const state = cols[3];
        if (state !== '0A') continue; // LISTEN
        const portHex = local.split(':')[1];
        if (Number.parseInt(portHex, 16) !== port) continue;
        if (cols[9]) inodes.add(cols[9]);
      }
    }
    if (inodes.size === 0) return out;
    for (const entry of readdirSync('/proc')) {
      if (!/^\d+$/.test(entry)) continue;
      const fdDir = `/proc/${entry}/fd`;
      let fds = [];
      try { fds = readdirSync(fdDir); } catch { continue; }
      for (const fd of fds) {
        try {
          // readlink, bukan readFile: fd berupa pipe/socket; readFile akan menggantung.
          const link = readlinkSync(`${fdDir}/${fd}`);
          const m = link.match(/socket:\[(\d+)\]/);
          if (m && inodes.has(m[1])) { out.push(Number(entry)); break; }
        } catch { /* proses hilang */ }
      }
    }
  } catch { /* /proc tidak tersedia */ }
  return out;
}

async function stopPid(pid) {
  if (!pid || !alive(pid)) return;
  try { process.kill(pid, 'SIGTERM'); } catch { return; }
  for (let i = 0; i < 24; i++) {
    await sleep(250);
    if (!alive(pid)) return;
  }
  try { process.kill(pid, 'SIGKILL'); } catch { /* sudah mati */ }
  for (let i = 0; i < 8; i++) {
    await sleep(250);
    if (!alive(pid)) return;
  }
}

async function main() {
  mkdirSync(STATE_DIR, { recursive: true });
  const pidFile = join(STATE_DIR, 'app.pid');
  const logFile = join(STATE_DIR, 'app.log');

  // Hentikan proses lama: dari pid file, dan proses lain yang memegang port (mis. PID file hilang).
  const known = readPid(pidFile);
  if (known) await stopPid(known);
  for (const pid of pidsOnPort(PORT)) await stopPid(pid);

  // Tunggu port benar-benar bebas agar spawn tidak kena EADDRINUSE.
  for (let i = 0; i < 40; i++) {
    if (pidsOnPort(PORT).length === 0) break;
    await sleep(250);
  }
  if (pidsOnPort(PORT).length > 0) {
    console.log(JSON.stringify({
      ok: false,
      error: `port ${PORT} masih dipakai proses lain (pid ${pidsOnPort(PORT).join(',')}); hentikan manual dulu`,
    }));
    process.exit(1);
  }
  rmSync(pidFile, { force: true });

  const env = readEnv(join(ROOT, '.env'));
  // Cari password generik (key .env berakhiran _PASSWORD) agar tidak bergantung nama literal.
  const envPassword = Object.entries(env).find(([k]) => /(^|_)PASSWORD$/.test(k))?.[1] || '';
  const password = process.env.PGPASSWORD || process.env.DB_POSTGRESDB_PASSWORD || envPassword;
  const fd = openSync(logFile, 'w');
  const child = spawn(process.execPath, ['index.js'], {
    cwd: APP_DIR,
    detached: true,
    stdio: ['ignore', fd, fd],
    env: {
      ...process.env,
      PORT: String(PORT),
      PGHOST: process.env.PGHOST || process.env.DB_POSTGRESDB_HOST || '127.0.0.1',
      PGPORT: process.env.PGPORT || process.env.DB_POSTGRESDB_PORT || '5432',
      PGUSER: process.env.PGUSER || process.env.DB_POSTGRESDB_USER || 'umkm',
      PGDATABASE: process.env.PGDATABASE || process.env.DB_POSTGRESDB_DATABASE || 'umkm',
      PGPASSWORD: password,
      ...Object.fromEntries(Object.entries(env).filter(([k]) => k.startsWith('MIDTRANS_') || k.startsWith('UMKM_'))),
    },
  });
  closeSync(fd);
  child.unref();
  writeFileSync(pidFile, String(child.pid));

  // Tunggu /ready (DB siap) DAN pastikan respons datang dari pid yang baru saja di-spawn.
  for (let i = 0; i < 60; i++) {
    const ready = await getJson(READY);
    if (ready.ok && ready.body && Number(ready.body.pid) === child.pid) {
      console.log(JSON.stringify({
        ok: true,
        pid: child.pid,
        port: PORT,
        health: HEALTH,
        ready: READY,
        log: logFile,
      }));
      return;
    }
    await sleep(500);
  }
  try { process.kill(child.pid, 'SIGKILL'); } catch { /* already gone */ }
  rmSync(pidFile, { force: true });
  const tail = existsSync(logFile) ? readFileSync(logFile, 'utf8').slice(-1500) : '';
  console.log(JSON.stringify({ ok: false, error: 'ready check gagal (DB belum siap / pid tidak cocok)', log_tail: tail }));
  process.exit(1);
}

main();
