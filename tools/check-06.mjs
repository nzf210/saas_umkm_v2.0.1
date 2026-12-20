// Self-check logika Code node workflow 06 + gate test (tanpa framework): node tools/check-06.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const wf = JSON.parse(readFileSync(new URL('../workflows/06-dev-runner.json', import.meta.url), 'utf8'));
const js = (name) => wf.nodes.find((n) => n.name === name).parameters.jsCode;

const task = { id: 1, key: 'UMKM-999', title: 'T', type: 'feature', priority: 3, status: 'in_progress' };
const refs = { 'Siapkan Perintah': { task, key: task.key } };
// Susun Hasil membaca $('Jalankan Opencode'), bukan $input. Untuk node lain $input tetap dipakai.
const run = (name, input, extraRefs = {}) => {
  const refsAll = { 'Jalankan Opencode': input, ...refs, ...extraRefs };
  return new Function('$input', '$', js(name))(
    { first: () => ({ json: input }), all: () => [{ json: input }] },
    (n) => ({ first: () => ({ json: refsAll[n] || {} }) }),
  );
};

// Gate: implementasi sukses + test lulus + deploy sehat -> done, lanjut.
const deployed = { 'Deploy App': { exitCode: 0, stdout: '{"ok":true}' } };
let out = run('Susun Hasil', { exitCode: 0, stdout: 'ok', stderr: '' }, { 'Jalankan Test': { exitCode: 0, stdout: '# pass 12' }, ...deployed });
let meta = out[0].json;
let body = out.find((o) => o.json.label === 'status').json.body;
assert.equal(meta.outcome, 'done');
assert.equal(body.status, 'done');
assert.equal(body.result.gate, 'deploy');
assert.equal(body.result.gate_exit_code, 0);
assert.equal(body.result.gate_attempts, 1);

// Gate: test gagal -> task kembali ke ready, loop lanjut (deploy tidak menentukan).
out = run('Susun Hasil', { exitCode: 0, stdout: 'ok', stderr: '' }, { 'Jalankan Test': { exitCode: 1, stdout: 'not ok 1' }, ...deployed });
meta = out[0].json;
body = out.find((o) => o.json.label === 'status').json.body;
assert.equal(meta.outcome, 'test_failed');
assert.equal(meta.nextAction, 'continue');
assert.equal(body.status, 'ready');
assert.match(body.result.error, /Test gagal/);
assert.equal(body.result.gate, 'tests');
assert.equal(body.result.gate_exit_code, 1);

// Gate: test lulus tapi deploy/healthcheck gagal -> ready.
out = run('Susun Hasil', { exitCode: 0, stdout: 'ok', stderr: '' }, { 'Jalankan Test': { exitCode: 0 }, 'Deploy App': { exitCode: 1, stdout: '{"ok":false}' } });
meta = out[0].json;
body = out.find((o) => o.json.label === 'status').json.body;
assert.equal(meta.outcome, 'deploy_failed');
assert.equal(body.status, 'ready');
assert.match(body.result.error, /Deploy gagal/);

// Retry terbatas: percobaan ke-3 yang gagal -> blocked.
out = run('Susun Hasil', { exitCode: 0, stdout: 'ok', stderr: '' }, { 'Siapkan Perintah': { task: { ...task, result: { gate_attempts: 2 } } }, 'Jalankan Test': { exitCode: 1 }, ...deployed });
meta = out[0].json;
assert.equal(meta.outcome, 'gate_blocked');
assert.equal(out.find((o) => o.json.label === 'status').json.body.status, 'blocked');

// Implementasi gagal -> blocked (gate tidak dipakai).
out = run('Susun Hasil', { exitCode: 1, stdout: '', stderr: 'boom' }, { 'Jalankan Test': { exitCode: 0 } });
body = out.find((o) => o.json.label === 'status').json.body;
assert.equal(body.status, 'blocked');
assert.equal(body.result.gate, undefined);

// Error API model (5xx/upstream timeout) = sementara: retry, jangan blocked.
out = run('Susun Hasil', { exitCode: 1, stdout: '', stderr: '503 [openai-compatible-chat-x/glm-5.3] [502]: Upstream did not send response headers within 60000 ms (reset after 5s)' });
meta = out[0].json;
assert.equal(meta.outcome, 'transient');
assert.equal(meta.nextAction, 'continue');
assert.equal(out.find((o) => o.json.label === 'status').json.body.status, undefined);

// Kuota -> in_progress + stop_quota.
out = run('Susun Hasil', { exitCode: 1, stdout: '', stderr: 'Budget has been exceeded! Max budget: 1.03' });
meta = out[0].json;
assert.equal(meta.outcome, 'quota');
assert.equal(meta.nextAction, 'stop_quota');
assert.equal(out.find((o) => o.json.label === 'status').json.body.status, undefined);

// Busy (lock) -> tidak mengubah status task.
out = run('Susun Hasil', { exitCode: 75, stdout: '', stderr: 'RUNNER_BUSY' });
assert.equal(out[0].json.outcome, 'busy');
assert.equal(out[0].json.body.action, 'memory.save');

const cmd = run('Siapkan Perintah', { task })[0].json.command;
const decoded = Buffer.from(cmd.match(/'([A-Za-z0-9+/=]+)' \| base64 -d/)[1], 'base64').toString('utf8');
assert.match(decoded, /npm test/, 'instruksi harus meminta test');
assert.match(decoded, /Jangan pernah menurunkan standar test/, 'instruksi harus melarang melemahkan test');
assert.match(cmd, /flock -n 9/, 'runner tetap dikunci');
assert.match(cmd, /< \/dev\/null/, 'stdin harus ditutup');
// Notifikasi Telegram tidak boleh menghentikan loop saat gagal kirim (mis. DNS EAI_AGAIN).
const notify = wf.nodes.find((n) => n.name === 'Notifikasi Telegram');
assert.equal(notify.onError, 'continueRegularOutput', 'notifikasi Telegram tidak boleh menghentikan loop');
assert.equal(notify.retryOnFail, true, 'notifikasi Telegram harus retry saat gagal sementara');
assert.ok(wf.connections['Jalankan Opencode'].main[0][0].node === 'Jalankan Test');
assert.ok(wf.connections['Jalankan Test'].main[0][0].node === 'Deploy App');
console.log('check-06 OK');
