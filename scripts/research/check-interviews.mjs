#!/usr/bin/env node
// UMKM-001 validator: 20 catatan wawancara I01-I20 lengkap, kuota segmen, tanpa PII, sintesis 3 pain point.
// Jalankan: node scripts/research/check-interviews.mjs [baseDir]
// Exit 0 = lolos, 1 = ada error (daftar per file).

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] || 'docs/00-GOVERNANCE/research/UMKM-001';
const INTERVIEWS = join(BASE, 'interviews');
const SYNTHESIS = join(BASE, 'synthesis.md');
const SEGMENTS = ['warung', 'kelontong', 'kafe', 'jasa'];
const QUOTA = 5;
const REQUIRED = ['id', 'segmen', 'tanggal', 'durasi_menit', 'consent'];
const PII = [
  [/\+?62\d{8,13}\b/, 'nomor telepon'],
  [/\b0\d{9,13}\b/, 'nomor telepon'],
  [/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i, 'email'],
];

const errors = [];

if (!existsSync(INTERVIEWS)) {
  errors.push(`folder tidak ada: ${INTERVIEWS}`);
} else {
  const files = readdirSync(INTERVIEWS).filter((f) => /^I\d{2}\.md$/.test(f));
  const expected = Array.from({ length: 20 }, (_, i) => `I${String(i + 1).padStart(2, '0')}.md`);
  const missing = expected.filter((f) => !files.includes(f));
  const extra = files.filter((f) => !expected.includes(f));
  if (missing.length) errors.push(`kurang ${missing.length} catatan: ${missing.join(', ')}`);
  if (extra.length) errors.push(`file tak dikenal: ${extra.join(', ')}`);

  const segmenCount = Object.fromEntries(SEGMENTS.map((s) => [s, 0]));
  for (const file of files) {
    const path = join(INTERVIEWS, file);
    const text = readFileSync(path, 'utf8');
    const fm = text.match(/^---\n([\s\S]*?)\n---/);
    if (!fm) {
      errors.push(`${file}: frontmatter --- tidak ditemukan`);
      continue;
    }
    const fields = Object.fromEntries(
      fm[1].split('\n').map((l) => {
        const i = l.indexOf(':');
        return i < 0 ? [l.trim(), ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()];
      }),
    );
    for (const key of REQUIRED) {
      if (!fields[key]) errors.push(`${file}: field wajib kosong: ${key}`);
    }
    if (fields.id && `${fields.id}.md` !== file) errors.push(`${file}: id "${fields.id}" tidak cocok nama file`);
    if (fields.segmen) {
      if (SEGMENTS.includes(fields.segmen)) segmenCount[fields.segmen]++;
      else errors.push(`${file}: segmen "${fields.segmen}" bukan salah satu dari ${SEGMENTS.join('/')}`);
    }
    if (fields.consent && fields.consent !== 'true') errors.push(`${file}: consent harus true`);
    if (fields.durasi_menit && !(Number(fields.durasi_menit) >= 20)) errors.push(`${file}: durasi_menit tidak valid`);
    for (const [re, label] of PII) {
      if (re.test(text)) errors.push(`${file}: kemungkinan PII (${label}) — anonimkan`);
    }
    if (!/##\s*Pain points/i.test(text)) errors.push(`${file}: bagian "## Pain points" tidak ada`);
  }
  for (const s of SEGMENTS) {
    if (segmenCount[s] < QUOTA) errors.push(`kuota segmen ${s}: ${segmenCount[s]}/${QUOTA}`);
  }
}

// UMKM-001.4.2: interviews.csv (opsional) harus ikut skema terkunci
// docs/00-GOVERNANCE/research/UMKM-001/csv-schema.md: header minimal, RFC 4180, tanpa PII.
const CSV = join(BASE, 'interviews.csv');
const CSV_HEADER = 'id,segmen,tanggal,durasi_menit,consent';
if (existsSync(CSV)) {
  const raw = readFileSync(CSV, 'utf8');
  if (raw.includes('\r') && !/^[^\n]*\r\n/.test(raw)) errors.push('interviews.csv: CR tanpa LF (RFC 4180 memakai CRLF)');
  // Parser RFC 4180 minimal: koma pemisah, kutip ganda di-escape "".
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quoted) {
      if (ch === '"' && raw[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  if (quoted) errors.push('interviews.csv: kutip ganda tidak ditutup');
  if (rows[0]?.join(',') !== CSV_HEADER) errors.push(`interviews.csv: header harus "${CSV_HEADER}"`);
  const seen = new Set();
  rows.slice(1).forEach((r, n) => {
    const line = n + 2;
    if (r.length !== 5) return errors.push(`interviews.csv:${line}: ${r.length} field, harus 5`);
    const [id, segmen, tanggal, durasi, consent] = r;
    if (!/^I\d{2}$/.test(id)) errors.push(`interviews.csv:${line}: id tidak valid: ${id}`);
    else if (seen.has(id)) errors.push(`interviews.csv:${line}: id duplikat: ${id}`);
    seen.add(id);
    if (!SEGMENTS.includes(segmen)) errors.push(`interviews.csv:${line}: segmen tidak valid: ${segmen}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) errors.push(`interviews.csv:${line}: tanggal harus YYYY-MM-DD`);
    if (!(Number(durasi) >= 20)) errors.push(`interviews.csv:${line}: durasi_menit tidak valid`);
    if (consent !== 'true' && consent !== 'false') errors.push(`interviews.csv:${line}: consent harus true/false`);
  });
  if (rows.length - 1 !== 20) errors.push(`interviews.csv: ${rows.length - 1} baris data, harus 20`);
}

if (!existsSync(SYNTHESIS)) {
  errors.push(`sintesis tidak ada: ${SYNTHESIS}`);
} else {
  const s = readFileSync(SYNTHESIS, 'utf8');
  const numbered = (s.match(/^\s*\d+\.\s+\S.*$/gm) || []).filter((l) => !/_\(pending\)_/.test(l));
  const topSection = s.split(/##\s*3 Pain Point Utama/i)[1] || '';
  const filled = (topSection.match(/^\s*\d+\.\s+(?!_\(pending\)_)\S.*$/gm) || []);
  if (!/##\s*3 Pain Point Utama/i.test(s)) errors.push('synthesis.md: bagian "## 3 Pain Point Utama" tidak ada');
  else if (filled.length < 3) errors.push(`synthesis.md: baru ${filled.length}/3 pain point terisi`);
}

if (errors.length) {
  console.error(`GAGAL (${errors.length} error):`);
  for (const e of errors) console.error(` - ${e}`);
  process.exit(1);
}
console.log('LULUS: 20 wawancara valid, kuota segmen terpenuhi, tanpa PII, CSV sesuai skema, sintesis lengkap.');
