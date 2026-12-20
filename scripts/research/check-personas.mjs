#!/usr/bin/env node
// UMKM-002 validator: 3 persona, JTBD >= 3 per persona, metrik keberhasilan, tanpa PII.
// Jalankan: node scripts/research/check-personas.mjs
// Exit 0 = lolos, 1 = ada error.

import { readFileSync } from 'node:fs';

const PATH = 'docs/00-GOVERNANCE/research/UMKM-002/personas.md';
const PII = [
  [/\+?62\d{8,13}\b/, 'nomor telepon'],
  [/\b0\d{9,13}\b/, 'nomor telepon'],
  [/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i, 'email'],
];

const errors = [];
let text;
try {
  text = readFileSync(PATH, 'utf8');
} catch {
  console.error(`${PATH}: tidak ditemukan`);
  process.exit(1);
}

const personas = [...text.matchAll(/^## Persona \d+ — .+$/gm)].length;
if (personas !== 3) errors.push(`persona: ${personas}, harus 3`);

const jtbdBlocks = text.split(/^## Persona \d+ — .+$/m).slice(1);
jtbdBlocks.forEach((block, i) => {
  const n = (block.match(/^\d+\. Ketika /gm) || []).length;
  if (n < 3) errors.push(`persona ${i + 1}: JTBD ${n}, minimal 3`);
});

if (!/^## Metrik keberhasilan \(disepakati fase discovery\)$/m.test(text))
  errors.push('bagian "Metrik keberhasilan (disepakati fase discovery)" tidak ada');
else {
  const table = text.slice(text.indexOf('## Metrik keberhasilan'));
  const rows = (table.match(/^\| [^|\n-]/gm) || []).length;
  if (rows < 5) errors.push(`metrik: ${rows} baris, minimal 5`);
}

for (const [re, label] of PII)
  if (re.test(text)) errors.push(`PII terdeteksi: ${label}`);

if (errors.length) {
  console.error('GAGAL:\n- ' + errors.join('\n- '));
  process.exit(1);
}
console.log('OK: 3 persona, JTBD >= 3/persona, metrik lengkap, tanpa PII');
