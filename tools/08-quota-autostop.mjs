import { AUTOMATION_IDS, CREDENTIALS, code, httpMemory, link, node, save, sticky, workflow } from './lib.mjs';

// Error Trigger menerima workflowErrorData:
// { execution: { id, url, error, lastNodeExecuted, mode, ... }, workflow: { id, name } }
const detectCode = `
const data = $input.first().json || {};
const execution = data.execution || {};
const workflow = data.workflow || {};
const error = execution.error || {};
const parts = [error.message, error.description, error.code, error.httpCode, error.status];
if (error.context) parts.push(JSON.stringify(error.context));
if (error.cause) parts.push(String(error.cause.message || error.cause));
const text = parts.filter(function (v) { return v !== undefined && v !== null && v !== ''; }).join(' ');
const lower = text.toLowerCase();

// 429 concurrency_limit dari 9router bersifat sementara (reset beberapa detik), bukan kuota habis.
const transient = /concurrency_limit|maksimal \\d+ stream|reset (after|in)\\s*(?:\\d+\\s*[smhd]\\s*)+|tunggu respons sebelumnya|upstream did not send response headers|\\b50[234]\\b|service unavailable|bad gateway|gateway timeout|econnreset|etimedout|socket hang up|eai_again|enotfound|dns server returned an error/i.test(text);

const quotaPatterns = [
  /free_daily_cap_exceeded/,
  /budget exceeded/,
  /budget_exceeded/,
  /max budget/,
  /batas harian/,
  /kuota harian/,
  /daily (cap|limit)/,
  /insufficient[_ ]?quota/,
  /exceeded your current quota/,
  /quota (habis|exceeded|terlampaui|limit)/,
  /kuota/,
  /credit (balance|habis|exceeded|limit)/,
  /insufficient (balance|funds|credits?)/,
  /out of credits?/,
  /billing/,
  /payment required/,
  /invalid[_ ]?api[_ ]?key/,
  /incorrect api key/,
  /authentication_error/,
  /unauthorized/,
  /token (limit|quota|habis)/,
  /usage limit/,
  /limit reached/,
  /daily limit|monthly limit/,
  /\\b(401|402)\\b/
];

const status = Number(error.httpCode || error.status || 0);
let matched = '';
for (const pattern of quotaPatterns) {
  if (pattern.test(lower)) { matched = String(pattern); break; }
}
const statusQuota = status === 401 || status === 402;
const quota = !transient && (statusQuota || Boolean(matched));
const reason = transient
  ? 'rate_limit_sementara'
  : (quota ? 'token_atau_kuota_habis' : 'error_lain');

return [{ json: {
  quota: quota,
  reason: reason,
  matched: matched,
  workflowId: workflow.id || null,
  workflowName: workflow.name || null,
  executionId: execution.id || null,
  failedNode: execution.lastNodeExecuted || null,
  errorMessage: String(error.message || '').slice(0, 800),
  errorText: text.slice(0, 1200)
} }];
`;

const stopCode = `
const run = $input.first().json || {};
const ctx = $('Analisis Error').first().json || {};
const exitCode = Number(run.exitCode == null ? 1 : run.exitCode);
const stopped = exitCode === 0;
const message = stopped
  ? 'Otomasi 02-06 dihentikan karena token/kuota habis. Bot Telegram tetap aktif: perbaiki kuota lalu kirim /resume (atau make resume).'
  : 'PERINGATAN: gagal menghentikan otomasi via CLI (exit=' + exitCode + '). Periksa manual!';

return [{ json: {
  stopped: stopped,
  exit_code: exitCode,
  workflow: ctx.workflowName,
  failed_node: ctx.failedNode,
  execution_id: ctx.executionId,
  reason: ctx.reason,
  stdout_tail: String(run.stdout || '').slice(-500),
  stderr_tail: String(run.stderr || '').slice(-500),
  message: message
} }];
`;

