// Self-check logika Code node workflow 07 (tanpa framework): node tools/check-07.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const wf = JSON.parse(readFileSync(new URL('../workflows/07-telegram-bot.json', import.meta.url), 'utf8'));
const js = (name) => wf.nodes.find((n) => n.name === name).parameters.jsCode;
const run = (name, input, env = {}, refs = {}) =>
  new Function('$input', '$env', '$', js(name))(
    { first: () => ({ json: input }), all: () => [{ json: input }] },
    env,
    (n) => ({ first: () => ({ json: refs[n] || {} }) }),
  )[0].json;

const msg = (text, chat = 123) => ({ message: { chat: { id: chat }, text } });
const env = { TELEGRAM_CHAT_ID: '123, -1001' };

assert.equal(run('Parse Pesan', msg('/next'), env).cmd, 'next');
assert.equal(run('Parse Pesan', msg('/cari@Bot approval workflow'), env).args, 'approval workflow');
assert.equal(run('Parse Pesan', msg('halo'), env).cmd, 'ask');
assert.equal(run('Parse Pesan', msg('/help', 999), env).allowed, false);
assert.equal(run('Parse Pesan', msg('/help'), {}).allowed, false);
assert.equal(run('Parse Pesan', msg('/stats', -1001), env).allowed, true);
assert.equal(run('Parse Pesan', msg('/search'), env).cmd, 'help');
assert.equal(run('Parse Pesan', msg('/start'), env).cmd, 'start');
assert.equal(run('Parse Pesan', msg('/resume'), env).cmd, 'resume');
assert.equal(run('Parse Pesan', msg('/stop'), env).cmd, 'stop');

assert.deepEqual(run('Siapkan Permintaan API', { chatId: '123', cmd: 'stats', args: '' }).body, {
  action: 'stats.get', project: 'saas-umkm', window_days: 7,
});
assert.equal(run('Siapkan Permintaan API', { chatId: '123', cmd: 'search', args: 'payroll' }).body.action, 'memory.search');

const apiRef = (action) => ({ 'Siapkan Permintaan API': { action, chatId: '123', body: {} } });
assert.match(run('Format Hasil API', { ok: true, task: { key: 'UMKM-006', title: 'X' } }, {}, apiRef('task.next')).replyText, /UMKM-006/);
assert.match(run('Format Hasil API', { ok: false, error: 'boom' }, {}, apiRef('task.next')).replyText, /Permintaan gagal: boom/);
assert.equal(run('Format Jawaban AI', { output: 'x'.repeat(5000) }, {}, { 'Parse Pesan': { chatId: '123' } }).replyText.length, 3900);
assert.match(run('Tolak Akses', { chatId: '9', denyReason: 'x' }).replyText, /⛔/);

const sanitize = (text) => run('Sanitasi Balasan', { chatId: '123', replyText: text }).replyText;
assert.equal(sanitize('_outcome [x] *y* `z` C:\\tmp'), '\\_outcome \\[x] \\*y\\* \\`z\\` C:\\tmp');
assert.equal(sanitize('x'.repeat(5000)).length, 3900);
assert.notEqual(sanitize('x'.repeat(3899) + '_').slice(-1), '\\', 'escape tidak boleh terpotong menggantung');
assert.equal(sanitize(''), '(tidak ada balasan)');

const ctlStart = run('Kendali Loop', { chatId: '123', cmd: 'start' });
assert.match(ctlStart.command, /umkm\/orchestrate/);
assert.doesNotMatch(ctlStart.command, /curl /, 'container n8n tidak punya curl; pakai node fetch');
assert.match(ctlStart.command, /publish:workflow/, '/start harus publish 02-06 dulu (idempoten)');
assert.doesNotMatch(ctlStart.command, /unpublish/);
const ctlStop = run('Kendali Loop', { chatId: '123', cmd: 'stop' });
assert.match(ctlStop.command, /unpublish:workflow/);
assert.doesNotMatch(ctlStop.command, /orchestrate/);
const ctlResume = run('Kendali Loop', { chatId: '123', cmd: 'resume' });
assert.match(ctlResume.command, /publish:workflow/);
assert.match(ctlResume.command, /orchestrate/);
assert.match(run('Format Kendali', { exitCode: 0 }, {}, { 'Kendali Loop': ctlStart }).replyText, /loop dimulai/i);
assert.match(run('Format Kendali', { exitCode: 1, stderr: 'boom' }, {}, { 'Kendali Loop': ctlStart }).replyText, /gagal/);

const t = wf.nodes.find((n) => n.type === 'n8n-nodes-base.telegramTrigger');
assert.ok(t.webhookId, 'Telegram Trigger wajib punya webhookId');
assert.equal(wf.connections['Route Perintah'].main.length, 4);
assert.equal(wf.connections['OpenAI Chat Model'].ai_languageModel[0][0].node, 'AI Asisten');
console.log('check-07 OK');
