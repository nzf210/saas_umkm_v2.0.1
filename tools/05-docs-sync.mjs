import { ERROR_WORKFLOW_ID, code, httpMemory, link, node, save, sticky, workflow } from './lib.mjs';

const syncCommand = [
  'cd "$UMKM_REPO_DIR" 2>/dev/null || exit 0',
  'for f in README.md $(find docs -type f -name "*.md" 2>/dev/null | sort); do',
  '  [ -f "$f" ] || continue',
  '  echo "<<<FILE:$f>>>"',
  '  cat "$f"',
  '  echo',
  'done',
].join('\n');

const parseCode = `
const stdout = String($input.first().json.stdout || '');
const parts = stdout.split('<<<FILE:');
const docs = [];

for (let index = 1; index < parts.length; index++) {
  const part = parts[index];
  const close = part.indexOf('>>>');
  if (close < 0) continue;
  const relativePath = part.slice(0, close).trim();
  let content = part.slice(close + 3);
  if (content.charAt(0) === '\\n') content = content.slice(1);
  content = content.trim();
  const firstLine = content.split('\\n')[0] || '';
  const title = firstLine.indexOf('# ') === 0 ? firstLine.slice(2).trim() : relativePath;
  docs.push({ path: relativePath, title: title, content: content });
}

const NUL = String.fromCharCode(0);
function clean(value) { return String(value).split(NUL).join(''); }

const items = docs.map(function (doc) {
  return { json: { label: doc.path, body: {
    action: 'doc.save',
    project: 'saas-umkm',
    path: clean(doc.path),
    title: clean(doc.title),
    content: clean(doc.content)
  } } };
});

items.push({ json: { label: 'event', body: {
  action: 'event.log',
  project: 'saas-umkm',
  type: 'docs.synced',
  payload: { count: docs.length }
} } });

return items;
`;

const summaryCode = `
const results = $input.all().map(function (item) { return item.json || {}; });
const saved = results.filter(function (row) { return row.ok === true; }).length;
return [{ json: {
  ok: saved === results.length,
  items_processed: results.length,
  items_saved: saved,
  docs_synced: Math.max(results.length - 1, 0),
  message: 'Sinkronisasi dokumen ke Project Memory selesai.'
} }];
`;

const nodes = [
  sticky(
    [
      '## Docs Sync',
      'Membaca `README.md` dan `docs/**/*.md` dari repo, lalu menyimpannya',
      'ke Project Memory (tabel `umkm.documents`) agar bisa dicari AI.',
      '',
      '**Butuh:**',
      '- Env `UMKM_REPO_DIR` di container n8n (mis. `/workspace`).',
      '- Folder repo di-mount ke container.',
      '- Node Execute Command hanya jalan di self-hosted n8n.',
      '',
      'Jadwal: setiap 1 jam pada menit 30 + manual.',
    ].join('\n'),
    [0, 0],
    460,
    280,
    4,
  ),
  node('Jalankan Manual', 'n8n-nodes-base.manualTrigger', 1, {}, [0, 220]),
  node(
    'Jadwal 1 Jam',
    'n8n-nodes-base.scheduleTrigger',
    1.2,
    { rule: { interval: [{ field: 'hours', hoursInterval: 1, triggerAtMinute: 30 }] } },
    [0, 360],
  ),
  node(
    'Baca Dokumen Repo',
    'n8n-nodes-base.executeCommand',
    1,
    { command: syncCommand, executeOnce: true },
    [280, 300],
    {
      notes: 'Membaca file Markdown. Pastikan UMKM_REPO_DIR menunjuk ke root repo.',
      alwaysOutputData: true,
    },
  ),
  code('Parse Dokumen', parseCode, [540, 300]),
  httpMemory('Simpan Dokumen', '={{ JSON.stringify($json.body) }}', [800, 300]),
  code('Ringkasan', summaryCode, [1060, 300]),
];

const connections = {};
link(connections, 'Jalankan Manual', 'Baca Dokumen Repo');
link(connections, 'Jadwal 1 Jam', 'Baca Dokumen Repo');
link(connections, 'Baca Dokumen Repo', 'Parse Dokumen');
link(connections, 'Parse Dokumen', 'Simpan Dokumen');
link(connections, 'Simpan Dokumen', 'Ringkasan');

save('05-docs-sync.json', workflow('05 - Docs Sync', nodes, connections, { errorWorkflow: ERROR_WORKFLOW_ID }));