const notifyText = [
  '=⛔ OTOMASI DIHENTIKAN: token/kuota habis.',
  '',
  'Workflow: {{ $(\'Analisis Error\').first().json.workflowName }} ({{ $(\'Analisis Error\').first().json.workflowId }})',
  'Node: {{ $(\'Analisis Error\').first().json.failedNode }}',
  'Eksekusi: {{ $(\'Analisis Error\').first().json.executionId }}',
  'Alasan: {{ $(\'Analisis Error\').first().json.reason }}',
  'Error: {{ $(\'Analisis Error\').first().json.errorMessage }}',
  '',
  'Otomasi 02-06 dihentikan. Bot Telegram tetap aktif: perbaiki kuota lalu kirim /resume (atau make resume).',
].join('\n');

// Error non-kuota (mis. exit != 0, permission) -> buat task bug otomatis agar loop memperbaikinya.
// Guard: hanya 1 task bug terbuka per workflow+node sumber agar error berulang tidak membanjiri backlog.
const bugCode = `
const ctx = $('Analisis Error').first().json || {};
const source = String(ctx.workflowName || 'otomasi').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
const title = 'Perbaiki error ' + (ctx.workflowName || 'otomasi') + (ctx.failedNode ? ' / ' + ctx.failedNode : '');
const lines = [];
lines.push('Error otomatis dari workflow ' + (ctx.workflowName || '-') + ' (' + (ctx.workflowId || '-') + ').');
lines.push('');
lines.push('Node: ' + (ctx.failedNode || '-'));
lines.push('Eksekusi: ' + (ctx.executionId || '-'));
lines.push('Pesan error: ' + String(ctx.errorMessage || '').slice(0, 800));
lines.push('');
lines.push('Error lengkap:');
lines.push(String(ctx.errorText || '').slice(0, 1200));
lines.push('');
lines.push('Langkah: reproduksi, cari akar masalah, perbaiki, jalankan test, pastikan gate test + deploy lulus.');

return [{ json: {
  body: {
    action: 'task.create',
    project: 'saas-umkm',
    key: 'BUG-' + (source + '-' + String(ctx.failedNode || 'node').toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 60).toUpperCase(),
    title: title.slice(0, 200),
    description: lines.join('\\n'),
    type: 'bug',
    priority: 2,
    status: 'ready',
    acceptance_criteria: [
      'Error yang dilaporkan tidak muncul lagi pada eksekusi berikutnya',
      'Test app lulus (node --test server.test.js)',
      'Deploy + healthcheck lulus (node tools/deploy-app.mjs)'
    ]
  }
} }];
`;

