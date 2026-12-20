import { CREDENTIALS, ERROR_WORKFLOW_ID, MODEL, STOP_AUTOMATION_COMMAND, code, httpMemory, link, node, save, sticky, workflow } from './lib.mjs';

const prepareCode = `
const ctx = $input.first().json || {};
const task = ctx.next_task || null;
const counts = ctx.open_counts || {};
const open = Number(counts.backlog || 0) + Number(counts.ready || 0) + Number(counts.in_progress || 0);

if (!task || !task.id) {
  return [{ json: { hasTask: false, stopReason: open > 0 ? 'stuck' : 'done', openCounts: counts, contextText: 'Tidak ada task yang bisa dikerjakan.' } }];
}

const lines = [];
lines.push('PROYEK: ' + ((ctx.project && ctx.project.name) || 'SaaS UMKM'));
if (ctx.project && ctx.project.vision) lines.push('VISI: ' + ctx.project.vision);
lines.push('');
lines.push('ROADMAP:');
for (const p of (ctx.phases || [])) {
  lines.push('- Fase ' + p.seq + ' [' + p.status + ' ' + p.progress + '%] ' + p.title + ' — ' + (p.goal || ''));
}
lines.push('');
lines.push('TASK: ' + task.key + ' — ' + task.title);
lines.push('Tipe: ' + task.type + ' | Prioritas: ' + task.priority + ' | Status: ' + task.status);
if (task.phase_title) lines.push('Fase: ' + task.phase_seq + ' — ' + task.phase_title);
if (task.description) lines.push('Deskripsi: ' + task.description);
if (task.acceptance_criteria) lines.push('Acceptance criteria: ' + JSON.stringify(task.acceptance_criteria));
lines.push('');
lines.push('MEMORI TERBARU:');
for (const m of (ctx.recent_memories || [])) {
  lines.push('- [' + m.kind + '] ' + (m.title || '(tanpa judul)') + ': ' + String(m.excerpt || '').slice(0, 300));
}
lines.push('');
lines.push('DOKUMEN TERSEDIA:');
for (const d of (ctx.documents || [])) {
  lines.push('- ' + d.path + ' (' + d.chars + ' karakter)');
}

return [{ json: { hasTask: true, task: task, contextText: lines.join('\\n') } }];
`;

const checkAiCode = `
const item = $input.first().json || {};
const raw = String(item.output || item.text || '').trim();
const err = item.error ? String(item.error.message || item.error) : '';
const text = (err + ' ' + raw).toLowerCase();

// Provider sering membungkus 401/429 dengan "reset after 1m 12s" — itu rate limit sementara,
// bukan kuota habis; jangan hentikan otomasi untuk kasus ini.
const transient = /concurrency_limit|maksimal \\d+ stream|tunggu respons sebelumnya|reset (after|in)\\s*(?:\\d+\\s*[smhd]\\s*)+|upstream did not send response headers|service unavailable|bad gateway|gateway timeout|econnreset|etimedout|socket hang up|eai_again|enotfound|\\b50[234]\\b/.test(text);

// Kuota/kredensial habis tetap harus berhenti (ditangani 08), jangan retry selamanya.
const quota = /free_daily_cap_exceeded|budget exceeded|budget_exceeded|max budget|insufficient[_ ]?quota|exceeded your current quota|quota (habis|exceeded|terlampaui)|insufficient (balance|funds|credits?)|out of credits?|invalid[_ ]?api[_ ]?key|authentication_error|payment required|\\b(401|402)\\b/.test(text);

// "reset after ..." = rate limit sementara dari provider, bukan kuota habis. Jangan hentikan otomasi;
// tunggu lalu ulangi. Hanya 401/402/kredensial yang benar-benar tanpa reset yang dianggap kuota.
if (!raw && quota && !transient) {
  throw new Error('Kuota/kredensial AI habis: ' + (err || raw).slice(0, 500));
}

return [{ json: {
  ok: Boolean(raw),
  retry: !raw && (!quota || transient),
  error: err.slice(0, 500)
} }];
`;

