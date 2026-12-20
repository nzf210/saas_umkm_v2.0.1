import { CREDENTIALS, ERROR_WORKFLOW_ID, MODEL, code, httpMemory, link, node, save, sticky, workflow } from './lib.mjs';

const parseCode = `
const update = $input.first().json || {};
const message = update.message || update.edited_message || {};
const chat = message.chat || {};
const from = message.from || {};

const chatId = chat.id !== undefined && chat.id !== null ? String(chat.id) : '';
const text = String(message.text || '').trim();

const allowedList = String($env.TELEGRAM_CHAT_ID || '')
  .split(',')
  .map(function (value) { return value.trim(); })
  .filter(Boolean);

let allowed = true;
let denyReason = '';
if (!allowedList.length) {
  allowed = false;
  denyReason = 'Bot belum dikonfigurasi: isi TELEGRAM_CHAT_ID di .env lalu restart n8n.';
} else if (!chatId || !allowedList.includes(chatId)) {
  allowed = false;
  denyReason = 'Chat ini tidak diizinkan mengakses bot.';
}

let cmd = '';
let args = '';
let hint = '';

if (text.charAt(0) === '/') {
  const firstSpace = text.search(/\\s/);
  const head = firstSpace < 0 ? text : text.slice(0, firstSpace);
  args = firstSpace < 0 ? '' : text.slice(firstSpace + 1).trim();
  const raw = head.slice(1).split('@')[0].toLowerCase();
  const aliases = {
    start: 'start', mulai: 'start',
    resume: 'resume', lanjutkan: 'resume',
    stop: 'stop', hentikan: 'stop', pause: 'stop',
    next: 'next', lanjut: 'next', task: 'next',
    progress: 'progress', progres: 'progress', status: 'progress',
    roadmap: 'roadmap', peta: 'roadmap',
    stats: 'stats', statistik: 'stats',
    search: 'search', cari: 'search',
    ask: 'ask', tanya: 'ask', ai: 'ask'
  };
  cmd = aliases[raw] || 'help';
  if (!aliases[raw]) hint = 'Perintah /' + raw + ' tidak dikenal.';
} else if (text) {
  cmd = 'ask';
  args = text;
} else {
  cmd = 'help';
  hint = 'Kirim perintah teks, contoh /next atau /help.';
}

if ((cmd === 'search' || cmd === 'ask') && !args) {
  hint = cmd === 'search'
    ? 'Gunakan: /search <kata kunci>'
    : 'Gunakan: /ask <pertanyaan> atau kirim teks biasa.';
  cmd = 'help';
}

return [{ json: {
  chatId: chatId,
  allowed: allowed,
  denyReason: denyReason,
  cmd: cmd,
  args: args,
  hint: hint,
  fromName: from.username || from.first_name || null
} }];
`;

const helpCode = `
const input = $input.first().json || {};
const lines = [];
if (input.hint) lines.push(input.hint, '');
lines.push(
  'Bot Project Memory SaaS UMKM',
  '',
  'Kendali loop:',
  '/start - mulai/lanjutkan loop otonom (02 → 06 → 02)',
  '/resume - aktifkan 02-06 lalu mulai loop lagi',
  '/stop - hentikan otomasi 02-06 (bot, 01 & 08 tetap aktif)',
  '',
  'Perintah:',
  '/progress - progres proyek: sedang dikerjakan, blocked, selesai, standup terakhir',
  '/next - task berikutnya',
  '/roadmap - ringkasan fase dan progress',
  '/stats - statistik 7 hari terakhir',
  '/search <kata kunci> - cari memori dan dokumen',
  '/ask <pertanyaan> - tanya AI dengan konteks proyek',
  '/help - bantuan ini',
  '',
  'Kirim teks biasa untuk bertanya ke AI.'
);
return [{ json: {
  chatId: input.chatId,
  replyText: lines.join('\\n').slice(0, 3900)
} }];
`;

