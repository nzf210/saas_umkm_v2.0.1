import { CREDENTIALS, code, link, node, save, sticky, workflow } from './lib.mjs';

const routeCode = `
const input = $input.first().json;
const body = input.body && typeof input.body === 'object' ? input.body : input;
const action = String(body.action || '').trim();

const actions = {
  'memory.save': 'api_save_memory',
  'memory.search': 'api_search_memory',
  'task.next': 'api_next_task',
  'task.create': 'api_create_task',
  'task.update': 'api_update_task',
  'task.list': 'api_list_tasks',
  'phase.update': 'api_update_phase',
  'roadmap.get': 'api_roadmap',
  'doc.save': 'api_save_document',
  'stats.get': 'api_stats',
  'context.get': 'api_context',
  'event.log': 'api_log_event',
  'health': 'api_health'
};

const fn = actions[action];
if (!fn) {
  throw new Error('Aksi tidak dikenal: "' + action + '". Pilihan: ' + Object.keys(actions).join(', '));
}

const payload = Object.assign({}, body);
delete payload.action;
if (!payload.project) payload.project = 'saas-umkm';

const NUL = String.fromCharCode(0);
const literal = JSON.stringify(payload)
  .split(NUL).join('')
  .replace(/'/g, "''");

return [{ json: {
  action: action,
  query: 'select umkm.' + fn + "('" + literal + "'::jsonb) as result;"
} }];
`;

const shapeCode = `
const rows = $input.all();
const first = rows.length ? rows[0].json : {};
const result = first.result !== undefined ? first.result : { ok: false, error: 'empty_result' };
return [{ json: result }];
`;

const nodes = [
  sticky(
    [
      '## Project Memory API',
      'Satu pintu untuk roadmap, task, memori, dokumen, dan statistik proyek.',
      '',
      '**Setelah import:**',
      '1. Buat credential PostgreSQL (database `umkm`).',
      '2. Pilih credential di node **Postgres Memory**.',
      '3. Aktifkan workflow ini.',
      '4. Tes: `POST /webhook/umkm/api` dengan body `{"action":"health"}`.',
      '',
      'Daftar action ada di `docs/API.md`.',
    ].join('\n'),
    [0, 0],
    460,
    300,
    4,
  ),
  node(
    'Memory API',
    'n8n-nodes-base.webhook',
    2,
    {
      httpMethod: 'POST',
      path: 'umkm/api',
      responseMode: 'responseNode',
      options: {},
    },
    [0, 340],
    { notes: 'Endpoint tunggal untuk semua aksi project memory.' },
  ),
  code('Route Aksi', routeCode, [260, 340]),
  node(
    'Postgres Memory',
    'n8n-nodes-base.postgres',
    2.4,
    {
      operation: 'executeQuery',
      query: '={{ $json.query }}',
      options: {},
    },
    [520, 340],
    {
      credentials: CREDENTIALS.postgres,
      notes: 'Credential: PostgreSQL database umkm. Query dibangun oleh node sebelumnya.',
      alwaysOutputData: true,
    },
  ),
  code('Shape Response', shapeCode, [780, 340]),
  node(
    'Balas JSON',
    'n8n-nodes-base.respondToWebhook',
    1.1,
    {
      respondWith: 'json',
      responseBody: '={{ $json }}',
      options: {},
    },
    [1040, 340],
  ),
];

const connections = {};
link(connections, 'Memory API', 'Route Aksi');
link(connections, 'Route Aksi', 'Postgres Memory');
link(connections, 'Postgres Memory', 'Shape Response');
link(connections, 'Shape Response', 'Balas JSON');

save('01-project-memory.json', workflow('01 - Project Memory API', nodes, connections));