const parseCode = `
// Output AI dibawa node "AI Tech Lead"; "AI Berhasil?" hanya meneruskan status ok/retry/error.
// Baca langsung dari AI Tech Lead agar isi rencana tidak hilang.
const ai = $('AI Tech Lead').first().json || {};
const item = $input.first().json || {};
const raw = String(ai.output || ai.text || item.output || item.text || '');
let plan = null;

const start = raw.indexOf('{');
const end = raw.lastIndexOf('}');
if (start >= 0 && end > start) {
  try {
    plan = JSON.parse(raw.slice(start, end + 1));
  } catch (error) {
    plan = null;
  }
}

if (!plan || typeof plan !== 'object' || Array.isArray(plan)) {
  plan = { summary: raw.trim(), steps: [], acceptance_criteria: [], risks: [], subtasks: [], memory_notes: [] };
}
// Output AI kosong/error ditangani node "AI Berhasil?" sebelum parse (retry), bukan di sini.
if (!Array.isArray(plan.steps)) plan.steps = [];
if (!Array.isArray(plan.subtasks)) plan.subtasks = [];
if (!Array.isArray(plan.memory_notes)) plan.memory_notes = [];
if (!Array.isArray(plan.risks)) plan.risks = [];
if (!Array.isArray(plan.acceptance_criteria)) plan.acceptance_criteria = [];

return [{ json: { plan: plan, raw: raw } }];
`;

const writeCode = `
const ctx = $('Siapkan Prompt').first().json;
const plan = $input.first().json.plan;
const task = ctx.task;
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

const items = [];

items.push({ json: { label: 'spec', body: clean({
  action: 'memory.save',
  project: 'saas-umkm',
  kind: 'spec',
  title: 'Spec ' + task.key + ': ' + task.title,
  content: JSON.stringify(plan, null, 2),
  tags: ['spec', 'phase-' + (task.phase_seq == null ? 'na' : task.phase_seq)],
  task_key: task.key,
  source: 'n8n:dev-orchestrator',
  metadata: { plan_summary: plan.summary || '' }
}) } });

items.push({ json: { label: 'status', body: clean({
  action: 'task.update',
  project: 'saas-umkm',
  key: task.key,
  status: 'in_progress',
  result: {
    ...(task.result || {}),
    plan_summary: plan.summary || '',
    steps: (plan.steps || []).length,
    gate_attempts: Number((task.result && task.result.gate_attempts) || 0),
    started_at: new Date().toISOString()
  }
}) } });

const allowedTypes = ['feature', 'bug', 'chore', 'research', 'docs', 'test', 'spike'];
function safeType(value) {
  const type = String(value || '').trim().toLowerCase();
  return allowedTypes.includes(type) ? type : 'feature';
}

(plan.subtasks || []).slice(0, 8).forEach(function (subtask, index) {
  if (!subtask || typeof subtask !== 'object') return;
  items.push({ json: { label: 'subtask-' + (index + 1), body: clean({
    action: 'task.create',
    project: 'saas-umkm',
    key: task.key + '.' + (index + 1),
    phase_id: task.phase_id,
    title: subtask.title || ('Subtask ' + (index + 1) + ' ' + task.key),
    description: subtask.detail || subtask.description || '',
    type: safeType(subtask.type),
    priority: Math.min(Math.max(Number(subtask.priority) || 3, 1), 5),
    estimate_hours: Number(subtask.estimate_hours) || null,
    status: 'backlog',
    acceptance_criteria: subtask.acceptance_criteria || []
  }) } });
});

(plan.memory_notes || []).slice(0, 5).forEach(function (note, index) {
  items.push({ json: { label: 'note-' + (index + 1), body: clean({
    action: 'memory.save',
    project: 'saas-umkm',
    kind: 'note',
    title: 'Catatan ' + task.key + ' #' + (index + 1),
    content: String(note),
    tags: ['plan'],
    task_key: task.key,
    source: 'n8n:dev-orchestrator'
  }) } });
});

return items;
`;

const summaryCode = `
const writes = $input.all().map(function (item) { return item.json || {}; });
const ok = writes.filter(function (row) { return row.ok === true; }).length;
const ctx = $('Siapkan Prompt').first().json;
const task = ctx.task || {};

return [{ json: {
  ok: ok === writes.length,
  task: task.key || null,
  task_title: task.title || null,
  writes_total: writes.length,
  writes_ok: ok,
  message: 'Spec disimpan, task dipindah ke in_progress, subtask dibuat.'
} }];
`;

