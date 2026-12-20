#!/usr/bin/env node
// WhatAbout return helper: validate pin entries and write a return file.
// Each invocation writes its own file under .whatabout/returns/, so two agents
// returning at the same time never overwrite each other; the extension
// consumes every file there.
//
// Usage: node write-pins.mjs <entries.json>
//   entries.json is either an array of pin entries:
//     { "label": "C", "name": "topic name", "file": "src/a.ts",
//       "startLine": 10, "endLine": 12, "note": "why this location" }
//   or an object that also finishes pins you placed earlier:
//     { "pins": [ ...entries as above... ],
//       "resolve": ["C1"], "delete": ["C2"] }
//   "label", "name" and "endLine" are optional. New labels get the next
//   unused letter; ids are assigned without colliding with existing pins.
//
//   An entry may carry a "proposal" for exactly its pinned range:
//     { "kind": "delete" }  or  { "kind": "replace", "text": "..." }
//   When the user carries a proposal out, the extension resolves the
//   pin automatically. A malformed proposal is dropped (the pin is
//   still written) and reported in the result's errors.
//
//   "resolve" / "delete" finish YOUR OWN pins (source "ai") after you
//   completed the work the user asked for. The user's pins cannot be
//   finished; unknown or already-resolved ids are reported as errors.
//
// The script fills each pin's anchor from the actual file, rejects entries
// whose file or lines do not check out, and reports per-entry results as
// JSON on stdout: { "written": <n>, "finished": {...}, "errors": ["..."] }.
import * as fs from 'node:fs';
import * as path from 'node:path';

const root = process.cwd();
const workDir = path.join(root, '.whatabout');

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// Nothing in this exchange is ever legitimately huge; refuse oversize
// reads instead of loading an unbounded file into memory.
const MAX_BYTES = 10 * 1024 * 1024;