const nodes = [
  sticky(
    [
      '## Quota Auto-stop (08)',
      'Error Trigger menerima semua error dari workflow yang memasang',
      '`settings.errorWorkflow = ' + 'QuotaStop0800001' + '` (01–07).',
      '',
      'Bila error menandakan token/kuota habis (401/402, insufficient_quota,',
      'credit/billing, invalid API key):',
      '1. Catat event `automation.stopped` ke Project Memory.',
      '2. Kirim peringatan ke Telegram.',
      '3. Unpublish workflow 02-06 (01 Memory API, 07 bot, 08 handler tetap aktif).',
      '',
      '429 `concurrency_limit` (stream bersamaan) diabaikan karena sementara.',
      'Workflow ini tidak memasang errorWorkflow ke dirinya sendiri (anti-loop).',
    ].join('\n'),
    [0, 0],
    520,
    320,
    3,
  ),
  node('Error Trigger', 'n8n-nodes-base.errorTrigger', 1, {}, [0, 320]),
  code('Analisis Error', detectCode, [280, 320]),
  node(
    'Kuota Habis?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [
          {
            id: 'quota-exhausted',
            leftValue: '={{ $json.quota }}',
            rightValue: '',
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
        combinator: 'and',
      },
      options: {},
    },
    [540, 320],
  ),
  httpMemory(
    'Catat Event',
    '={{ JSON.stringify({ action: "event.log", project: "saas-umkm", type: "automation.stopped", payload: { reason: $json.reason, workflow_id: $json.workflowId, workflow_name: $json.workflowName, execution_id: $json.executionId, failed_node: $json.failedNode, error: $json.errorMessage } }) }}',
    [800, 220],
    { onError: 'continueRegularOutput' },
  ),
  node(
    'Peringatan Telegram',
    'n8n-nodes-base.telegram',
    1.2,
    {
      chatId: '={{ $env.TELEGRAM_CHAT_ID }}',
      text: '=' + notifyText,
      additionalFields: {},
    },
    [1060, 220],
    {
      credentials: CREDENTIALS.telegram,
      onError: 'continueRegularOutput',
      notes: 'Tetap lanjut ke penghentian walau notifikasi gagal.',
    },
  ),
  node(
    'Hentikan Semua Otomasi',
    'n8n-nodes-base.executeCommand',
    1,
    { command: 'for id in ' + AUTOMATION_IDS.join(' ') + '; do timeout 60 n8n unpublish:workflow --id=$id 2>&1 || exit 1; done', executeOnce: true },
    [1320, 220],
    {
      onError: 'continueRegularOutput',
      notes: 'Mematikan workflow otomasi 02-06; 01, 07, dan 08 tetap aktif.',
    },
  ),
  code('Ringkasan', stopCode, [1580, 220]),
  node(
    'Hasil Penghentian',
    'n8n-nodes-base.telegram',
    1.2,
    {
      chatId: '={{ $env.TELEGRAM_CHAT_ID }}',
      text: '={{ $json.message }}',
      additionalFields: {},
    },
    [1840, 220],
    { credentials: CREDENTIALS.telegram, onError: 'continueRegularOutput' },
  ),
  node('Bukan Kuota', 'n8n-nodes-base.noOp', 1, {}, [1060, 480]),
  node(
    'Perlu Bug Task?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [
          {
            id: 'real-error',
            leftValue: '={{ !/RUNNER_BUSY|runner masih berjalan/.test(String($(\'Analisis Error\').first().json.errorText || "")) && $(\'Analisis Error\').first().json.reason !== "rate_limit_sementara" }}',
            rightValue: '',
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
        combinator: 'and',
      },
      options: {},
    },
    [800, 480],
  ),
  code('Siapkan Task Bug', bugCode, [1060, 480]),
  httpMemory('Simpan Task Bug', '={{ JSON.stringify($json.body) }}', [1320, 480], { onError: 'continueRegularOutput' }),
  node('Bukan Kuota Selesai', 'n8n-nodes-base.noOp', 1, {}, [1580, 480]),
];

const connections = {};
link(connections, 'Error Trigger', 'Analisis Error');
link(connections, 'Analisis Error', 'Kuota Habis?');
link(connections, 'Kuota Habis?', 'Catat Event', { output: 0 });
link(connections, 'Kuota Habis?', 'Bukan Kuota', { output: 1 });
link(connections, 'Bukan Kuota', 'Perlu Bug Task?');
link(connections, 'Perlu Bug Task?', 'Siapkan Task Bug', { output: 0 });
link(connections, 'Perlu Bug Task?', 'Bukan Kuota Selesai', { output: 1 });
link(connections, 'Siapkan Task Bug', 'Simpan Task Bug');
link(connections, 'Simpan Task Bug', 'Bukan Kuota Selesai');
link(connections, 'Catat Event', 'Peringatan Telegram');
link(connections, 'Peringatan Telegram', 'Hentikan Semua Otomasi');
link(connections, 'Hentikan Semua Otomasi', 'Ringkasan');
link(connections, 'Ringkasan', 'Hasil Penghentian');

save('08-quota-autostop.json', workflow('08 - Quota Auto-stop', nodes, connections));
