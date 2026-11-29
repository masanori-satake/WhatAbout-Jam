import assert from 'node:assert/strict';
import { test } from 'node:test';
import { relocate } from '../src/anchor';
import { anchorFromLines, pruneLabels, type Session } from '../src/pins';
import { parsePinsJson, sessionFromDocument, toPinsJson } from '../src/exchange';
import {
  emptySession,
  ensureLabel,
  mergeAiPins,
  startLabel,
  type Pin,
} from '../src/pins';
import { parseSheet, toSheet } from '../src/sheet';

function pin(partial: Partial<Pin>): Pin {
  return {
    id: 'A1',
    label: 'A',
    file: 'src/a.ts',
    startLine: 2,
    endLine: 3,
    note: '',
    status: 'open',
    source: 'user',
    round: 1,
    seen: true,
    anchor: { text: 'b\nc', before: 'a', after: 'd' },
    ...partial,
  };
}

test('sheet round trip keeps labels, pins and notes', () => {
  const s = emptySession('確認');
  const a = startLabel(s, '文字が切れている');
  ensureLabel(s, a);
  s.pins.push(
    pin({ id: 'A1', label: 'A', note: '3行目だけ切れる' }),
    pin({
      id: 'A2',
      label: 'A',
      file: 'src/b.ts',
      startLine: 5,
      endLine: 5,
      note: '',
    }),
  );
  const text = toSheet(s, s.pins);
  const { session, unread } = parseSheet(text, 'ai');
  assert.equal(unread.length, 0);
  assert.equal(session.title, '確認');
  assert.equal(session.labels[0].name, '文字が切れている');
  assert.equal(session.pins.length, 2);
  assert.equal(session.pins[0].note, '3行目だけ切れる');
  assert.equal(session.pins[1].startLine, 5);
  assert.equal(session.pins[1].endLine, 5);
  assert.equal(session.pins[0].source, 'ai');
});

test('unparseable pin-like lines are reported as unread', () => {
  const text = [
    '# Jam: x',
    '## A: 現象',
    '- A1 src/a.ts:10 行をバッククォートで囲み忘れた',
    '- A2 `src/a.ts:20-22` 正常なピン',
  ].join('\n');
  const { session, unread } = parseSheet(text, 'ai');
  assert.equal(session.pins.length, 1);
  assert.equal(session.pins[0].id, 'A2');
  assert.equal(unread.length, 1);
});

test('relocate follows an inserted line above', () => {
  const text = ['x', 'a', 'b', 'c', 'd'].join('\n');
  const r = relocate(pin({}), text);
  assert.deepEqual(r, { startLine: 3, endLine: 4 });
});

test('relocate prefers context when the text repeats', () => {
  const text = ['a', 'b', 'c', 'd', 'z', 'b', 'c', 'w'].join('\n');
  const r = relocate(pin({}), text);
  assert.deepEqual(r, { startLine: 2, endLine: 3 });
});

test('relocate returns null when the anchor is gone', () => {
  const text = ['a', 'x', 'y', 'd'].join('\n');
  assert.equal(relocate(pin({}), text), null);
});

test('pins json round trip keeps round and source', () => {
  const s = emptySession('往復');
  startLabel(s, '現象');
  s.pins.push(pin({ id: 'A1', label: 'A' }));
  const doc = parsePinsJson(toPinsJson(s));
  assert.equal(doc.unread.length, 0);
  assert.equal(doc.title, '往復');
  assert.equal(doc.pins[0].id, 'A1');
  assert.equal(doc.pins[0].round, 1);
});

test('pins json rejects pins that point outside the workspace', () => {
  const doc = (file: string) =>
    JSON.stringify({
      title: 't',
      round: 1,
      labels: [],
      pins: [
        {
          id: 'A1', label: 'A', file, startLine: 1, endLine: 1, note: '',
          status: 'open', source: 'ai', round: 1,
          anchor: { text: '', before: '', after: '' },
        },
      ],
    });
  for (const bad of ['../secret.txt', 'a/../../b', '/etc/passwd', 'C:\\x.txt', '..\\win.txt']) {
    const parsed = parsePinsJson(doc(bad));
    assert.equal(parsed.pins.length, 0, bad);
    assert.equal(parsed.unread.length, 1, bad);
  }
  assert.equal(parsePinsJson(doc('src/a.ts')).pins.length, 1);
});

