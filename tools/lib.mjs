import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT_DIR = join(ROOT, 'workflows');
export const ERROR_WORKFLOW_ID = 'QuotaStop0800001';
// Workflow otomasi yang dihentikan saat task habis / kuota habis.
// 07 (Telegram Bot) sengaja TIDAK dihentikan agar /start dan /resume tetap bisa dikirim dari Telegram.
export const AUTOMATION_IDS = [
  'Ne2mN5r9BqoqOFPz',
  'jhzg2tTxvunu1NSJ',
  'uPEvhn8MivTTXQ7u',
  'FlR50KDO97aK7yXp',
  'vscFAQhZbFSiUEde',
];
export const STOP_AUTOMATION_COMMAND = 'for id in ' + AUTOMATION_IDS.join(' ') + '; do timeout 60 n8n unpublish:workflow --id=$id 2>&1 || exit 1; done';
export const MODEL = { mode: 'id', value: 'scratch/glm-5.3' };
export const CREDENTIALS = {
  postgres: { postgres: { id: '727fa48bb2db5c96', name: 'UMKM Postgres' } },
  openAi: { openAiApi: { id: '9routerLocal0001', name: '9Router Local' } },
  telegram: { telegramApi: { id: '7lhHChoTE0ZrW61p', name: 'Telegram account' } },
};

// ID stabil agar import ulang memperbarui workflow yang sama (tidak menduplikasi).
const WORKFLOW_IDS = {
  '01-project-memory.json': 'tbPzs0nr4bwsLzW5',
  '02-dev-orchestrator.json': 'Ne2mN5r9BqoqOFPz',
  '03-daily-standup.json': 'jhzg2tTxvunu1NSJ',
  '04-weekly-review.json': 'uPEvhn8MivTTXQ7u',
  '05-docs-sync.json': 'FlR50KDO97aK7yXp',
  '06-dev-runner.json': 'vscFAQhZbFSiUEde',
  '07-telegram-bot.json': 'tO16sBBxkucML2yM',
  '08-quota-autostop.json': ERROR_WORKFLOW_ID,
};

export const MEMORY_URL =
  '={{ $env.UMKM_MEMORY_URL || "http://localhost:5678/webhook/umkm/api" }}';

// ID node deterministik dari nama agar rebuild tidak menghasilkan diff acak
// dan webhookId (Telegram/webhook) stabil saat import ulang.
function stableId(seed) {
  const h = createHash('sha256').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function node(name, type, typeVersion, parameters, position, extra = {}) {
  return {
    parameters,
    id: stableId(`${type}:${name}`),
    name,
    type,
    typeVersion,
    position,
    // Node Webhook/Telegram Trigger wajib punya webhookId agar route produksi (/webhook/...) terdaftar.
    ...((type === 'n8n-nodes-base.webhook' || type === 'n8n-nodes-base.telegramTrigger')
      ? { webhookId: stableId(`webhook:${type}:${name}`) }
      : {}),
    ...extra,
  };
}

export function code(name, jsCode, position, extra = {}) {
  return node(name, 'n8n-nodes-base.code', 2, { jsCode }, position, extra);
}

export function httpMemory(name, jsonBody, position, extra = {}) {
  return node(
    name,
    'n8n-nodes-base.httpRequest',
    4.2,
    {
      method: 'POST',
      url: MEMORY_URL,
      sendBody: true,
      specifyBody: 'json',
      jsonBody,
      options: {},
    },
    position,
    extra,
  );
}

export function sticky(content, position, width = 420, height = 220, color = 5) {
  return node(
    'Catatan',
    'n8n-nodes-base.stickyNote',
    1,
    { content, height, width, color },
    position,
  );
}

export function link(connections, from, to, options = {}) {
  const type = options.type || 'main';
  const output = options.output || 0;

  if (!connections[from]) connections[from] = {};
  if (!connections[from][type]) connections[from][type] = [];
  while (connections[from][type].length <= output) {
    connections[from][type].push([]);
  }
  connections[from][type][output].push({ node: to, type, index: 0 });
}

export function workflow(name, nodes, connections, settings = {}) {
  return {
    name,
    nodes,
    connections,
    active: false,
    settings: {
      executionOrder: 'v1',
      timezone: 'Asia/Jakarta',
      ...settings,
    },
    pinData: {},
    meta: { templateCredsSetupCompleted: false },
    tags: [],
  };
}

export function save(fileName, wf) {
  mkdirSync(OUT_DIR, { recursive: true });
  if (WORKFLOW_IDS[fileName]) wf.id = WORKFLOW_IDS[fileName];
  writeFileSync(join(OUT_DIR, fileName), JSON.stringify(wf, null, 2) + '\n');
  console.log('wrote workflows/' + fileName);
}