const controlCode = `
const input = $input.first().json || {};
const cmd = input.cmd;
const chatId = input.chatId;

// /start = mulai loop; /resume = publish 02-06 dulu lalu mulai; /stop = unpublish 02-06.
const ids = ['Ne2mN5r9BqoqOFPz','jhzg2tTxvunu1NSJ','uPEvhn8MivTTXQ7u','FlR50KDO97aK7yXp','vscFAQhZbFSiUEde'];
const orchestrate = $env.UMKM_ORCHESTRATE_URL || 'http://localhost:5678/webhook/umkm/orchestrate';
const kick = 'node -e \\'fetch(process.env.ORCH_URL,{method:"POST",headers:{"content-type":"application/json"},body:"{}"}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\\'';

let command;
let replyText;
if (cmd === 'stop') {
  command = 'for id in ' + ids.join(' ') + '; do timeout 60 n8n unpublish:workflow --id=$id 2>&1 || exit 1; done';
  replyText = '⏹️ Otomasi 02-06 dihentikan. Bot, 01 & 08 tetap aktif. Kirim /start untuk melanjutkan.';
} else {
  // /start dan /resume sama: publish 02-06 (idempoten) lalu mulai loop.
  command = 'for id in ' + ids.join(' ') + '; do timeout 60 n8n publish:workflow --id=$id 2>&1 || exit 1; done; sleep 5; ORCH_URL="' + orchestrate + '" ' + kick;
  replyText = '▶️ 02-06 aktif, loop dimulai. 02 mengambil task berikutnya dan memicu 06.';
}

return [{ json: { chatId: chatId, command: command, replyText: replyText } }];
`;

const controlResultCode = `
const run = $input.first().json || {};
const plan = $('Kendali Loop').first().json || {};
const exitCode = Number(run.exitCode == null ? 1 : run.exitCode);
const replyText = (exitCode === 0)
  ? plan.replyText
  : '⚠️ Perintah gagal (exit=' + exitCode + '):\\n' + String(run.stderr || run.stdout || run.error || '').slice(-600);

return [{ json: { chatId: plan.chatId, replyText: replyText } }];
`;

const prepareRequestCode = `
const input = $input.first().json || {};
const cmd = input.cmd;
let body = null;

if (cmd === 'next') {
  body = { action: 'task.next', project: 'saas-umkm' };
} else if (cmd === 'progress') {
  body = { action: 'stats.get', project: 'saas-umkm', window_days: 14 };
} else if (cmd === 'roadmap') {
  body = { action: 'roadmap.get', project: 'saas-umkm' };
} else if (cmd === 'stats') {
  body = { action: 'stats.get', project: 'saas-umkm', window_days: 7 };
} else if (cmd === 'search') {
  body = { action: 'memory.search', project: 'saas-umkm', query: input.args, limit: 6 };
}

return [{ json: { chatId: input.chatId, action: body ? body.action : null, cmd: input.cmd, body: body } }];
`;

