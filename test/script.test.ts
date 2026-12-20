import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';

const SCRIPT = path.join(
  process.cwd(),
  'skills',
  'whatabout-return',
  'write-pins.mjs',
);

function fixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wab-script-'));
  fs.mkdirSync(path.join(dir, '.whatabout'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'a.ts'),
    ['one', 'two', 'three', 'four', 'five'].join('\n'),
  );
  const pins = {
    title: 't',
    round: 1,
    labels: [
      { id: 'A', name: '別の話題' },
      { id: 'B', name: 'もう一つの話題' },
      { id: 'C', name: 'CI の記述' },
    ],
    pins: [
      {
        id: 'C1',
        label: 'C',
        file: 'a.ts',
        startLine: 2,
        endLine: 2,
        note: 'user pin',
        status: 'open',
        source: 'user',
        round: 1,
        anchor: { text: 'two', before: 'one', after: 'three' },
      },
    ],
  };
  fs.writeFileSync(
    path.join(dir, '.whatabout', 'pins.json'),
    JSON.stringify(pins, null, 2),
  );
  return dir;
}

/** All return files the script dropped, oldest first. */
function readReturns(dir: string): Record<string, unknown>[] {
  const returnsDir = path.join(dir, '.whatabout', 'returns');
  const names = fs
    .readdirSync(returnsDir)
    .filter((n) => n.endsWith('.json'))
    .map((n) => ({ name: n, mtime: fs.statSync(path.join(returnsDir, n)).mtimeMs }))
    .sort((a, b) => a.mtime - b.mtime || a.name.localeCompare(b.name));
  return names.map(
    (f) =>
      JSON.parse(fs.readFileSync(path.join(returnsDir, f.name), 'utf8')) as Record<
        string,
        unknown
      >,
  );
}

/** The one return file of a single script run, typed by the caller. */
function readSingleReturn<T>(dir: string): T {
  const docs = readReturns(dir);
  assert.equal(docs.length, 1);
  return docs[0] as T;
}

test('script remaps AI pins away from a user-owned label', () => {
  const dir = fixture();
  const entries = [
    { label: 'C', file: 'a.ts', startLine: 4, note: 'AI finding 1' },
    { label: 'C', file: 'a.ts', startLine: 5, note: 'AI finding 2' },
    { label: 'C', file: 'a.ts', startLine: 99, note: 'out of range' },
  ];
  fs.writeFileSync(
    path.join(dir, 'entries.json'),
    JSON.stringify(entries, null, 2),
  );
  const out = execFileSync('node', [SCRIPT, 'entries.json'], {
    cwd: dir,
    encoding: 'utf8',
  });
  const summary = JSON.parse(out) as {
    written: number;
    errors: string[];
    remapped: { from: string; to: string }[];
  };
  assert.equal(summary.written, 2);
  assert.equal(summary.errors.length, 1);
  assert.deepEqual(summary.remapped, [{ from: 'C', to: 'D' }]);

  const doc = readSingleReturn<{
    labels: { id: string; name: string }[];
    pins: { id: string; label: string; source: string; anchor: { text: string } }[];
  }>(dir);
  assert.equal(doc.pins.length, 2);
  assert.ok(doc.pins.every((p) => p.label === 'D'));
  assert.ok(doc.pins.every((p) => p.source === 'ai'));
  assert.equal(doc.pins[0].anchor.text, 'four');
  const d = doc.labels.find((l) => l.id === 'D');
  assert.ok(d && d.name.startsWith('Re: C'));
});

test('script allows reusing an AI-owned label', () => {
  const dir = fixture();
  const first = [{ file: 'a.ts', startLine: 1, note: 'first batch' }];
  fs.writeFileSync(path.join(dir, 'e1.json'), JSON.stringify(first));
  execFileSync('node', [SCRIPT, 'e1.json'], { cwd: dir, encoding: 'utf8' });
  const doc1 = readSingleReturn<{ pins: { label: string }[] }>(dir);
  const aiLabel = doc1.pins[0].label;
  const second = [
    { label: aiLabel, file: 'a.ts', startLine: 3, note: 'follow-up' },
  ];
  fs.writeFileSync(path.join(dir, 'e2.json'), JSON.stringify(second));
  const out = execFileSync('node', [SCRIPT, 'e2.json'], {
    cwd: dir,
    encoding: 'utf8',
  });
  const summary = JSON.parse(out) as { remapped: unknown[] };
  assert.equal(summary.remapped.length, 0);
});

