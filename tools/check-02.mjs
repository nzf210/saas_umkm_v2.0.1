// Self-check logika 02: loop berhenti hanya bila task habis, bukan saat task ada tapi tak bisa diambil.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const wf = JSON.parse(readFileSync(new URL('../workflows/02-dev-orchestrator.json', import.meta.url), 'utf8'));
const js = (name) => wf.nodes.find((n) => n.name === name).parameters.jsCode;
const run = (input, refs = {}) =>
  new Function('$input', '$', js('Siapkan Prompt'))(
    { first: () => ({ json: input }) },
    (n) => ({ first: () => ({ json: refs[n] || {} }) }),
  )[0].json;

// Ada task -> jalan seperti biasa.
let out = run({ next_task: { id: 1, key: 'UMKM-1' }, open_counts: { backlog: 3 } });
assert.equal(out.hasTask, true);
assert.equal(out.stopReason, undefined);

// Tidak ada task yang bisa diambil, tapi masih ada yang terbuka -> stuck (jangan hentikan loop).
out = run({ next_task: null, open_counts: { in_progress: 1 } });
assert.equal(out.hasTask, false);
assert.equal(out.stopReason, 'stuck');

// Tidak ada task terbuka sama sekali -> done (hentikan).
out = run({ next_task: null, open_counts: { review: 4, blocked: 1 } });
assert.equal(out.stopReason, 'done');

// Error API model: output kosong -> retry, bukan henti. Kuota -> lempar error (ditangani 08).
const runCheck = (input) =>
  new Function('$input', js('AI Berhasil?'))({ first: () => ({ json: input }) })[0].json;
assert.deepEqual(runCheck({ output: '# rencana' }), { ok: true, retry: false, error: '' });
assert.equal(runCheck({ error: { message: '503 Upstream did not send response headers' } }).retry, true);
assert.throws(() => runCheck({ error: { message: '422 Budget has been exceeded! Max budget: 1.03' } }), /Kuota/);
const aiNode = wf.nodes.find((n) => n.name === 'AI Tech Lead');
assert.equal(aiNode.onError, 'continueRegularOutput', 'error AI harus diteruskan ke retry, bukan menghentikan workflow');
assert.equal(wf.connections['AI Berhasil?'].main[1][0].node, 'Tunggu Retry AI');
assert.equal(wf.connections['Tunggu Retry AI'].main[0][0].node, 'Coba Lagi Orchestrator');

// Router "Masih Ada Task Terbuka?" membaca stopReason dari Siapkan Prompt.
const names = wf.nodes.map((n) => n.name);
assert.ok(names.includes('Masih Ada Task Terbuka?'));
assert.ok(names.includes('Coba Lagi Orchestrator'), 'stuck harus memicu ulang, bukan berhenti');
const router = wf.nodes.find((n) => n.name === 'Masih Ada Task Terbuka?');
assert.match(router.parameters.conditions.conditions[0].leftValue, /stopReason === "stuck"/);
assert.equal(wf.connections['Masih Ada Task Terbuka?'].main[0][0].node, 'Tunggu & Coba Lagi');
assert.equal(wf.connections['Masih Ada Task Terbuka?'].main[1][0].node, 'Catat Selesai');
assert.equal(wf.connections['Tunggu & Coba Lagi'].main[0][0].node, 'Coba Lagi Setelah Jeda');
console.log('check-02 OK');