const formatApiCode = `
const req = $('Siapkan Permintaan API').first().json || {};
const res = $input.first().json || {};
const action = req.action === 'stats.get' && req.cmd === 'progress' ? 'progress' : (req.action || '');
const lines = [];

function clip(value, max) {
  const text = String(value === null || value === undefined ? '' : value).replace(/\\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

if (action === 'task.next') {
  const task = res.task;
  if (!task) {
    lines.push('Tidak ada task terbuka.');
  } else {
    lines.push('Task berikutnya: ' + task.key);
    lines.push(task.title || '');
    lines.push('Status: ' + (task.status || '-') + ' | Prioritas: ' + (task.priority || '-'));
    if (task.phase_title) lines.push('Fase ' + task.phase_seq + ': ' + task.phase_title);
    if (task.description) lines.push('', clip(task.description, 600));
  }
} else if (action === 'roadmap.get') {
  const stats = res.stats || {};
  lines.push('Roadmap SaaS UMKM');
  lines.push('Total: ' + (stats.tasks_total || 0) + ' task | done: ' + (stats.tasks_done || 0) + ' | aktif: ' + (stats.tasks_active || 0) + ' | blocked: ' + (stats.tasks_blocked || 0));
  lines.push('');
  for (const phase of (res.phases || [])) {
    const tasks = phase.tasks || [];
    const done = tasks.filter(function (t) { return t.status === 'done'; }).length;
    lines.push('F' + phase.seq + ' ' + phase.title + ' — ' + (phase.progress || 0) + '% (' + done + '/' + tasks.length + ')');
  }
} else if (action === 'progress') {
  const byStatus = res.tasks_by_status || {};
  const project = res.project || {};
  lines.push('Progres proyek: ' + (project.name || 'saas-umkm'));
  lines.push('Task: ' + Object.keys(byStatus).map(function (k) { return k + '=' + byStatus[k]; }).join(', '));
  const active = res.in_progress || [];
  lines.push('Sedang dikerjakan (' + active.length + '):');
  if (!active.length) lines.push('- (tidak ada)');
  for (const t of active.slice(0, 10)) lines.push('- ' + t.key + ' ' + t.title + ' (F' + t.phase_seq + ', P' + t.priority + ')');
  const blocked = res.blocked || [];
  if (blocked.length) {
    lines.push('Blocked (' + blocked.length + '):');
    for (const t of blocked.slice(0, 10)) lines.push('- ' + t.key + ' ' + t.title + (t.result ? ' — ' + clip(t.result, 120) : ''));
  }
  const done = res.done_in_window || [];
  lines.push('Selesai ' + (res.window_days || 14) + ' hari: ' + done.length);
  for (const t of done.slice(0, 5)) lines.push('- ' + t.key + ' ' + t.title);
  const next = res.next_tasks || [];
  if (next.length) {
    lines.push('Berikutnya:');
    for (const t of next.slice(0, 5)) lines.push('- ' + t.key + ' ' + t.title + ' (' + t.status + ')');
  }
  if (res.last_standup) lines.push('Standup terakhir:', clip(res.last_standup, 600));
  else lines.push('Belum ada standup tercatat.');
} else if (action === 'stats.get') {
  const byStatus = res.tasks_by_status || {};
  lines.push('Statistik 7 hari terakhir');
  lines.push('Status task: ' + Object.keys(byStatus).map(function (k) { return k + '=' + byStatus[k]; }).join(', '));
  lines.push('Selesai 7 hari: ' + ((res.done_in_window || []).length));
  lines.push('Sedang dikerjakan: ' + ((res.in_progress || []).length) + ' | Blocked: ' + ((res.blocked || []).length));
  const next = res.next_tasks || [];
  if (next.length) {
    lines.push('', 'Berikutnya:');
    for (const t of next.slice(0, 5)) lines.push('- ' + t.key + ' ' + t.title + ' (' + t.status + ')');
  }
} else if (action === 'memory.search') {
  const items = res.items || [];
  lines.push('Hasil pencarian: "' + (res.query || req.body && req.body.query || '') + '"');
  if (!items.length) {
    lines.push('Tidak ada hasil.');
  } else {
    let index = 0;
    for (const item of items.slice(0, 6)) {
      index++;
      const source = item.origin === 'document' ? item.source : (item.kind || 'memory');
      lines.push('', index + '. [' + source + '] ' + (item.title || item.source || 'Tanpa judul'));
      lines.push('   ' + clip(item.content || '', 260));
    }
  }
} else {
  lines.push(clip(JSON.stringify(res), 3500));
}

if (res && res.ok === false) {
  lines.unshift('Permintaan gagal: ' + (res.error || 'unknown_error'), '');
}

return [{ json: {
  chatId: req.chatId,
  replyText: lines.join('\\n').slice(0, 3900)
} }];
`;

