import { CREDENTIALS, ERROR_WORKFLOW_ID, STOP_AUTOMATION_COMMAND, code, httpMemory, link, node, save, sticky, workflow } from './lib.mjs';

const commandCode = `
const task = $input.first().json.task;
if (!task || !task.id) {
  return [{ json: { skip: true, command: 'true', task: null } }];
}

const lines = [];
lines.push('# Task ' + task.key + ': ' + task.title);
lines.push('');
lines.push('- Tipe: ' + task.type);
lines.push('- Prioritas: ' + task.priority);
lines.push('- Status: ' + task.status);
if (task.phase_title) lines.push('- Fase: ' + task.phase_seq + ' — ' + task.phase_title);
lines.push('');
lines.push('## Deskripsi');
lines.push(task.description || '(tidak ada deskripsi)');
lines.push('');
lines.push('## Acceptance Criteria');
const criteria = task.acceptance_criteria || [];
if (criteria.length === 0) lines.push('- (tidak ada)');
for (const item of criteria) lines.push('- ' + item);
const reuse = task.result && task.result.outcome && task.result.gate_attempts != null;
if (reuse) {
  lines.push('- Catatan: task ini sudah pernah dicoba (' + task.result.outcome + ', gate exit ' + task.result.gate_exit_code + '). Perbaiki penyebabnya, jangan ulangi dari nol.');
  if (task.result.error) lines.push('- Error terakhir: ' + String(task.result.error).slice(0, 400));
  if (task.result.gate_output_tail) lines.push('- Output gate terakhir (tail):\\n' + String(task.result.gate_output_tail).slice(-1200));
}
lines.push('');
lines.push('## Instruksi');
lines.push('- Implementasikan perubahan seminimal mungkin namun lengkap.');
lines.push('- Jalankan lint dan test yang relevan.');
lines.push('- Jangan commit atau push; biarkan perubahan untuk direview.');
lines.push('- Jangan pernah menurunkan standar test/assert agar lulus: perbaiki kode produksi, bukan test.');
lines.push('- Jalankan npm test di app/ sebelum selesai; semua test harus lulus.');
lines.push('- Laporkan file yang diubah dan hasil test.');

const markdown = lines.join('\\n');
const encoded = Buffer.from(markdown, 'utf8').toString('base64');

const parts = [
  'cd "$UMKM_REPO_DIR"',
  'mkdir -p .n8n',
  'exec 9>.n8n/runner.lock',
  'if ! flock -n 9; then echo "RUNNER_BUSY: Dev Runner lain masih berjalan." >&2; exit 75; fi',
  "printf '%s' '" + encoded + "' | base64 -d > .n8n/current-task.md",
  'export OPENCODE_CONFIG="\${UMKM_OPENCODE_CONFIG:-/home/node/.n8n/opencode/opencode.json}"',
  'timeout 900 "\${UMKM_OPENCODE_BIN:-/home/node/.n8n/opencode/bin/opencode}" run --auto --agent build --model "\${UMKM_OPENCODE_MODEL:-9router/scratch/glm-5.3}" --dir "$UMKM_REPO_DIR" "Implementasikan task pada file .n8n/current-task.md. Ikuti acceptance criteria, jalankan test, dan ringkas perubahan." < /dev/null'
];

return [{ json: { command: parts.join(' && '), task: task, key: task.key } }];
`;