test('script keeps valid proposals and drops malformed ones', () => {
  const dir = fixture();
  const entries = [
    { file: 'a.ts', startLine: 2, note: 'del', proposal: { kind: 'delete' } },
    {
      file: 'a.ts',
      startLine: 3,
      note: 'rep',
      proposal: { kind: 'replace', text: 'THREE' },
    },
    { file: 'a.ts', startLine: 4, note: 'bad kind', proposal: { kind: 'move' } },
    { file: 'a.ts', startLine: 5, note: 'no text', proposal: { kind: 'replace' } },
  ];
  fs.writeFileSync(
    path.join(dir, 'entries.json'),
    JSON.stringify(entries, null, 2),
  );
  const out = execFileSync('node', [SCRIPT, 'entries.json'], {
    cwd: dir,
    encoding: 'utf8',
  });
  const summary = JSON.parse(out) as { written: number; errors: string[] };
  assert.equal(summary.written, 4);
  assert.equal(summary.errors.length, 2);
  assert.ok(summary.errors.every((e) => e.includes('proposal')));

  const doc = readSingleReturn<{
    pins: { note: string; proposal?: unknown }[];
  }>(dir);
  const byNote = new Map(doc.pins.map((p) => [p.note, p]));
  assert.deepEqual(byNote.get('del')?.proposal, { kind: 'delete' });
  assert.deepEqual(byNote.get('rep')?.proposal, {
    kind: 'replace',
    text: 'THREE',
  });
  assert.equal(byNote.get('bad kind')?.proposal, undefined);
  assert.equal(byNote.get('no text')?.proposal, undefined);
});

test('script rejects entries that escape the workspace', () => {
  const dir = fixture();
  const entries = [
    { label: 'A', file: '../outside.txt', startLine: 1, note: 'escape' },
    { label: 'A', file: '/etc/passwd', startLine: 1, note: 'absolute' },
  ];
  fs.writeFileSync(
    path.join(dir, 'entries.json'),
    JSON.stringify(entries, null, 2),
  );
  const out = execFileSync('node', [SCRIPT, 'entries.json'], {
    cwd: dir,
    encoding: 'utf8',
  });
  const summary = JSON.parse(out) as { written: number; errors: string[] };
  assert.equal(summary.written, 0);
  assert.equal(summary.errors.length, 2);
});

test('script validates finish instructions against the session', () => {
  const dir = fixture();
  const pins = {
    title: 't',
    round: 1,
    labels: [
      { id: 'C', name: 'user topic' },
      { id: 'D', name: 'ai topic' },
    ],
    pins: [
      {
        id: 'C1', label: 'C', file: 'a.ts', startLine: 2, endLine: 2,
        note: 'user pin', status: 'open', source: 'user', round: 1,
        anchor: { text: 'two', before: 'one', after: 'three' },
      },
      {
        id: 'D1', label: 'D', file: 'a.ts', startLine: 3, endLine: 3,
        note: 'ai pin', status: 'open', source: 'ai', round: 1,
        anchor: { text: 'three', before: 'two', after: 'four' },
      },
      {
        id: 'D2', label: 'D', file: 'a.ts', startLine: 4, endLine: 4,
        note: 'ai pin done', status: 'resolved', source: 'ai', round: 1,
        anchor: { text: 'four', before: 'three', after: 'five' },
      },
    ],
  };
  fs.writeFileSync(
    path.join(dir, '.whatabout', 'pins.json'),
    JSON.stringify(pins, null, 2),
  );
  const input = {
    pins: [],
    resolve: ['D1', 'C1', 'D2', 'Z9'],
    delete: ['C1'],
  };
  fs.writeFileSync(path.join(dir, 'fin.json'), JSON.stringify(input));
  const out = execFileSync('node', [SCRIPT, 'fin.json'], {
    cwd: dir,
    encoding: 'utf8',
  });
  const summary = JSON.parse(out) as {
    finished: { resolved: number; deleted: number };
    errors: string[];
  };
  assert.deepEqual(summary.finished, { resolved: 1, deleted: 0 });
  // C1 (user pin, twice), D2 (already resolved), Z9 (unknown).
  assert.equal(summary.errors.length, 4);
  assert.ok(summary.errors.every((e) => /C1|D2|Z9/.test(e)));

  const doc = readSingleReturn<{ resolve?: string[]; delete?: string[] }>(dir);
  assert.deepEqual(doc.resolve, ['D1']);
  assert.equal(doc.delete, undefined);

  // A later delete of the same pin supersedes the earlier resolve:
  // it lands in its own return file, consumed after the resolve's file.
  fs.writeFileSync(
    path.join(dir, 'fin2.json'),
    JSON.stringify({ pins: [], delete: ['D1'] }),
  );
  const out2 = execFileSync('node', [SCRIPT, 'fin2.json'], {
    cwd: dir,
    encoding: 'utf8',
  });
  const summary2 = JSON.parse(out2) as {
    finished: { resolved: number; deleted: number };
  };
  assert.deepEqual(summary2.finished, { resolved: 0, deleted: 1 });
  const docs2 = readReturns(dir) as { resolve?: string[]; delete?: string[] }[];
  assert.equal(docs2.length, 2);
  assert.deepEqual(docs2[1].delete, ['D1']);
  assert.equal(docs2[1].resolve, undefined);
});