const aiPromptCode = `
const question = String($('Parse Pesan').first().json.args || '');
const res = $input.first().json || {};
const items = Array.isArray(res.items) ? res.items : [];
const stats = $('Ambil Progres').first().json || {};

const lines = [];
lines.push('Pertanyaan pengguna: ' + question);
lines.push('');
if (stats && stats.ok) {
  const byStatus = stats.tasks_by_status || {};
  lines.push('Ringkasan progres proyek saat ini:');
  lines.push('- Status task: ' + Object.keys(byStatus).map(function (k) { return k + '=' + byStatus[k]; }).join(', '));
  const active = stats.in_progress || [];
  if (active.length) lines.push('- Sedang dikerjakan: ' + active.map(function (t) { return t.key + ' ' + t.title; }).join('; '));
  const next = stats.next_tasks || [];
  if (next.length) lines.push('- Berikutnya: ' + next.slice(0, 5).map(function (t) { return t.key + ' ' + t.title + ' (' + t.status + ')'; }).join('; '));
  if (stats.last_standup) {
    lines.push('- Standup terakhir: ' + String(stats.last_standup).slice(0, 500));
  } else {
    lines.push('- Belum ada standup tercatat.');
  }
  lines.push('');
}
if (items.length) {
  lines.push('Konteks dari Project Memory:');
  let index = 0;
  for (const item of items.slice(0, 6)) {
    index++;
    const source = item.origin === 'document' ? item.source : (item.kind || 'memory');
    lines.push(index + '. [' + source + '] ' + (item.title || '') );
    lines.push(String(item.content || '').slice(0, 900));
    lines.push('');
  }
} else {
  lines.push('Tidak ada konteks yang cocok di Project Memory.');
}
lines.push('Jawab ringkas dalam Bahasa Indonesia. Sebutkan sumber bila memakai konteks. Jika informasi tidak ada di konteks, katakan tidak tahu.');

return [{ json: { prompt: lines.join('\\n') } }];
`;

const formatAiCode = `
const chatId = $('Parse Pesan').first().json.chatId;
const item = $input.first().json || {};
const reply = String(item.output || item.text || '').trim() || '(tidak ada jawaban)';
return [{ json: { chatId: chatId, replyText: reply.slice(0, 3900) } }];
`;

const systemPrompt = [
  'Kamu asisten project manager untuk proyek SaaS UMKM.',
  'Gunakan hanya konteks Project Memory yang diberikan. Jangan mengarang angka, task, atau keputusan.',
  'Jawab ringkas dalam Bahasa Indonesia, maksimal 12 baris, tanpa markdown rumit.',
].join('\n');

const sanitizeCode = `
const input = $input.first().json || {};
const LIMIT = 3900;
let text = String(input.replyText == null ? '' : input.replyText) || '(tidak ada balasan)';

// Node Telegram memakai parse_mode default Markdown (legacy). Teks dari AI/memori
// bisa memuat '_', '*', '\`', '[' tanpa pasangan -> "can't parse entities".
// Escape agar dikirim sebagai teks biasa.
text = text.replace(/[_*\\\`\\[]/g, '\\\\$&');

const chars = Array.from(text);
if (chars.length > LIMIT) {
  text = chars.slice(0, LIMIT).join('');
  // Jangan biarkan backslash escape menggantung di akhir (dipotong batas panjang).
  const trailing = /\\\\+$/.exec(text);
  if (trailing && trailing[0].length % 2 === 1) text = text.slice(0, -1);
}

return [{ json: { chatId: input.chatId, replyText: text } }];
`;

