import { CREDENTIALS, ERROR_WORKFLOW_ID, MODEL, code, httpMemory, link, node, save, sticky, workflow } from './lib.mjs';

const prepareCode = `
const stats = $input.first().json || {};
return [{ json: {
  prompt: 'Statistik 1 jam terakhir (JSON):\\n' + JSON.stringify(stats)
} }];
`;

const buildCode = `
const rawItem = $input.first().json || {};
const raw = String(rawItem.output || rawItem.text || '');
const stats = $('Ambil Statistik').first().json || {};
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

let review = null;
const start = raw.indexOf('{');
const end = raw.lastIndexOf('}');
if (start >= 0 && end > start) {
  try { review = JSON.parse(raw.slice(start, end + 1)); } catch (error) { review = null; }
}
if (!review || typeof review !== 'object' || Array.isArray(review)) {
  review = { summary: raw.trim(), wins: [], risks: [], focus_next_week: [], phase_updates: [], new_tasks: [] };
}
if (!Array.isArray(review.phase_updates)) review.phase_updates = [];
if (!Array.isArray(review.new_tasks)) review.new_tasks = [];

const date = new Date().toISOString().slice(0, 10);
const stamp = date.replace(/-/g, '');
const items = [];
const allowedStatus = ['planned', 'active', 'done', 'blocked', 'paused'];
function safeStatus(value) {
  const status = String(value || '').trim().toLowerCase();
  return allowedStatus.includes(status) ? status : null;
}
const allowedTypes = ['feature', 'bug', 'chore', 'research', 'docs', 'test', 'spike'];
function safeType(value) {
  const type = String(value || '').trim().toLowerCase();
  return allowedTypes.includes(type) ? type : 'feature';
}

items.push({ json: { label: 'retro', body: clean({
  action: 'memory.save',
  project: 'saas-umkm',
  kind: 'retro',
  title: 'Review Per Jam ' + date,
  content: JSON.stringify(review, null, 2),
  tags: ['retro', 'weekly'],
  source: 'n8n:weekly-review',
  metadata: {
    window_hours: 1,
    done: (stats.done_in_window || []).length,
    blocked: (stats.blocked || []).length
  }
}) } });

(review.phase_updates || []).slice(0, 8).forEach(function (change, index) {
  if (!change || typeof change !== 'object' || change.phase_seq == null) return;
  const body = { action: 'phase.update', project: 'saas-umkm', phase_seq: Number(change.phase_seq) };
  const status = safeStatus(change.status);
  if (status) body.status = status;
  if (change.progress != null) body.progress = Math.min(100, Math.max(0, Number(change.progress) || 0));
  if (change.goal) body.goal = String(change.goal);
  items.push({ json: { label: 'phase-' + change.phase_seq, body: clean(body) } });
});

(review.new_tasks || []).slice(0, 10).forEach(function (task, index) {
  if (!task || typeof task !== 'object' || !task.title) return;
  const body = {
    action: 'task.create',
    project: 'saas-umkm',
    key: 'WK-' + stamp + '-' + (index + 1),
    title: String(task.title),
    description: String(task.description || ''),
    type: safeType(task.type),
    priority: Math.min(Math.max(Number(task.priority) || 3, 1), 5),
    status: 'backlog',
    acceptance_criteria: task.acceptance_criteria || []
  };
  if (task.phase_seq != null) body.phase_seq = Number(task.phase_seq);
  if (task.estimate_hours != null) body.estimate_hours = Number(task.estimate_hours);
  items.push({ json: { label: 'task-' + (index + 1), body: clean(body) } });
});

return items;
`;

const summaryCode = `
const writes = $input.all().map(function (item) { return item.json || {}; });
const ok = writes.filter(function (row) { return row.ok === true; }).length;
return [{ json: {
  ok: ok === writes.length,
  writes_total: writes.length,
  writes_ok: ok,
  message: 'Review per jam tersimpan: retro, perubahan fase, dan task baru.'
} }];
`;

const systemPrompt = [
  'Kamu engineering manager untuk SaaS UMKM.',
  'Lakukan review progres per jam berbasis data: capai target, risiko, blocker, dan rencana berikutnya.',
  'Jangan mengarang angka. Gunakan hanya data yang diberikan.',
  'Jawab dalam Bahasa Indonesia.',
].join('\n');