const systemPrompt = [
  'Kamu adalah tech lead untuk produk SaaS UMKM Indonesia.',
  'Stack utama: Next.js + TypeScript, Prisma, PostgreSQL, Redis/BullMQ, Docker, Midtrans.',
  'Fokus pada MVP yang bisa dirilis cepat, aman untuk data keuangan, dan mudah dipakai pemilik UMKM.',
  'Selalu pertimbangkan multi-tenant, audit trail, idempotensi pembayaran, dan test.',
  'Jangan mengarang credential atau hasil pengujian. Tandai asumsi secara eksplisit.',
  'Jawab dalam Bahasa Indonesia.',
].join('\n');

const agentPrompt = [
  '=Konteks proyek dan task yang harus direncanakan:',
  '',
  '{{ $json.contextText }}',
  '',
  'Buat rencana implementasi yang bisa langsung dieksekusi developer.',
  'Balas HANYA JSON valid tanpa markdown fence, dengan bentuk:',
  '{',
  '  "summary": "ringkasan 2-3 kalimat",',
  '  "approach": "pendekatan teknis singkat",',
  '  "steps": [{"title": "langkah", "detail": "cara", "files": ["path/file.ts"]}],',
  '  "acceptance_criteria": ["kriteria terukur"],',
  '  "risks": ["risiko dan mitigasi"],',
  '  "subtasks": [{"title": "subtask", "detail": "detail", "type": "feature", "priority": 2, "estimate_hours": 4}],',
  '  "memory_notes": ["keputusan atau insight yang layak disimpan"]',
  '}',
  '',
  'Aturan: maksimal 8 subtask, prioritaskan vertical slice yang bisa dites, dan sebutkan file konkret bila memungkinkan.',
].join('\n');