const nodes = [
  sticky(
    [
      '## Telegram Bot',
      'Interaksi dua arah lewat Telegram: perintah /next, /roadmap, /stats, /search, /ask,',
      'atau kirim teks biasa untuk bertanya ke AI dengan konteks Project Memory.',
      '',
      '**Sebelum aktif:**',
      '- Buat bot di @BotFather, isi credential **Telegram** di node Telegram Trigger dan Balas Telegram.',
      '- Isi `TELEGRAM_CHAT_ID` di `.env` (daftar dipisah koma). Chat lain akan ditolak.',
      '- n8n harus bisa diakses publik HTTPS agar Telegram bisa mengirim webhook (tunnel/reverse proxy).',
      '- Pilih credential OpenAI-compatible pada node **OpenAI Chat Model** (untuk /ask).',
      '- Workflow 01 harus aktif. Satu bot hanya boleh punya satu Telegram Trigger aktif.',
    ].join('\n'),
    [0, 0],
    520,
    320,
    4,
  ),
  node(
    'Telegram Trigger',
    'n8n-nodes-base.telegramTrigger',
    1.5,
    {
      updates: ['message'],
      additionalFields: {},
    },
    [0, 380],
    {
      credentials: CREDENTIALS.telegram,
      notes: 'Credential Telegram (token bot dari BotFather). Filter chat dilakukan di node Parse Pesan.',
    },
  ),
  code('Parse Pesan', parseCode, [280, 380]),
  node(
    'Diizinkan?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [
          {
            id: 'allowed',
            leftValue: '={{ $json.allowed }}',
            rightValue: '',
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
        combinator: 'and',
      },
      options: {},
    },
    [540, 380],
  ),
  code('Tolak Akses', `
const input = $input.first().json || {};
return [{ json: { chatId: input.chatId, replyText: '⛔ ' + (input.denyReason || 'Akses ditolak.') } }];
`, [800, 620]),
  node(
    'Route Perintah',
    'n8n-nodes-base.switch',
    3.2,
    {
      mode: 'rules',
      rules: {
        values: [
          {
            conditions: {
              options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
              conditions: [
                { leftValue: '={{ $json.cmd }}', rightValue: 'start', operator: { type: 'string', operation: 'equals' } },
                { leftValue: '={{ $json.cmd }}', rightValue: 'stop', operator: { type: 'string', operation: 'equals' } },
                { leftValue: '={{ $json.cmd }}', rightValue: 'resume', operator: { type: 'string', operation: 'equals' } },
              ],
              combinator: 'or',
            },
            renameOutput: true,
            outputKey: 'Kendali',
          },
          {
            conditions: {
              options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
              conditions: [
                { leftValue: '={{ $json.cmd }}', rightValue: 'help', operator: { type: 'string', operation: 'equals' } },
              ],
              combinator: 'and',
            },
            renameOutput: true,
            outputKey: 'Bantuan',
          },
          {
            conditions: {
              options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
              conditions: [
                { leftValue: '={{ $json.cmd }}', rightValue: 'ask', operator: { type: 'string', operation: 'equals' } },
              ],
              combinator: 'and',
            },
            renameOutput: true,
            outputKey: 'Tanya AI',
          },
        ],
      },
      options: { fallbackOutput: 'extra', renameFallbackOutput: 'Perintah Data' },
    },
    [800, 220],
  ),
  code('Format Bantuan', helpCode, [1100, 60]),
  httpMemory(
    'Ambil Progres',
    '={{ JSON.stringify({ action: "stats.get", project: "saas-umkm", window_days: 14 }) }}',
    [1100, 380],
  ),
  httpMemory(
    'Cari Konteks AI',
    '={{ JSON.stringify({ action: "memory.search", project: "saas-umkm", query: $(\'Parse Pesan\').first().json.args, limit: 6 }) }}',
    [1100, 220],
  ),
  code('Susun Prompt AI', aiPromptCode, [1360, 220]),
  node(
    'AI Asisten',
    '@n8n/n8n-nodes-langchain.agent',
    1.7,
    {
      promptType: 'define',
      text: '={{ $json.prompt }}',
      options: { systemMessage: systemPrompt },
    },
    [1620, 220],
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
    [1620, 480],
    { credentials: CREDENTIALS.openAi, notes: '9router lokal (OpenAI-compatible).' },
  ),
  code('Format Jawaban AI', formatAiCode, [1880, 220]),
  code('Siapkan Permintaan API', prepareRequestCode, [1100, 400]),
  node(
    'Ada Body API?',
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [
          {
            id: 'has-body',
            leftValue: '={{ Boolean($json.body) }}',
            rightValue: '',
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
        combinator: 'and',
      },
      options: {},
    },
    [1240, 400],
  ),
  node(
    'Panggil Memory API',
    'n8n-nodes-base.httpRequest',
    4.2,
    {
      method: 'POST',
      url: '={{ $env.UMKM_MEMORY_URL || "http://localhost:5678/webhook/umkm/api" }}',
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify($json.body) }}',
      options: {},
    },
    [1360, 400],
  ),
  code('Format Hasil API', formatApiCode, [1620, 400]),
  code('Kendali Loop', controlCode, [1100, 560]),
  node(
    'Jalankan Kendali',
    'n8n-nodes-base.executeCommand',
    1,
    { command: '={{ $json.command }}', executeOnce: true },
    [1360, 560],
    {
      onError: 'continueRegularOutput',
      notes: 'Mulai/hentikan loop 02-06 dari Telegram.',
    },
  ),
  code('Format Kendali', controlResultCode, [1620, 560]),
  code('Sanitasi Balasan', sanitizeCode, [1900, 560]),
  node(
    'Balas Telegram',
    'n8n-nodes-base.telegram',
    1.2,
    {
      resource: 'message',
      operation: 'sendMessage',
      chatId: '={{ $json.chatId }}',
      text: '={{ $json.replyText }}',
      additionalFields: {},
    },
    [2140, 340],
    { credentials: CREDENTIALS.telegram, notes: 'Credential Telegram yang sama dengan Telegram Trigger.' },
  ),
];

