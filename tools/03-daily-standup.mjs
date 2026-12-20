import { CREDENTIALS, ERROR_WORKFLOW_ID, MODEL, code, httpMemory, link, node, save, sticky, workflow } from './lib.mjs';

const prepareCode = `
const stats = $input.first().json || {};
const lines = [];
lines.push('Tanggal: ' + new Date().toISOString().slice(0, 10));
lines.push('Statistik proyek dalam 1 jam terakhir (JSON):');
lines.push(JSON.stringify(stats));
return [{ json: { prompt: lines.join('\\n'), stats: stats } }];
`;

const outputCode = `
const out = $input.first().json || {};
const text = String(out.output || out.text || '').trim();
const stats = $('Ambil Statistik').first().json || {};
const date = new Date().toISOString().slice(0, 10);
const content = text || 'Standup tidak menghasilkan teks.';

return [{ json: {
  date: date,
  content: content,
  body: {
    action: 'memory.save',
    project: 'saas-umkm',
    kind: 'standup',
    title: 'Standup ' + date,
    content: content,
    tags: ['standup'],
    source: 'n8n:daily-standup',
    metadata: {
      window_hours: 1,
      done: (stats.done_in_window || []).length,
      in_progress: (stats.in_progress || []).length,
      blocked: (stats.blocked || []).length
    }
  }
} }];
`;

const summaryCode = `
const saved = $input.first().json || {};
return [{ json: {
  ok: saved.ok === true,
  memory_id: saved.memory_id || null,
  message: 'Ringkasan per jam tersimpan di memori proyek.'
} }];
`;

const systemPrompt = [
  'Kamu project manager teknik untuk SaaS UMKM.',
  'Tulis ringkasan progres per jam dalam Bahasa Indonesia yang ringkas dan faktual.',
  'Jangan mengarang angka atau task yang tidak ada di data.',
  'Gunakan heading markdown: Selesai, Sedang dikerjakan, Blocker, Fokus berikutnya, Risiko.',
].join('\n');

const agentPrompt = [
  '=Buat ringkasan progres 1 jam terakhir dari data berikut:',
  '',
  '{{ $json.prompt }}',
  '',
  'Format maksimal 12 baris. Jika sebuah bagian kosong, tulis "Tidak ada".',
].join('\n');

const nodes = [
  sticky(
    [
      '## Standup Per Jam',
      'Setiap 1 jam: ambil statistik 1 jam terakhir, minta AI menulis ringkasan,',
      'lalu simpan sebagai memori `standup` agar konteks proyek selalu segar.',
      '',
      'Manual trigger tersedia untuk uji coba.',
      'Notifikasi Telegram aktif. Auto-stop via workflow 08 saat kuota habis.',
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
    { rule: { interval: [{ field: 'hours', hoursInterval: 1, triggerAtMinute: 10 }] } },
    [0, 360],
  ),
  httpMemory(
    'Ambil Statistik',
    '={{ JSON.stringify({ action: "stats.get", project: "saas-umkm", window_hours: 1 }) }}',
    [280, 300],
  ),
  code('Susun Prompt', prepareCode, [540, 300]),
  node(
    'AI Standup',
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
      options: { temperature: 0.3 },
    },
    [800, 460],
    { credentials: CREDENTIALS.openAi, notes: '9router lokal (OpenAI-compatible).' },
  ),
  code('Siapkan Memori', outputCode, [1060, 220]),
  httpMemory('Simpan Standup', '={{ JSON.stringify($json.body) }}', [1320, 220]),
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
link(connections, 'Susun Prompt', 'AI Standup');
link(connections, 'OpenAI Chat Model', 'AI Standup', { type: 'ai_languageModel' });
link(connections, 'AI Standup', 'Siapkan Memori');
link(connections, 'Siapkan Memori', 'Simpan Standup');
link(connections, 'Simpan Standup', 'Ringkasan');
link(connections, 'Ringkasan', 'Notifikasi Telegram');

save('03-daily-standup.json', workflow('03 - Daily Standup', nodes, connections, { errorWorkflow: ERROR_WORKFLOW_ID }));