const agentPrompt = [
  '=Lakukan review progres 1 jam terakhir proyek dari data ini:',
  '',
  '{{ $json.prompt }}',
  '',
  'Balas HANYA JSON valid tanpa markdown fence:',
  '{',
  '  "summary": "ringkasan 1 jam terakhir",',
  '  "wins": ["pencapaian"],',
  '  "risks": ["risiko"],',
  '  "focus_next_week": ["fokus berikutnya"],',
  '  "phase_updates": [{"phase_seq": 0, "status": "active", "progress": 20, "goal": "opsional"}],',
  '  "new_tasks": [{"title": "task", "description": "detail", "type": "feature", "priority": 2, "phase_seq": 0, "estimate_hours": 4, "acceptance_criteria": ["kriteria"]}]',
  '}',
  '',
  'Aturan: status fase salah satu dari planned/active/done/blocked/paused. Maksimal 10 task baru. Jangan menduplikasi task yang sudah ada.',
].join('\n');

const nodes = [
  sticky(
    [
      '## Review Per Jam',
      'Setiap 1 jam: analisis statistik 1 jam terakhir, tulis retro,',
      'sesuaikan progres/status fase, dan tambahkan task baru.',
      '',
      'Task baru diberi key `WK-YYYYMMDD-n` agar mudah dilacak.',
      'Auto-stop via workflow 08 saat kuota habis.',
    ].join('\n'),
    [0, 0],
    440,
    240,
    4,
  ),
  node('Jalankan Manual', 'n8n-nodes-base.manualTrigger', 1, {}, [0, 220]),
  node(
    'Jadwal 1 Jam',
    'n8n-nodes-base.scheduleTrigger',
    1.2,
    { rule: { interval: [{ field: 'hours', hoursInterval: 1, triggerAtMinute: 20 }] } },
    [0, 360],
  ),
  httpMemory(
    'Ambil Statistik',
    '={{ JSON.stringify({ action: "stats.get", project: "saas-umkm", window_hours: 1 }) }}',
    [280, 300],
  ),
  code('Susun Prompt', prepareCode, [540, 300]),
  node(
    'AI Review Mingguan',
    '@n8n/n8n-nodes-langchain.agent',
    1.7,
    {
      promptType: 'define',
      text: agentPrompt,
      options: { systemMessage: systemPrompt },
    },
    [800, 220],
    { retryOnFail: true, maxTries: 3, waitBetweenTries: 5000 },
  ),
  node(
    'OpenAI Chat Model',
    '@n8n/n8n-nodes-langchain.lmChatOpenAi',
    1.2,
    {
      model: MODEL,
      options: { temperature: 0.2 },
    },
    [800, 460],
    { credentials: CREDENTIALS.openAi, notes: '9router lokal (OpenAI-compatible).' },
  ),
  code('Susun Tulisan Memori', buildCode, [1060, 220]),
  httpMemory('Tulis ke Memori', '={{ JSON.stringify($json.body) }}', [1320, 220]),
  code('Ringkasan', summaryCode, [1580, 220]),
  node(
    'Notifikasi Telegram',
    'n8n-nodes-base.telegram',
    1.2,
    {
      chatId: '={{ $env.TELEGRAM_CHAT_ID }}',
      text: '={{ $json.message }}',
      additionalFields: {},
    },
    [1840, 220],
    { credentials: CREDENTIALS.telegram, notes: 'Notifikasi Telegram.' },
  ),
];

const connections = {};
link(connections, 'Jalankan Manual', 'Ambil Statistik');
link(connections, 'Jadwal 1 Jam', 'Ambil Statistik');
link(connections, 'Ambil Statistik', 'Susun Prompt');
link(connections, 'Susun Prompt', 'AI Review Mingguan');
link(connections, 'OpenAI Chat Model', 'AI Review Mingguan', { type: 'ai_languageModel' });
link(connections, 'AI Review Mingguan', 'Susun Tulisan Memori');
link(connections, 'Susun Tulisan Memori', 'Tulis ke Memori');
link(connections, 'Tulis ke Memori', 'Ringkasan');
link(connections, 'Ringkasan', 'Notifikasi Telegram');

save('04-weekly-review.json', workflow('04 - Weekly Review', nodes, connections, { errorWorkflow: ERROR_WORKFLOW_ID }));