function readTextCapped(file) {
  if (fs.statSync(file).size > MAX_BYTES) return null;
  return fs.readFileSync(file, 'utf8');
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
  let inputRaw;
  try {
    inputRaw = readTextCapped(path.resolve(root, inputPath));
  } catch {
    inputRaw = null;
  }
  if (inputRaw === null) {
    console.log(JSON.stringify({ written: 0, errors: ['input file is missing or too large'] }));
    process.exit(1);
  }
  let input;
  try {
    input = JSON.parse(inputRaw);
  } catch {
    input = null;
  }
  let entries = [];
  let wantResolve = [];
  let wantDelete = [];
  if (Array.isArray(input)) {
    entries = input;
  } else if (input && typeof input === 'object') {
    entries = Array.isArray(input.pins) ? input.pins : [];
    wantResolve = Array.isArray(input.resolve) ? input.resolve : [];
    wantDelete = Array.isArray(input.delete) ? input.delete : [];
  } else {
    console.log(JSON.stringify({ written: 0, errors: ['input is not a JSON array or object'] }));
    process.exit(1);
  }

  const session = readJson(path.join(workDir, 'pins.json')) ?? {};
  const sessionPins = Array.isArray(session.pins) ? session.pins : [];
  const sessionLabels = Array.isArray(session.labels) ? session.labels : [];
  const round = typeof session.round === 'number' ? session.round : 1;
  const labels = new Map();
  for (const l of sessionLabels) {
    if (l && typeof l.id === 'string') labels.set(l.id, l.name ?? '');
  }
  const usedIds = new Set(sessionPins.map((p) => p.id));
  // Label ownership: a label belongs to whoever pinned under it first.
  // Labels holding user pins are closed to the AI — entries that ask for
  // one are remapped to a fresh label so the user's grouping is never
  // polluted by AI pins.
  const userLabels = new Set(
    sessionPins.filter((p) => p.source !== 'ai').map((p) => p.label),
  );
  const remapped = [];
  const remapTargets = new Map();

  // Pending returns (written by earlier invocations, not yet consumed
  // by the extension) already reserve their pin ids and labels. Scan
  // them before allocating, so a second agent returning before the
  // first return is consumed does not hand out the same ids. Truly
  // simultaneous runs can still collide; the extension remaps on merge.
  const returnsDir = path.join(workDir, 'returns');
  const outPins = [];
  try {
    for (const name of fs.readdirSync(returnsDir)) {
      if (!name.endsWith('.json')) continue;
      const pending = readJson(path.join(returnsDir, name));
      if (!pending) continue;
      for (const p of Array.isArray(pending.pins) ? pending.pins : []) {
        if (p && typeof p.id === 'string') usedIds.add(p.id);
      }
      for (const l of Array.isArray(pending.labels) ? pending.labels : []) {
        if (l && typeof l.id === 'string' && !labels.has(l.id)) {
          labels.set(l.id, l.name ?? '');
        }
      }
    }
  } catch {
    // No returns folder yet — nothing pending.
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

  // Finish instructions: the AI may resolve or delete only its own
  // pins. Validated here against the current session; the extension
  // re-checks when it consumes the return file.
  const pinById = new Map(sessionPins.map((p) => [p.id, p]));
  const okDelete = [];
  for (const id of wantDelete) {
    if (typeof id !== 'string' || !/^[A-Z]+\d+$/.test(id)) {
      errors.push(`delete: not a pin id: ${String(id)}`);
      continue;
    }
    const pin = pinById.get(id);
    if (!pin) {
      errors.push(`delete ${id}: pin not found`);
      continue;
    }
    if (pin.source !== 'ai') {
      errors.push(`delete ${id}: not an AI pin — the user's pins cannot be finished`);
      continue;
    }
    if (!okDelete.includes(id)) okDelete.push(id);
  }
  const okResolve = [];
  for (const id of wantResolve) {
    if (typeof id !== 'string' || !/^[A-Z]+\d+$/.test(id)) {
      errors.push(`resolve: not a pin id: ${String(id)}`);
      continue;
    }
    if (okDelete.includes(id)) continue; // delete wins
    const pin = pinById.get(id);
    if (!pin) {
      errors.push(`resolve ${id}: pin not found`);
      continue;
    }
    if (pin.source !== 'ai') {
      errors.push(`resolve ${id}: not an AI pin — the user's pins cannot be finished`);
      continue;
    }
    if (pin.status === 'resolved') {
      errors.push(`resolve ${id}: already resolved`);
      continue;
    }
    if (!okResolve.includes(id)) okResolve.push(id);
  }
  // Each return file carries only its own finishes. Across files the
  // extension consumes them in write order, and a delete landing after
  // a resolve still wins (the pin is gone either way, tombstoned).
  const finalDelete = okDelete;
  const finalResolve = okResolve.filter((id) => !finalDelete.includes(id));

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
      text = readTextCapped(abs);
    } catch {
      errors.push(`${where}: file not found: ${e.file}`);
      continue;
    }
    if (text === null) {
      errors.push(`${where}: file too large to pin into: ${e.file}`);
      continue;
    }
    const lines = text.split('\n');
    const start = e.startLine;
    const end = typeof e.endLine === 'number' ? e.endLine : start;
    if (!Number.isInteger(start) || !Number.isInteger(end)) {
      errors.push(`${where}: lines must be integers: ${start}-${end}`);
      continue;
    }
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

  fs.mkdirSync(workDir, { recursive: true });
  // Keep the working folder out of the project's git status.
  const gitignorePath = path.join(workDir, '.gitignore');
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
    ...(finalResolve.length ? { resolve: finalResolve } : {}),
    ...(finalDelete.length ? { delete: finalDelete } : {}),
  };
  fs.mkdirSync(returnsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `return-${stamp}-${process.pid}-${Math.random().toString(36).slice(2, 8)}.json`;
  fs.writeFileSync(path.join(returnsDir, fileName), JSON.stringify(doc, null, 2));
  // A clean run retires its input file. With errors the input stays, so
  // the entries can be fixed and re-run. Only ever delete inside the
  // workspace.
  if (errors.length === 0) {
    const inputAbs = path.resolve(root, inputPath);
    if (inputAbs.startsWith(root + path.sep)) {
      try {
        fs.unlinkSync(inputAbs);
      } catch {
        // Already gone; nothing to retire.
      }
    }
  }
  console.log(
    JSON.stringify({
      written,
      finished: { resolved: okResolve.length, deleted: okDelete.length },
      errors,
      remapped,
    }),
  );
}

main();