const resultCode = `
// Baca output node secara eksplisit: $input adalah hasil Deploy App (node terakhir),
// bukan output opencode. Tanpa ini RUNNER_BUSY/exit opencode tertutup hasil deploy.
const run = $('Jalankan Opencode').first().json || {};
const ctx = $('Siapkan Perintah').first().json;
const task = ctx.task || {};
const exitCode = Number(run.exitCode == null ? 1 : run.exitCode);
const stdout = String(run.stdout || '').slice(-4000);
const stderr = String(run.stderr || '').slice(-2000);
let error = run.error ? String(run.error.message || run.error) : '';

const NUL = String.fromCharCode(0);
function clean(value) {
  if (typeof value === 'string') return value.split(NUL).join('');
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) out[key] = clean(value[key]);
    return out;
  }
  return value;
}

// Exit 75 / pesan RUNNER_BUSY (di stderr atau di error.message) = lock runner sedang dipegang
// eksekusi lain; jangan ubah status task.
if (exitCode === 75 || /RUNNER_BUSY/.test(stderr + '\\n' + stdout + '\\n' + error)) {
  return [{ json: { label: 'skip', outcome: 'busy', nextAction: 'busy', body: clean({
    action: 'memory.save',
    project: 'saas-umkm',
    kind: 'log',
    title: 'Dev run ' + task.key + ' dilewati (runner masih sibuk)',
    content: 'Dev Runner lain masih berjalan (lock .n8n/runner.lock). Task tidak diubah.\\n\\nSTDOUT:\\n' + stdout + '\\n\\nSTDERR:\\n' + stderr,
    tags: ['dev-run', 'skipped'],
    task_key: task.key,
    source: 'n8n:dev-runner'
  }) } }];
}

if (exitCode === 0 && !error && !stdout.trim() && !stderr.trim()) {
  error = 'Runner selesai tanpa output; kemungkinan proses terhenti sebelum memulai.';
}

// Deteksi kuota/transien hanya saat run GAGAL; stdout/stderr run sukses bisa berisi
// konten repo (mis. output validator "kuota segmen") yang tidak boleh memicu stop.
let quota = false;
let transient = false;
if (exitCode !== 0 || error) {
  const fullText = [stdout, stderr, error, JSON.stringify(run.error || '')].join('\\n');
  const lower = fullText.toLowerCase();
  transient = /concurrency_limit|maksimal \\d+ stream|tunggu respons sebelumnya|reset (after|in) (?:\\d+\\s*[smhd]\\s*)+|upstream did not send response headers|service unavailable|bad gateway|gateway timeout|econnreset|etimedout|socket hang up|eai_again|enotfound|\\b(429|500|502|503|504)\\b/i.test(lower);
  const quotaPatterns = [
    /free_daily_cap_exceeded/,
    /budget exceeded/,
    /budget_exceeded/,
    /max budget/,
    /batas harian akun/,
    /insufficient[_ ]?quota/,
    /exceeded your current quota/,
    /quota (habis|exceeded|terlampaui)/,
    /insufficient (balance|funds|credits?)/,
    /out of credits?/,
    /invalid[_ ]?api[_ ]?key/,
    /authentication_error/,
    /payment required/,
    /\\b(401|402)\\b/
  ];
  for (const pattern of quotaPatterns) {
    if (pattern.test(lower)) { quota = true; break; }
  }
  if (transient && !quota) quota = false;
}

let outcome = 'blocked';
let nextAction = 'continue';
let status = 'blocked';
let updateGate = null;
if (quota) {
  outcome = 'quota';
  nextAction = 'stop_quota';
  status = 'in_progress';
} else if (transient) {
  outcome = 'transient';
  nextAction = 'continue';
  status = 'in_progress';
} else if (exitCode === 0 && !error) {
  // Gate verifikasi: implementasi dianggap selesai hanya bila test app lulus DAN deploy sehat.
  // Test + deploy/healthcheck lulus -> done agar loop berjalan sampai habis; review manusia di staging.
  const testRun = $('Jalankan Test').first().json || {};
  const testExit = Number(testRun.exitCode == null ? 1 : testRun.exitCode);
  const testOut = String(testRun.stdout || '').slice(-2000);
  if (testExit !== 0) {
    outcome = 'test_failed';
    nextAction = 'continue';
    status = 'ready';
    error = 'Test gagal (exit=' + testExit + '). Task dikembalikan ke ready untuk diperbaiki.';
    updateGate = { gate: 'tests', gate_exit_code: testExit, gate_output_tail: testOut };
  } else {
    const deployRun = $('Deploy App').first().json || {};
    const deployExit = Number(deployRun.exitCode == null ? 1 : deployRun.exitCode);
    const deployOut = String(deployRun.stdout || deployRun.stderr || '').slice(-1500);
    if (deployExit === 0) {
      outcome = 'done';
      nextAction = 'continue';
      status = 'done';
    } else {
      outcome = 'deploy_failed';
      nextAction = 'continue';
      status = 'ready';
      error = 'Deploy gagal (exit=' + deployExit + '). Task dikembalikan ke ready untuk diperbaiki.';
    }
    updateGate = { gate: 'deploy', gate_exit_code: deployExit, gate_output_tail: deployOut };
  }
  // Batasi retry otomatis: 3x gagal gate -> blocked agar tidak membakar kuota tanpa akhir.
  // Counter diwarisi dari result task (dipertahankan 02 saat mulai) lalu dinaikkan tiap percobaan.
  const prevAttempts = Number((task.result && task.result.gate_attempts) || 0);
  updateGate.gate_attempts = prevAttempts + 1;
  if (status === 'ready' && prevAttempts + 1 >= 3) {
    status = 'blocked';
    outcome = 'gate_blocked';
    error = error + ' Sudah 3 percobaan; butuh perbaikan manual.';
  }
}

const logText = 'outcome=' + outcome
  + '\\nexit=' + exitCode
  + '\\n\\nSTDOUT:\\n' + stdout
  + '\\n\\nSTDERR:\\n' + stderr
  + (error ? '\\n\\nERROR:\\n' + error : '');

const updateBody = {
  action: 'task.update',
  project: 'saas-umkm',
  key: task.key,
  result: {
    runner: 'opencode',
    outcome: outcome,
    exit_code: exitCode,
    error: error,
    stdout_tail: stdout,
    stderr_tail: stderr,
    finished_at: new Date().toISOString(),
    ...(updateGate || {})
  }
};
// Saat kuota habis / rate limit sementara, task tetap in_progress agar bisa dilanjutkan/diulang.
if (outcome !== 'quota' && outcome !== 'transient') updateBody.status = status;

return [
  { json: { label: 'status', outcome: outcome, nextAction: nextAction, body: clean(updateBody) } },
  { json: { label: 'log', outcome: outcome, nextAction: nextAction, body: clean({
    action: 'memory.save',
    project: 'saas-umkm',
    kind: 'log',
    title: 'Dev run ' + task.key + ' (' + outcome + ')',
    content: logText,
    tags: ['dev-run'],
    task_key: task.key,
    source: 'n8n:dev-runner'
  }) } }
];
`;