const connections = {};
link(connections, 'Telegram Trigger', 'Parse Pesan');
link(connections, 'Parse Pesan', 'Diizinkan?');
link(connections, 'Diizinkan?', 'Route Perintah', { output: 0 });
link(connections, 'Diizinkan?', 'Tolak Akses', { output: 1 });
link(connections, 'Route Perintah', 'Kendali Loop', { output: 0 });
link(connections, 'Route Perintah', 'Format Bantuan', { output: 1 });
link(connections, 'Route Perintah', 'Ambil Progres', { output: 2 });
link(connections, 'Route Perintah', 'Siapkan Permintaan API', { output: 3 });
link(connections, 'Format Bantuan', 'Sanitasi Balasan');
link(connections, 'Ambil Progres', 'Cari Konteks AI');
link(connections, 'Cari Konteks AI', 'Susun Prompt AI');
link(connections, 'Susun Prompt AI', 'AI Asisten');
link(connections, 'OpenAI Chat Model', 'AI Asisten', { type: 'ai_languageModel' });
link(connections, 'AI Asisten', 'Format Jawaban AI');
link(connections, 'Format Jawaban AI', 'Sanitasi Balasan');
link(connections, 'Siapkan Permintaan API', 'Ada Body API?');
link(connections, 'Ada Body API?', 'Panggil Memory API', { output: 0 });
link(connections, 'Panggil Memory API', 'Format Hasil API');
link(connections, 'Format Hasil API', 'Sanitasi Balasan');
link(connections, 'Kendali Loop', 'Jalankan Kendali');
link(connections, 'Jalankan Kendali', 'Format Kendali');
link(connections, 'Format Kendali', 'Sanitasi Balasan');
link(connections, 'Tolak Akses', 'Sanitasi Balasan');
link(connections, 'Sanitasi Balasan', 'Balas Telegram');

save('07-telegram-bot.json', workflow('07 - Telegram Bot', nodes, connections, { errorWorkflow: ERROR_WORKFLOW_ID }));
