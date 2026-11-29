#!/usr/bin/env node
// WhatAbout return helper: validate pin entries and write .jam/return.json.
//
// Usage: node write-pins.mjs <entries.json>
//   entries.json: an array of
//     { "label": "C", "name": "topic name", "file": "src/a.ts",
//       "startLine": 10, "endLine": 12, "note": "why this location" }
//   "label", "name" and "endLine" are optional. New labels get the next
//   unused letter; ids are assigned without colliding with existing pins.
//
//   An entry may carry a "proposal" for exactly its pinned range:
//     { "kind": "delete" }  or  { "kind": "replace", "text": "..." }
//   When the user carries a proposal out, the extension resolves the
//   pin automatically. A malformed proposal is dropped (the pin is
//   still written) and reported in the result's errors.
//
// The script fills each pin's anchor from the actual file, rejects entries
// whose file or lines do not check out, and reports per-entry results as
// JSON on stdout: { "written": <n>, "errors": ["..."] }.
import * as fs from 'node:fs';
import * as path from 'node:path';

const root = process.cwd();
const jamDir = path.join(root, '.jam');

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// A proposal is a snippet for one pinned range, not a file dump.
const PROPOSAL_MAX_LINES = 100;
const PROPOSAL_MAX_CHARS = 8192;

function validProposal(raw, where, errors) {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push(`${where}: proposal must be an object`);
    return undefined;
  }
  if (raw.kind === 'delete') return { kind: 'delete' };
  if (raw.kind === 'replace') {
    if (typeof raw.text !== 'string' || raw.text === '') {
      errors.push(`${where}: a replace proposal needs a non-empty text`);
      return undefined;
    }
    if (
      raw.text.length > PROPOSAL_MAX_CHARS ||
      raw.text.split('\n').length > PROPOSAL_MAX_LINES
    ) {
      errors.push(
        `${where}: proposal text exceeds the limit (${PROPOSAL_MAX_LINES} lines / ${PROPOSAL_MAX_CHARS} chars)`,
      );
      return undefined;
    }
    return { kind: 'replace', text: raw.text };
  }
  errors.push(`${where}: proposal.kind must be "delete" or "replace"`);
  return undefined;
}

function main() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.log(JSON.stringify({ written: 0, errors: ['usage: node write-pins.mjs <entries.json>'] }));
    process.exit(1);
  }
  const entries = readJson(path.resolve(root, inputPath));
  if (!Array.isArray(entries)) {
    console.log(JSON.stringify({ written: 0, errors: ['input is not a JSON array'] }));
    process.exit(1);
  }

  const session = readJson(path.join(jamDir, 'pins.json')) ?? {};
  const round = typeof session.round === 'number' ? session.round : 1;
  const labels = new Map();
  for (const l of session.labels ?? []) labels.set(l.id, l.name ?? '');
  const usedIds = new Set((session.pins ?? []).map((p) => p.id));
  // Label ownership: a label belongs to whoever pinned under it first.
  // Labels holding user pins are closed to the AI — entries that ask for
  // one are remapped to a fresh label so the user's grouping is never
  // polluted by AI pins.
  const userLabels = new Set(
    (session.pins ?? []).filter((p) => p.source !== 'ai').map((p) => p.label),
  );
  const remapped = [];
  const remapTargets = new Map();

  const deletedIds = new Set(
    Array.isArray(session.deletedIds) ? session.deletedIds : [],
  );
  const existing = readJson(path.join(jamDir, 'return.json')) ?? {};
  const outPins = (Array.isArray(existing.pins) ? existing.pins : []).filter(
    (p) => !deletedIds.has(p.id),
  );
  for (const p of outPins) usedIds.add(p.id);
  for (const l of existing.labels ?? []) {
    if (!labels.has(l.id)) labels.set(l.id, l.name ?? '');
  }

  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const nextLabel = () => {
    for (const a of letters) if (!labels.has(a)) return a;
    for (const a of letters) for (const b of letters) {
      const id = a + b;
      if (!labels.has(id)) return id;
    }
    return 'Z';
  };
  const nextId = (label) => {
    let n = 1;
    while (usedIds.has(`${label}${n}`)) n++;
    return `${label}${n}`;
  };

  const errors = [];
  let written = 0;
  for (const [i, e] of entries.entries()) {
    const where = `entries[${i}]`;
    if (!e || typeof e.file !== 'string' || typeof e.startLine !== 'number') {
      errors.push(`${where}: file and startLine are required`);
      continue;
    }
    const abs = path.resolve(root, e.file);
    if (abs !== root && !abs.startsWith(root + path.sep)) {
      errors.push(`${where}: file escapes the workspace: ${e.file}`);
      continue;
    }
    let text;
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      errors.push(`${where}: file not found: ${e.file}`);
      continue;
    }
    const lines = text.split('\n');
    const start = e.startLine;
    const end = typeof e.endLine === 'number' ? e.endLine : start;
    if (start < 1 || end < start || end > lines.length) {
      errors.push(`${where}: lines ${start}-${end} out of range (file has ${lines.length} lines)`);
      continue;
    }
    let label = typeof e.label === 'string' && /^[A-Z]+$/.test(e.label) ? e.label : null;
    if (label && userLabels.has(label)) {
      const from = label;
      if (remapTargets.has(from)) {
        label = remapTargets.get(from);
      } else {
        label = nextLabel();
        remapTargets.set(from, label);
        remapped.push({ from, to: label });
        const base = labels.get(from) ?? '';
        const autoName = `Re: ${from}${base ? ` — ${base}` : ''}`;
        labels.set(label, typeof e.name === 'string' && e.name ? e.name : autoName);
      }
    }
    if (!label) {
      label = nextLabel();
    }
    if (!labels.has(label)) labels.set(label, typeof e.name === 'string' ? e.name : '');
    const id = nextId(label);
    usedIds.add(id);
    const proposal = validProposal(e.proposal, where, errors);
    outPins.push({
      id,
      label,
      file: e.file.split(path.sep).join('/'),
      startLine: start,
      endLine: end,
      note: typeof e.note === 'string' ? e.note : '',
      ...(proposal ? { proposal } : {}),
      status: 'open',
      source: 'ai',
      round,
      anchor: {
        text: lines.slice(start - 1, end).join('\n'),
        before: start > 1 ? lines[start - 2] : '',
        after: end < lines.length ? lines[end] : '',
      },
    });
    written++;
  }

  fs.mkdirSync(jamDir, { recursive: true });
  // Keep the .jam working folder out of the project's git status.
  const gitignorePath = path.join(jamDir, '.gitignore');
  if (!fs.existsSync(gitignorePath)) {
    fs.writeFileSync(
      gitignorePath,
      '# WhatAbout-Jam working files. Delete this file if you want to track your pins in git.\n*\n',
    );
  }
  const doc = {
    title: typeof session.title === 'string' ? session.title : 'Jam session',
    round,
    labels: [...labels.entries()].map(([id, name]) => ({ id, name })),
    pins: outPins,
  };
  fs.writeFileSync(path.join(jamDir, 'return.json'), JSON.stringify(doc, null, 2));
  console.log(JSON.stringify({ written, errors, remapped }));
}

main();