const summaryCode = `
const meta = $('Susun Hasil').first().json || {};
const results = $input.all().map(function (item) { return item.json || {}; });
const ok = results.filter(function (row) { return row.ok === true; }).length;
const ctx = $('Siapkan Perintah').first().json;
const task = ctx.task || {};
const outcome = meta.outcome || 'unknown';
const nextAction = meta.nextAction || 'busy';
let message;

if (outcome === 'quota') {
  message = '⛔ Token/kuota habis saat mengerjakan ' + task.key + '. Task dipertahankan in_progress. Otomasi 02–06 dihentikan otomatis (bot tetap aktif). Perbaiki kuota lalu kirim /resume.';
} else if (outcome === 'transient') {
  message = '⏳ Rate limit sementara saat mengerjakan ' + task.key + '. Task dipertahankan in_progress dan akan dicoba ulang otomatis.';
} else if (outcome === 'busy') {
  message = '⏭️ Dev run ' + task.key + ' dilewati karena runner lain masih sibuk.';
} else if (outcome === 'done') {
  message = '✅ Task ' + task.key + ' selesai dikerjakan dan test + deploy lulus (done). Melanjutkan task berikutnya otomatis.';
} else if (outcome === 'test_failed') {
  message = '🔁 Task ' + task.key + ' dikembalikan ke ready: test gagal setelah implementasi. Dikerjakan ulang otomatis.';
} else if (outcome === 'deploy_failed') {
  message = '🔁 Task ' + task.key + ' dikembalikan ke ready: deploy/healthcheck gagal. Dikerjakan ulang otomatis.';
} else if (outcome === 'gate_blocked') {
  message = '⛔ Task ' + task.key + ' blocked: gagal 3x berturut-turut di gate (test/deploy). Butuh perbaikan manual.';
} else {
  message = '⚠️ Task ' + task.key + ' gagal/blocked. Melanjutkan task berikutnya otomatis.';
}

return [{ json: {
  ok: ok === results.length && results.length > 0,
  task: ctx.task ? ctx.task.key : null,
  writes_ok: ok,
  writes_total: results.length,
  outcome: outcome,
  nextAction: nextAction,
  message: message
} }];
`;