const nodes = [
  sticky(
    [
      '## Dev Orchestrator (loop otonom)',
      'Mengambil task berikutnya dari Project Memory, meminta AI membuat rencana,',
      'lalu menyimpan spec + memindahkan task ke `in_progress`,',
      'dan memicu `06 - Dev Runner` lewat webhook untuk mulai mengerjakan task.',
      '',
      '**Loop berjalan terus-menerus tanpa jeda jam:** setiap kali 06 selesai,',
      '06 memicu ulang webhook ini untuk mengambil task berikutnya.',
      'Loop berhenti otomatis hanya bila:',
      '- tidak ada task terbuka (`backlog`/`ready`/`in_progress`) sama sekali, atau',
      '- token/kuota AI habis.',
      'Masih ada task tapi tak bisa diambil (runner sibuk): 02 menunggu 2 menit lalu mencoba lagi, tidak berhenti.',
      'Error upstream 5xx / timeout provider AI = sementara (08 tidak menghentikan otomasi).',
      'Saat berhenti, workflow 02–06 di-unpublish (bot 07 tetap aktif) dan notifikasi dikirim ke Telegram.',
      '',
      'Mulai/resume loop: `make start` atau `make resume`.',
      'Tidak ada jadwal per jam agar tidak terjadi trigger ganda saat loop aktif.',
      '',
      'Webhook: `POST /webhook/umkm/orchestrate`',
    ].join('\n'),
    [0, 0],
    520,
    300,
    4,
  ),
  node('Jalankan Manual', 'n8n-nodes-base.manualTrigger', 1, {}, [0, 220]),
  node(
    'Webhook Orchestrator',
    'n8n-nodes-base.webhook',
    2,
    { httpMethod: 'POST', path: 'umkm/orchestrate', responseMode: 'onReceived', options: {} },
    [0, 360],
  ),
  node(
    'Probe Loop',
    'n8n-nodes-base.executeCommand',
    1,
    { command: 'cd "$UMKM_REPO_DIR" && mkdir -p .n8n && ( flock -n 9 || exit 76 ) 9>.n8n/runner.lock' },
    [280, 360],
    {
      onError: 'continueRegularOutput',
      notes: 'Cegah rantai loop ganda: exit 76 bila Dev Runner masih berjalan.',
    },
  ),
  node(
    'Runner Sibuk?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [
          {
            id: 'runner-busy',
            leftValue: '={{ Number($json.exitCode) === 76 }}',
            rightValue: '',
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
        combinator: 'and',
      },
      options: {},
    },
    [540, 360],
  ),
  node('Loop Sudah Jalan', 'n8n-nodes-base.noOp', 1, {}, [800, 620]),
  httpMemory(
    'Ambil Konteks',
    '={{ JSON.stringify({ action: "context.get", project: "saas-umkm" }) }}',
    [280, 360],
  ),
  code('Siapkan Prompt', prepareCode, [540, 360]),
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
            leftValue: '={{ $json.hasTask }}',
            rightValue: '',
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
        combinator: 'and',
      },
      options: {},
    },
    [800, 360],
  ),
  node(
    'AI Tech Lead',
    '@n8n/n8n-nodes-langchain.agent',
    1.7,
    {
      promptType: 'define',
      text: agentPrompt,
      options: { systemMessage: systemPrompt },
    },
    [1060, 220],
    { retryOnFail: true, maxTries: 3, waitBetweenTries: 5000, onError: 'continueRegularOutput' },
  ),
  node(
    'OpenAI Chat Model',
    '@n8n/n8n-nodes-langchain.lmChatOpenAi',
    1.2,
    {
      model: MODEL,
      options: { temperature: 0.2 },
    },
    [1060, 480],
    { credentials: CREDENTIALS.openAi, notes: '9router lokal (OpenAI-compatible).' },
  ),
  code('AI Berhasil?', checkAiCode, [1320, 220]),
  node(
    'Tunggu Retry AI',
    'n8n-nodes-base.wait',
    1.1,
    { resume: 'timeInterval', amount: 60, unit: 'seconds' },
    [1580, 80],
    { notes: 'Error API model (bukan kuota): tunggu lalu ulangi siklus, jangan hentikan loop.' },
  ),
  node(
    'Coba Lagi Orchestrator',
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
    [1840, 80],
    { onError: 'continueRegularOutput', notes: 'Retry otomatis setelah error API model sementara.' },
  ),
  code('Parse Rencana', parseCode, [1580, 240]),
  code('Susun Tulisan Memori', writeCode, [1580, 220]),
  httpMemory('Tulis ke Memori', '={{ JSON.stringify($json.body) }}', [1840, 220]),
  code('Ringkasan Run', summaryCode, [2100, 220]),
  node(
    'Notifikasi Telegram',
    'n8n-nodes-base.telegram',
    1.2,
    {
      chatId: '={{ $env.TELEGRAM_CHAT_ID }}',
      text: '=Orchestrator selesai.\\nTask: {{ $json.task }} — {{ $json.task_title }}\\nTulisan: {{ $json.writes_ok }}/{{ $json.writes_total }}',
      additionalFields: {},
    },
    [2360, 220],
    {
      credentials: CREDENTIALS.telegram,
      onError: 'continueRegularOutput',
      notes: 'Notifikasi Telegram. Kegagalan kirim (mis. DNS EAI_AGAIN) tidak boleh menghentikan loop.',
    },
  ),
  node(
    'Picu Dev Runner',
    'n8n-nodes-base.httpRequest',
    4.2,
    {
      method: 'POST',
      url: '={{ $env.UMKM_DEV_RUN_URL || "http://localhost:5678/webhook/umkm/dev/run" }}',
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={}',
      options: { timeout: 15000 },
    },
    [2620, 220],
    {
      onError: 'continueRegularOutput',
      notes: 'Picu 06 Dev Runner secara async setelah spec/plan tersimpan.',
    },
  ),
  node('Tidak Ada Task', 'n8n-nodes-base.noOp', 1, {}, [1060, 620]),
  node(
    'Masih Ada Task Terbuka?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [
          {
            id: 'stuck',
            leftValue: '={{ $(\'Siapkan Prompt\').first().json.stopReason === "stuck" }}',
            rightValue: '',
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
        combinator: 'and',
      },
      options: {},
    },
    [1320, 620],
  ),
  node(
    'Tunggu & Coba Lagi',
    'n8n-nodes-base.wait',
    1.1,
    { resume: 'timeInterval', amount: 120, unit: 'seconds' },
    [1580, 760],
    { notes: 'Task terbuka tapi tidak bisa diambil (mis. semua in_progress terkunci runner). Coba lagi, jangan hentikan loop.' },
  ),
  node(
    'Coba Lagi Setelah Jeda',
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
    [1840, 760],
    { onError: 'continueRegularOutput', notes: 'Cek ulang setelah jeda; loop tidak dihentikan hanya karena runner masih sibuk.' },
  ),
  httpMemory(
    'Catat Selesai',
    '={{ JSON.stringify({ action: "event.log", project: "saas-umkm", type: "automation.completed", payload: { reason: "no_open_tasks", workflow: "02-dev-orchestrator" } }) }}',
    [1580, 560],
    { onError: 'continueRegularOutput' },
  ),
  node(
    'Notifikasi Selesai',
    'n8n-nodes-base.telegram',
    1.2,
    {
      chatId: '={{ $env.TELEGRAM_CHAT_ID }}',
      text: '=✅ Loop otomasi selesai: tidak ada task terbuka (backlog/ready/in_progress).\n\nWorkflow 02–06 dihentikan otomatis (bot tetap aktif). Task berstatus review/blocked tetap tersimpan untuk diperiksa manusia.\n\nKirim /resume di Telegram atau jalankan make resume untuk memulai loop lagi.',
      additionalFields: {},
    },
    [1840, 560],
    { credentials: CREDENTIALS.telegram, onError: 'continueRegularOutput' },
  ),
  node(
    'Hentikan Otomasi',
    'n8n-nodes-base.executeCommand',
    1,
    { command: STOP_AUTOMATION_COMMAND, executeOnce: true },
    [2100, 560],
    { onError: 'continueRegularOutput', notes: 'Hentikan otomasi 02–06 saat tidak ada task terbuka; bot 07 tetap aktif.' },
  ),
];