test('script rejects fractional line numbers', () => {
  const dir = fixture();
  fs.writeFileSync(
    path.join(dir, 'entries.json'),
    JSON.stringify([{ file: 'a.ts', startLine: 1.5 }]),
  );
  const out = execFileSync('node', [SCRIPT, 'entries.json'], {
    cwd: dir,
    encoding: 'utf8',
  });
  const res = JSON.parse(out) as { written: number; errors: string[] };
  assert.equal(res.written, 0);
  assert.ok(res.errors.some((e) => e.includes('integers')));
});

test('script survives a malformed pins.json', () => {
  const dir = fixture();
  fs.writeFileSync(
    path.join(dir, '.whatabout', 'pins.json'),
    JSON.stringify({ title: 't', round: 1, labels: 'nope', pins: 42 }),
  );
  fs.writeFileSync(
    path.join(dir, 'entries.json'),
    JSON.stringify([{ file: 'a.ts', startLine: 2 }]),
  );
  const out = execFileSync('node', [SCRIPT, 'entries.json'], {
    cwd: dir,
    encoding: 'utf8',
  });
  const res = JSON.parse(out) as { written: number; errors: string[] };
  assert.equal(res.written, 1);
  assert.deepEqual(res.errors, []);
});

test('script writes each run to its own file and reserves pending ids', () => {
  const dir = fixture();
  fs.writeFileSync(
    path.join(dir, 'e1.json'),
    JSON.stringify([{ file: 'a.ts', startLine: 1, note: 'first agent' }]),
  );
  execFileSync('node', [SCRIPT, 'e1.json'], { cwd: dir, encoding: 'utf8' });
  // No consumption in between: the second run must not reuse the first
  // run's ids, and must not overwrite its file.
  fs.writeFileSync(
    path.join(dir, 'e2.json'),
    JSON.stringify([{ file: 'a.ts', startLine: 3, note: 'second agent' }]),
  );
  execFileSync('node', [SCRIPT, 'e2.json'], { cwd: dir, encoding: 'utf8' });
  const docs = readReturns(dir) as { pins: { id: string }[] }[];
  assert.equal(docs.length, 2);
  const ids = docs.flatMap((d) => d.pins.map((p) => p.id));
  assert.equal(new Set(ids).size, ids.length);
});

test('script deletes its input after a clean run, keeps it after errors', () => {
  const dir = fixture();
  const okPath = path.join(dir, 'ok.json');
  fs.writeFileSync(
    okPath,
    JSON.stringify([{ file: 'a.ts', startLine: 1, note: 'clean' }]),
  );
  execFileSync('node', [SCRIPT, 'ok.json'], { cwd: dir, encoding: 'utf8' });
  assert.equal(fs.existsSync(okPath), false);

  const badPath = path.join(dir, 'bad.json');
  fs.writeFileSync(
    badPath,
    JSON.stringify([{ file: 'a.ts', startLine: 99, note: 'out of range' }]),
  );
  execFileSync('node', [SCRIPT, 'bad.json'], { cwd: dir, encoding: 'utf8' });
  assert.equal(fs.existsSync(badPath), true);
});

test('script creates .whatabout in a fresh workspace', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wab-script-'));
  fs.writeFileSync(path.join(dir, 'a.ts'), 'one\ntwo\n');
  fs.writeFileSync(
    path.join(dir, 'entries.json'),
    JSON.stringify([{ file: 'a.ts', startLine: 1 }]),
  );
  execFileSync('node', [SCRIPT, 'entries.json'], {
    cwd: dir,
    encoding: 'utf8',
  });
  const gitignore = fs.readFileSync(
    path.join(dir, '.whatabout', '.gitignore'),
    'utf8',
  );
  assert.ok(gitignore.includes('*'));
  const doc = readSingleReturn<{ pins: unknown[] }>(dir);
  assert.equal(doc.pins.length, 1);
});