const nodes = [
  sticky(
    [
      '## Dev Runner (loop otonom)',
      'Menjalankan `opencode run` di repo untuk mengerjakan task yang sedang aktif,',
      'lalu menyimpan log dan memindahkan task ke `done`/`blocked`.',
      '',
      'Dipicu otomatis oleh `02 - Dev Orchestrator` setelah plan tersimpan.',
      'Setelah selesai, node `Picu Orchestrator` memicu 02 lagi untuk task berikutnya',
      '(loop berjalan terus tanpa menunggu jadwal jam).',
      '',
      'Loop berhenti otomatis hanya bila:',
      '- tidak ada task terbuka (ditangani 02), atau',
      '- token/kuota habis (`free_daily_cap_exceeded`, 401/402, dsb): task dibiarkan',
      '  `in_progress`, workflow 02–06 di-unpublish (bot 07 tetap aktif), dan Telegram diberi peringatan.',
      'Rate limit sementara dan error upstream 5xx tidak menghentikan loop:',
      'task dibiarkan `in_progress` dan dicoba ulang otomatis.',
      'Bila masih ada task terbuka tetapi tidak bisa diambil (mis. runner sibuk),',
      '02 menunggu 2 menit lalu mencoba lagi, tidak menghentikan loop.',
      '',
      'Manual: webhook `POST /webhook/umkm/dev/run`.',
      '',
      '**Peringatan:** hanya untuk repo tepercaya; `opencode` persisten di volume n8n;',
      'repo wajib writable oleh user container; tidak commit/push otomatis.',
    ].join('\n'),
    [0, 0],
    540,
    380,
    3,
  ),
  node('Jalankan Manual', 'n8n-nodes-base.manualTrigger', 1, {}, [0, 260]),
  node(
    'Webhook Dev Run',
    'n8n-nodes-base.webhook',
    2,
    { httpMethod: 'POST', path: 'umkm/dev/run', responseMode: 'onReceived', options: {} },
    [0, 400],
  ),
  httpMemory(
    'Ambil Task Berikutnya',
    '={{ JSON.stringify({ action: "task.next", project: "saas-umkm" }) }}',
    [280, 340],
  ),
  node(
    'Ada Task?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [
          {
            id: 'has-task',
            leftValue: '={{ Boolean($json.task && $json.task.id) }}',
            rightValue: '',
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
        combinator: 'and',
      },
      options: {},
    },
    [540, 340],
  ),
  code('Siapkan Perintah', commandCode, [800, 240]),
  node(
    'Jalankan Opencode',
    'n8n-nodes-base.executeCommand',
    1,
    { command: '={{ $json.command }}', executeOnce: true },
    [1060, 240],
    {
      onError: 'continueRegularOutput',
      notes: 'onError continue agar kegagalan CLI tetap tercatat sebagai task blocked + log.',
    },
  ),
  node(
    'Jalankan Test',
    'n8n-nodes-base.executeCommand',
    1,
    { command: 'cd "$UMKM_REPO_DIR/app" && timeout 600 node --test server.test.js', executeOnce: true },
    [1320, 100],
    {
      onError: 'continueRegularOutput',
      notes: 'Gate verifikasi: test app harus lulus sebelum task masuk done.',
    },
  ),
  node(
    'Deploy App',
    'n8n-nodes-base.executeCommand',
    1,
    { command: 'cd "$UMKM_REPO_DIR" && timeout 120 node tools/deploy-app.mjs', executeOnce: true },
    [1580, 100],
    {
      onError: 'continueRegularOutput',
      notes: 'Gate deploy: app dijalankan ulang + healthcheck /api/v1/ready (DB siap, pid cocok).',
    },
  ),
  code('Susun Hasil', resultCode, [1840, 240]),
  httpMemory('Tulis ke Memori', '={{ JSON.stringify($json.body) }}', [1580, 240]),
  code('Ringkasan', summaryCode, [1840, 240]),
  node(
    'Notifikasi Telegram',
    'n8n-nodes-base.telegram',
    1.2,
    {
      chatId: '={{ $env.TELEGRAM_CHAT_ID }}',
      text: '={{ $json.message }}',
      additionalFields: {},
    },
    [2100, 240],
    {
      credentials: CREDENTIALS.telegram,
      retryOnFail: true,
      maxTries: 3,
      waitBetweenTries: 5000,
      onError: 'continueRegularOutput',
      notes: 'Notifikasi Telegram. Gagal kirim (mis. DNS EAI_AGAIN) tidak boleh menghentikan loop.',
    },
  ),
  node(
    'Lanjut?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [
          {
            id: 'continue-loop',
            leftValue: '={{ $(\'Ringkasan\').first().json.nextAction === "continue" }}',
            rightValue: '',
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
        combinator: 'and',
      },
      options: {},
    },
    [2360, 240],
  ),
  node(
    'Picu Orchestrator',
    'n8n-nodes-base.httpRequest',
    4.2,
    {
      method: 'POST',
      url: '={{ $env.UMKM_ORCHESTRATE_URL || "http://localhost:5678/webhook/umkm/orchestrate" }}',
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={}',
      options: { timeout: 15000 },
    },
    [2620, 180],
    {
      onError: 'continueRegularOutput',
      notes: 'Mulai siklus berikutnya secara async (02 memakai responseMode onReceived).',
    },
  ),
  node(
    'Stop Kuota?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [
          {
            id: 'stop-quota',
            leftValue: '={{ $(\'Ringkasan\').first().json.nextAction === "stop_quota" }}',
            rightValue: '',
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
        combinator: 'and',
      },
      options: {},
    },
    [2620, 420],
  ),
  node(
    'Hentikan Otomasi',
    'n8n-nodes-base.executeCommand',
    1,
    { command: STOP_AUTOMATION_COMMAND, executeOnce: true },
    [2880, 400],
    { onError: 'continueRegularOutput', notes: 'Hentikan otomasi 02–06 saat token/kuota habis; bot 07 tetap aktif.' },
  ),
  node('Selesai', 'n8n-nodes-base.noOp', 1, {}, [2880, 560]),
  node('Tidak Ada Task', 'n8n-nodes-base.noOp', 1, {}, [800, 560]),
];