const connections = {};
link(connections, 'Jalankan Manual', 'Ambil Konteks');
link(connections, 'Webhook Orchestrator', 'Probe Loop');
link(connections, 'Probe Loop', 'Runner Sibuk?');
link(connections, 'Runner Sibuk?', 'Loop Sudah Jalan', { output: 0 });
link(connections, 'Runner Sibuk?', 'Ambil Konteks', { output: 1 });
link(connections, 'Ambil Konteks', 'Siapkan Prompt');
link(connections, 'Siapkan Prompt', 'Ada Task?');
link(connections, 'Ada Task?', 'AI Tech Lead', { output: 0 });
link(connections, 'Ada Task?', 'Tidak Ada Task', { output: 1 });
link(connections, 'Tidak Ada Task', 'Masih Ada Task Terbuka?');
link(connections, 'Masih Ada Task Terbuka?', 'Tunggu & Coba Lagi', { output: 0 });
link(connections, 'Masih Ada Task Terbuka?', 'Catat Selesai', { output: 1 });
link(connections, 'Tunggu & Coba Lagi', 'Coba Lagi Setelah Jeda');
link(connections, 'Catat Selesai', 'Notifikasi Selesai');
link(connections, 'Notifikasi Selesai', 'Hentikan Otomasi');
link(connections, 'AI Tech Lead', 'AI Berhasil?');
link(connections, 'AI Berhasil?', 'Parse Rencana', { output: 0 });
link(connections, 'AI Berhasil?', 'Tunggu Retry AI', { output: 1 });
link(connections, 'Tunggu Retry AI', 'Coba Lagi Orchestrator');
link(connections, 'OpenAI Chat Model', 'AI Tech Lead', { type: 'ai_languageModel' });
link(connections, 'Parse Rencana', 'Susun Tulisan Memori');
link(connections, 'Susun Tulisan Memori', 'Tulis ke Memori');
link(connections, 'Tulis ke Memori', 'Ringkasan Run');
link(connections, 'Ringkasan Run', 'Notifikasi Telegram');
link(connections, 'Notifikasi Telegram', 'Picu Dev Runner');

save(
  '02-dev-orchestrator.json',
  workflow('02 - Dev Orchestrator', nodes, connections, { errorWorkflow: ERROR_WORKFLOW_ID }),
);