test('pins json parsing tolerates a broken entry', () => {
  const text = JSON.stringify({
    title: 'x',
    round: 3,
    labels: [{ id: 'A', name: 'n' }],
    pins: [
      { id: 'A1', label: 'A', file: 'src/a.ts', startLine: 2 },
      { id: 'bad', label: 'A', file: 'src/a.ts', startLine: 2 },
      { id: 'A2', label: 'A', file: '', startLine: 2 },
    ],
  });
  const doc = parsePinsJson(text);
  assert.equal(doc.pins.length, 1);
  assert.equal(doc.unread.length, 2);
  assert.equal(doc.round, 3);
});

test('mergeAiPins stamps source and round, then advances the round', () => {
  const s = emptySession('x');
  startLabel(s, '現象');
  const incoming = pin({ id: 'A1', label: 'A', source: 'user', round: 99 });
  const added = mergeAiPins(s, [incoming]);
  assert.equal(added, 1);
  assert.equal(s.pins[0].source, 'ai');
  assert.equal(s.pins[0].round, 1);
  assert.equal(s.pins[0].seen, false);
  assert.equal(s.round, 2);
  // A duplicate id is skipped and does not advance the round again.
  const again = mergeAiPins(s, [pin({ id: 'A1', label: 'A' })]);
  assert.equal(again, 0);
  assert.equal(s.round, 2);
});

test('mergeAiPins never resurrects a tombstoned (deleted) pin', () => {
  const s = emptySession();
  s.deletedIds.push('E1');
  const added = mergeAiPins(s, [pin({ id: 'E1', label: 'E' })]);
  assert.equal(added, 0);
  assert.equal(s.pins.length, 0);
  assert.equal(s.labels.length, 0);
});

test('pins json round trip keeps deletedIds', () => {
  const s = emptySession();
  s.deletedIds.push('C3', 'E1');
  const back = sessionFromDocument(parsePinsJson(toPinsJson(s)));
  assert.deepEqual(back.deletedIds, ['C3', 'E1']);
});

test('anchorFromLines captures text and context', () => {
  const lines = ['one', 'two', 'three', 'four'];
  const mid = anchorFromLines(lines, 2, 3);
  assert.equal(mid.text, 'two\nthree');
  assert.equal(mid.before, 'one');
  assert.equal(mid.after, 'four');
  const edge = anchorFromLines(lines, 1, 4);
  assert.equal(edge.before, '');
  assert.equal(edge.after, '');
});

test('pruneLabels drops empty labels and repairs currentLabel', () => {
  const s: Session = {
    title: 't',
    round: 1,
    currentLabel: 'B',
    deletedIds: [],
    labels: [
      { id: 'A', name: '' },
      { id: 'B', name: '' },
      { id: 'C', name: '' },
    ],
    pins: [pin({ id: 'A1', label: 'A' }), pin({ id: 'C1', label: 'C' })],
  };
  pruneLabels(s);
  assert.deepEqual(
    s.labels.map((l) => l.id),
    ['A', 'C'],
  );
  assert.equal(s.currentLabel, 'C');
});

test('pruneLabels keeps protected pin-less labels', () => {
  const s: Session = {
    title: 't',
    round: 1,
    currentLabel: 'B',
    deletedIds: [],
    labels: [
      { id: 'A', name: '' },
      { id: 'B', name: 'just created' },
      { id: 'C', name: '' },
    ],
    pins: [pin({ id: 'A1', label: 'A' })],
  };
  pruneLabels(s, new Set(['B']));
  assert.deepEqual(
    s.labels.map((l) => l.id),
    ['A', 'B'],
  );
  assert.equal(s.currentLabel, 'B');
});