const connections = {};
link(connections, 'Jalankan Manual', 'Ambil Task Berikutnya');
link(connections, 'Webhook Dev Run', 'Ambil Task Berikutnya');
link(connections, 'Ambil Task Berikutnya', 'Ada Task?');
link(connections, 'Ada Task?', 'Siapkan Perintah', { output: 0 });
link(connections, 'Ada Task?', 'Tidak Ada Task', { output: 1 });
link(connections, 'Siapkan Perintah', 'Jalankan Opencode');
link(connections, 'Jalankan Opencode', 'Jalankan Test');
link(connections, 'Jalankan Test', 'Deploy App');
link(connections, 'Deploy App', 'Susun Hasil');
link(connections, 'Susun Hasil', 'Tulis ke Memori');
link(connections, 'Tulis ke Memori', 'Ringkasan');
link(connections, 'Ringkasan', 'Notifikasi Telegram');
link(connections, 'Notifikasi Telegram', 'Lanjut?');
link(connections, 'Lanjut?', 'Picu Orchestrator', { output: 0 });
link(connections, 'Lanjut?', 'Stop Kuota?', { output: 1 });
link(connections, 'Stop Kuota?', 'Hentikan Otomasi', { output: 0 });
link(connections, 'Stop Kuota?', 'Selesai', { output: 1 });

save('06-dev-runner.json', workflow('06 - Dev Runner (Opsional)', nodes, connections, { errorWorkflow: ERROR_WORKFLOW_ID }));
