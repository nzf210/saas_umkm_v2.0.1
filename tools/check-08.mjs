// Self-check logika Code node workflow 08 + wiring errorWorkflow (tanpa framework): node tools/check-08.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (name) => JSON.parse(readFileSync(new URL('../workflows/' + name, import.meta.url), 'utf8'));
const wf = read('08-quota-autostop.json');
const detect = wf.nodes.find((n) => n.name === 'Analisis Error').parameters.jsCode;
const runDetect = (data) =>
  new Function('$input', detect)({ first: () => ({ json: data }) })[0].json;

const err = (message, extra = {}) => ({
  execution: { id: 9, error: { message, ...extra }, lastNodeExecuted: 'AI Asisten' },
  workflow: { id: 'wf1', name: '07 - Telegram Bot' },
});

assert.equal(runDetect(err('401 Invalid API key')).quota, true);
assert.equal(runDetect(err('Incorrect API key provided')).quota, true);
assert.equal(runDetect(err('You exceeded your current quota', { httpCode: '429' })).quota, true);
assert.equal(runDetect(err('insufficient_quota: credit balance too low')).quota, true);
assert.equal(runDetect(err('Payment Required', { httpCode: '402' })).quota, true);
assert.equal(runDetect(err('invalid_api_key')).quota, true);
assert.equal(runDetect(err('422 [422]: {\"error\":{\"message\":\"Budget exceeded! Key=abc Current cost: 1.03, Max budget: 1.03\",\"type\":\"budget_exceeded\"}}')).quota, true);

// 429 sementara dari 9router (concurrency limit) BUKAN kuota habis.
assert.equal(
  runDetect(err('503 [x] [429]: {"error":{"message":"Akun promo/gratis maksimal 2 stream bersamaan. Tunggu respons sebelumnya selesai atau upgrade ke paket berbayar.","type":"rate_limit_error","code":"concurrency_limit"}} (reset after 4s)')).quota,
  false,
);
assert.equal(runDetect(err('The service was not able to process your request', { httpCode: '500' })).quota, false);
assert.equal(runDetect(err('503 [openai-compatible-chat-x/glm-5.3] [502]: Upstream did not send response headers within 60000 ms (reset after 8s)')).quota, false);
assert.equal(runDetect(err('502 Bad Gateway')).quota, false);
assert.equal(runDetect(err('404 No active credentials for provider: nonexistent')).quota, false);

// Error non-kuota -> task bug otomatis (key stabil per workflow+node = dedupe via task.create on conflict).
const bug = wf.nodes.find((n) => n.name === 'Siapkan Task Bug').parameters.jsCode;
const runBug = (data) =>
  new Function('$input', '$', bug)(
    { first: () => ({ json: data }) },
    (n) => ({ first: () => ({ json: runDetect(data) }) }),
  )[0].json;
const bugTask = runBug(err('Operation not permitted, make sure you have the right permissions'));
assert.equal(bugTask.body.action, 'task.create');
assert.equal(bugTask.body.status, 'ready');
assert.equal(bugTask.body.type, 'bug');
assert.match(bugTask.body.key, /^BUG-07-TELEGRAM-BOT-/);
assert.match(bugTask.body.description, /Operation not permitted/);
assert.ok(Array.isArray(bugTask.body.acceptance_criteria) && bugTask.body.acceptance_criteria.length >= 3);
assert.equal(runBug(err('x')).body.key, bugTask.body.key, 'key stabil agar tidak duplikat');
assert.equal(
  wf.nodes.find((n) => n.name === 'Perlu Bug Task?') !== undefined,
  true,
);

assert.equal(wf.settings?.errorWorkflow ?? null, null, 'workflow 08 tidak boleh memasang errorWorkflow (anti-loop)');
assert.ok(wf.nodes.some((n) => n.type === 'n8n-nodes-base.errorTrigger'));
const stop = wf.nodes.find((n) => n.name === 'Hentikan Semua Otomasi');
assert.match(stop.parameters.command, /n8n unpublish:workflow --id=\$id/);
assert.ok(!stop.parameters.command.includes('--all'), 'jangan matikan 01/08 (handler harus tetap hidup)');
assert.ok(stop.parameters.command.includes('Ne2mN5r9BqoqOFPz'));
// Bot Telegram (07) sengaja tetap aktif agar /start dan /resume bisa dikirim dari Telegram.
assert.ok(!stop.parameters.command.includes('tO16sBBxkucML2yM'), 'jangan matikan bot Telegram 07');
assert.ok(!stop.parameters.command.includes('tbPzs0nr4bwsLzW5'), 'jangan matikan Memory API 01');
assert.ok(!stop.parameters.command.includes('QuotaStop0800001'), 'jangan matikan handler 08');
const notify = wf.nodes.find((n) => n.name === 'Peringatan Telegram');
assert.equal(notify.credentials.telegramApi.id, '7lhHChoTE0ZrW61p');

const id = wf.id;
for (const [file, expected] of [
  ['02-dev-orchestrator.json', true],
  ['03-daily-standup.json', true],
  ['04-weekly-review.json', true],
  ['05-docs-sync.json', true],
  ['06-dev-runner.json', true],
  ['07-telegram-bot.json', true],
]) {
  const w = read(file);
  assert.equal(w.settings.errorWorkflow, id, file + ' harus menunjuk ke error workflow');
  assert.equal(w.id !== undefined, expected);
  assert.ok(w.nodes.every((n) => !n.disabled), file + ' tidak boleh punya node disabled');
  const sched = w.nodes.find((n) => n.type === 'n8n-nodes-base.scheduleTrigger');
  if (sched) assert.equal(sched.parameters.rule.interval[0].hoursInterval, 1, file + ' harus jadwal 1 jam');
}
console.log('check-08 OK');
