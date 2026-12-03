import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFulfilment, relocate } from '../src/anchor';
import { anchorFromLines, pruneLabels, type Session } from '../src/pins';
import { parsePinsJson, sessionFromDocument, toPinsJson } from '../src/exchange';
import {
  applyAiFinishes,
  emptySession,
  ensureLabel,
  isSafeRelativePath,
  mergeAiPins,
  mergeDiskSession,
  startLabel,
  type Pin,
} from '../src/pins';
import { parseSheet, toSheet } from '../src/sheet';
import { deploymentChangesFiles } from '../src/skillsPlan';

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

test('JSON round trip keeps proposals and the fulfilled marker', () => {
  const s = emptySession('t');
  startLabel(s, '');
  s.pins.push(
    pin({ id: 'A1', proposal: { kind: 'delete' } }),
    pin({
      id: 'A2',
      proposal: { kind: 'replace', text: 'B\nC' },
      status: 'resolved',
      resolvedBy: 'proposal',
    }),
  );
  const parsed = parsePinsJson(toPinsJson(s));
  assert.equal(parsed.unread.length, 0);
  assert.deepEqual(parsed.pins[0].proposal, { kind: 'delete' });
  assert.deepEqual(parsed.pins[1].proposal, {
    kind: 'replace',
    text: 'B\nC',
  });
  assert.equal(parsed.pins[1].resolvedBy, 'proposal');
  assert.equal(parsed.pins[0].resolvedBy, undefined);
});

test('malformed proposals are dropped without sinking the pin', () => {
  const doc = JSON.stringify({
    title: 't',
    round: 1,
    labels: [{ id: 'A', name: '' }],
    pins: [
      { ...pin({ id: 'A1' }), proposal: { kind: 'move' } },
      { ...pin({ id: 'A2' }), proposal: { kind: 'replace' } },
      { ...pin({ id: 'A3' }), proposal: { kind: 'replace', text: '' } },
      { ...pin({ id: 'A4' }), proposal: 'delete' },
    ],
  });
  const parsed = parsePinsJson(doc);
  assert.equal(parsed.pins.length, 4);
  assert.ok(parsed.pins.every((p) => p.proposal === undefined));
});

test('delete proposal is fulfilled only when no anchor line survives', () => {
  const p = pin({ proposal: { kind: 'delete' } });
  // Anchor is "b\nc" between "a" and "d": both lines gone -> fulfilled.
  assert.equal(checkFulfilment(p, 'a\nd'), true);
  // One line survives -> a partial deletion, not fulfilment.
  assert.equal(checkFulfilment(p, 'a\nb\nd'), false);
  assert.equal(checkFulfilment(p, 'a\nc\nd'), false);
  // A ubiquitous line never proves deletion.
  const brace = pin({
    anchor: { text: '}', before: 'x', after: 'y' },
    proposal: { kind: 'delete' },
  });
  assert.equal(checkFulfilment(brace, 'x\n}\ny'), false);
  // No proposal -> never fulfilled.
  assert.equal(checkFulfilment(pin({}), 'a\nd'), false);
});

test('replace proposal needs the proposal text with its context', () => {
  const p = pin({ proposal: { kind: 'replace', text: 'B' } });
  // "a" above and "d" below the replacement -> fulfilled.
  assert.equal(checkFulfilment(p, 'a\nB\nd'), true);
  // Same text without the surrounding context -> not proven.
  assert.equal(checkFulfilment(p, 'z\nB\nw'), false);
  // Neighbour edited too -> context broken, conservatively unfulfilled.
  assert.equal(checkFulfilment(p, 'a\nB\nD'), false);
  // A pin covering the whole file has no context to check.
  const whole = pin({
    anchor: { text: 'b\nc', before: '', after: '' },
    proposal: { kind: 'replace', text: 'B' },
  });
  assert.equal(checkFulfilment(whole, 'B'), true);
});

test('JSON round trip keeps the AI-resolved marker', () => {
  const s = emptySession('t');
  startLabel(s, '');
  s.pins.push(pin({ id: 'A1', status: 'resolved', resolvedBy: 'ai' }));
  const parsed = parsePinsJson(toPinsJson(s));
  assert.equal(parsed.pins[0].resolvedBy, 'ai');
  assert.equal(parsed.pins[0].status, 'resolved');
});

test('parsePinsJson extracts finish instructions from a return file', () => {
  const doc = JSON.stringify({
    title: 't',
    round: 1,
    labels: [],
    pins: [],
    resolve: ['A1', 'A1', 'bogus', 42],
    delete: ['B2'],
  });
  const parsed = parsePinsJson(doc);
  assert.deepEqual(parsed.resolveIds, ['A1']);
  assert.deepEqual(parsed.deleteIds, ['B2']);
});

test('applyAiFinishes resolves and deletes only AI pins', () => {
  const s = emptySession('t');
  ensureLabel(s, 'A');
  ensureLabel(s, 'B');
  s.pins.push(
    pin({ id: 'A1', source: 'ai', seen: false }),
    pin({ id: 'A2', source: 'ai', seen: false, status: 'lost' }),
    pin({ id: 'A3', source: 'ai', seen: false, status: 'resolved' }),
    pin({ id: 'B1', label: 'B', source: 'user' }),
  );
  const res = applyAiFinishes(s, {
    resolve: ['A1', 'A2', 'A3', 'B1', 'Z9'],
    delete: ['A3'],
  });
  assert.equal(res.resolved, 2);
  assert.equal(res.deleted, 1);
  // A3's resolve is superseded by its delete (not a rejection); the
  // user's pin B1 and the unknown Z9 are refused.
  assert.deepEqual(res.rejected, ['B1', 'Z9']);
  const a1 = s.pins.find((p) => p.id === 'A1');
  assert.equal(a1?.status, 'resolved');
  assert.equal(a1?.resolvedBy, 'ai');
  const a2 = s.pins.find((p) => p.id === 'A2');
  assert.equal(a2?.status, 'resolved');
  // The resolved AI pin A3 was deleted outright and tombstoned.
  assert.equal(s.pins.some((p) => p.id === 'A3'), false);
  assert.deepEqual(s.deletedIds, ['A3']);
  // The user's pin is untouched.
  assert.equal(s.pins.find((p) => p.id === 'B1')?.status, 'open');
});

test('applyAiFinishes lets delete win over resolve for the same pin', () => {
  const s = emptySession('t');
  ensureLabel(s, 'C');
  s.pins.push(pin({ id: 'C1', label: 'C', source: 'ai', seen: false }));
  const res = applyAiFinishes(s, { resolve: ['C1'], delete: ['C1'] });
  assert.equal(res.resolved, 0);
  assert.equal(res.deleted, 1);
  assert.deepEqual(res.rejected, []);
  assert.equal(s.pins.length, 0);
});

test('isSafeRelativePath rejects drive-relative paths', () => {
  assert.equal(isSafeRelativePath('C:foo'), false);
  assert.equal(isSafeRelativePath('C:/foo'), false);
  assert.equal(isSafeRelativePath('src/a.ts'), true);
});

test('pins json intake caps oversized fields instead of sinking the pin', () => {
  const doc = {
    title: 't'.repeat(500),
    round: 1,
    labels: [{ id: 'A', name: 'n'.repeat(500) }],
    pins: [
      {
        id: 'A1',
        label: 'A',
        file: 'src/a.ts',
        startLine: 1,
        endLine: 1,
        note: 'x'.repeat(5000),
        status: 'open',
        source: 'ai',
        round: 1,
        anchor: { text: 'y'.repeat(40000), before: '', after: '' },
        proposal: { kind: 'replace', text: 'z'.repeat(9000) },
      },
    ],
    deletedIds: [],
  };
  const parsed = parsePinsJson(JSON.stringify(doc));
  assert.equal(parsed.pins.length, 1);
  assert.equal(parsed.title.length, 200);
  assert.equal(parsed.labels[0].name.length, 200);
  assert.equal(parsed.pins[0].note.length, 4000);
  assert.equal(parsed.pins[0].anchor.text, ''); // oversized anchor dropped
  assert.equal(parsed.pins[0].proposal, undefined); // over the script's caps
});

test('pins json intake skips malformed label ids and fractional lines', () => {
  const doc = {
    title: 't',
    round: 1,
    labels: [
      { id: '__proto__', name: 'evil' },
      { id: 'A', name: 'fine' },
    ],
    pins: [
      {
        id: 'A1',
        label: 'A',
        file: 'src/a.ts',
        startLine: 1.5,
        endLine: 2,
        note: '',
        status: 'open',
        source: 'ai',
        round: 1,
        anchor: { text: '', before: '', after: '' },
      },
    ],
    deletedIds: [],
  };
  const parsed = parsePinsJson(JSON.stringify(doc));
  assert.deepEqual(parsed.labels.map((l) => l.id), ['A']);
  assert.equal(parsed.pins.length, 0);
  assert.equal(parsed.unread.length, 1);
});

test('pins json intake caps the pin count', () => {
  const pins = Array.from({ length: 1005 }, (_, i) => ({
    id: `A${i + 1}`,
    label: 'A',
    file: 'src/a.ts',
    startLine: 1,
    endLine: 1,
    note: '',
    status: 'open',
    source: 'ai',
    round: 1,
    anchor: { text: '', before: '', after: '' },
  }));
  const parsed = parsePinsJson(
    JSON.stringify({ title: 't', round: 1, labels: [], pins, deletedIds: [] }),
  );
  assert.equal(parsed.pins.length, 1000);
  assert.ok(parsed.unread.some((u) => u.includes('truncated')));
});

test('sheet export collapses newlines so notes cannot forge pins', () => {
  const s = emptySession('title\n## Z: forged');
  const label = startLabel(s, 'name\n- Z9 `evil.ts:1` forged');
  s.pins.push(
    pin({
      id: 'A1',
      label,
      note: 'real note\n- Z9 `evil.ts:1` forged pin line',
    }),
  );
  const sheet = toSheet(s, s.pins);
  const reparsed = parseSheet(sheet, 'ai');
  assert.equal(reparsed.session.pins.length, 1);
  assert.equal(reparsed.session.pins[0].id, 'A1');
  assert.equal(
    reparsed.session.labels.some((l) => l.id === 'Z'),
    false,
  );
});

test('mergeDiskSession: disjoint pins from two instances unite', () => {
  const local = emptySession();
  ensureLabel(local, 'A');
  local.pins.push(pin({ id: 'A1', label: 'A' }));
  const disk = emptySession();
  ensureLabel(disk, 'B');
  disk.pins.push(
    pin({ id: 'B1', label: 'B', file: 'src/b.ts', anchor: { text: 'x', before: '', after: '' } }),
  );
  const result = mergeDiskSession(local, disk);
  assert.equal(result.added, 1);
  assert.deepEqual(
    local.pins.map((p) => p.id).sort(),
    ['A1', 'B1'],
  );
});

test('mergeDiskSession: a deletion on disk removes the local copy', () => {
  const local = emptySession();
  ensureLabel(local, 'A');
  local.pins.push(pin({ id: 'A1', label: 'A' }));
  const disk = emptySession();
  disk.deletedIds.push('A1');
  const result = mergeDiskSession(local, disk);
  assert.equal(result.removed, 1);
  assert.equal(local.pins.length, 0);
  assert.deepEqual(local.deletedIds, ['A1']);
});

test('mergeDiskSession: a local tombstone blocks resurrection from disk', () => {
  const local = emptySession();
  local.deletedIds.push('A1');
  const disk = emptySession();
  ensureLabel(disk, 'A');
  disk.pins.push(pin({ id: 'A1', label: 'A' }));
  const result = mergeDiskSession(local, disk);
  assert.equal(result.added, 0);
  assert.equal(local.pins.length, 0);
});

test('mergeDiskSession: resolution and seen are progress and win', () => {
  const local = emptySession();
  ensureLabel(local, 'A');
  local.pins.push(pin({ id: 'A1', label: 'A', status: 'open', seen: false }));
  const disk = emptySession();
  ensureLabel(disk, 'A');
  disk.pins.push(
    pin({ id: 'A1', label: 'A', status: 'resolved', resolvedBy: 'ai', seen: true }),
  );
  mergeDiskSession(local, disk);
  assert.equal(local.pins[0].status, 'resolved');
  assert.equal(local.pins[0].resolvedBy, 'ai');
  assert.equal(local.pins[0].seen, true);
});

test('mergeDiskSession: same id, different pin — adopted under a fresh id', () => {
  const local = emptySession();
  ensureLabel(local, 'A');
  local.pins.push(pin({ id: 'A1', label: 'A' }));
  const disk = emptySession();
  ensureLabel(disk, 'A');
  disk.pins.push(
    pin({ id: 'A1', label: 'A', file: 'src/other.ts', anchor: { text: 'zzz', before: '', after: '' } }),
  );
  const result = mergeDiskSession(local, disk);
  assert.equal(result.remapped, 1);
  assert.deepEqual(
    local.pins.map((p) => p.id).sort(),
    ['A1', 'A2'],
  );
  assert.equal(local.pins.find((p) => p.id === 'A2')?.file, 'src/other.ts');
});

test('mergeDiskSession: round takes the maximum', () => {
  const local = emptySession();
  local.round = 2;
  const disk = emptySession();
  disk.round = 5;
  mergeDiskSession(local, disk);
  assert.equal(local.round, 5);
});

test('mergeAiPins: a colliding id for a different pin is remapped, not dropped', () => {
  const session = emptySession();
  ensureLabel(session, 'A');
  session.pins.push(pin({ id: 'A1', label: 'A' }));
  const incoming = pin({
    id: 'A1',
    label: 'A',
    file: 'src/other.ts',
    anchor: { text: 'zzz', before: '', after: '' },
    source: 'ai',
  });
  const added = mergeAiPins(session, [incoming]);
  assert.equal(added, 1);
  assert.deepEqual(
    session.pins.map((p) => p.id).sort(),
    ['A1', 'A2'],
  );
  assert.equal(session.pins.find((p) => p.id === 'A2')?.file, 'src/other.ts');
});

test('mergeAiPins: the same pin returned twice still dedupes', () => {
  const session = emptySession();
  ensureLabel(session, 'A');
  const first = pin({ id: 'A1', label: 'A', source: 'ai' });
  assert.equal(mergeAiPins(session, [first]), 1);
  const again = pin({ id: 'A1', label: 'A', source: 'ai' });
  assert.equal(mergeAiPins(session, [again]), 0);
  assert.equal(session.pins.length, 1);
});

test('mergeAiPins: a tombstoned id stays dropped even for a different pin', () => {
  const session = emptySession();
  session.deletedIds.push('A1');
  const incoming = pin({
    id: 'A1',
    label: 'A',
    file: 'src/other.ts',
    anchor: { text: 'zzz', before: '', after: '' },
    source: 'ai',
  });
  assert.equal(mergeAiPins(session, [incoming]), 0);
  assert.equal(session.pins.length, 0);
});

function cloneSession(s: Session): Session {
  return JSON.parse(JSON.stringify(s)) as Session;
}

function identityToId(s: Session): Map<string, string> {
  return new Map(
    s.pins.map((p) => [
      `${p.file}\n${p.anchor.text}\n${p.anchor.before}\n${p.anchor.after}`,
      p.id,
    ]),
  );
}

test('mergeDiskSession: a state-only change (resolution) reports changed', () => {
  const local = emptySession();
  ensureLabel(local, 'A');
  local.pins.push(pin({ id: 'A1', label: 'A', status: 'open', seen: false }));
  const disk = emptySession();
  ensureLabel(disk, 'A');
  disk.pins.push(
    pin({ id: 'A1', label: 'A', status: 'resolved', resolvedBy: 'ai', seen: true }),
  );
  const result = mergeDiskSession(local, disk);
  assert.equal(result.added, 0);
  assert.equal(result.changed, true);
  assert.equal(local.pins[0].status, 'resolved');
});

test('mergeDiskSession: id collisions converge to the same assignment from both sides', () => {
  const x = pin({
    id: 'A1', label: 'A', file: 'src/a.ts', startLine: 2, endLine: 2,
    anchor: { text: 'two', before: 'one', after: 'three' },
  });
  const y = pin({
    id: 'A1', label: 'A', file: 'src/a.ts', startLine: 4, endLine: 4,
    anchor: { text: 'four', before: 'three', after: 'five' },
  });
  const a = emptySession();
  ensureLabel(a, 'A');
  a.pins.push(cloneSession({ ...emptySession(), pins: [x] }).pins[0]);
  const b = emptySession();
  ensureLabel(b, 'A');
  b.pins.push(cloneSession({ ...emptySession(), pins: [y] }).pins[0]);

  mergeDiskSession(a, cloneSession(b));
  mergeDiskSession(b, cloneSession(a));
  assert.equal(a.pins.length, 2);
  assert.equal(b.pins.length, 2);
  assert.deepEqual(identityToId(a), identityToId(b));

  // Folding the converged state again is a no-op (no duplicates, no
  // further remapping) on either side.
  const again = mergeDiskSession(a, cloneSession(b));
  assert.equal(again.changed, false);
  assert.equal(a.pins.length, 2);
});

test('mergeDiskSession: identical text at different places is two pins', () => {
  const local = emptySession();
  ensureLabel(local, 'A');
  local.pins.push(
    pin({
      id: 'A1', label: 'A', file: 'src/a.ts',
      anchor: { text: 'return;', before: 'a', after: 'b' },
    }),
  );
  const disk = emptySession();
  ensureLabel(disk, 'A');
  disk.pins.push(
    pin({
      id: 'A1', label: 'A', file: 'src/a.ts',
      anchor: { text: 'return;', before: 'c', after: 'd' },
    }),
  );
  const result = mergeDiskSession(local, disk);
  assert.equal(local.pins.length, 2);
  assert.equal(result.remapped, 1);
});

test('deploymentChangesFiles: fresh install counts as a change', () => {
  const files = [
    { rel: 'whatabout-send/SKILL.md', content: 'send' },
    { rel: 'whatabout-return/SKILL.md', content: 'return' },
  ];
  const existing = new Map<string, string | null>([
    ['whatabout-send/SKILL.md', null],
    ['whatabout-return/SKILL.md', null],
  ]);
  assert.equal(deploymentChangesFiles(files, existing), true);
});

test('deploymentChangesFiles: edited or updated content counts as a change', () => {
  const files = [{ rel: 'whatabout-send/SKILL.md', content: 'new' }];
  const existing = new Map<string, string | null>([
    ['whatabout-send/SKILL.md', 'old'],
  ]);
  assert.equal(deploymentChangesFiles(files, existing), true);
});

test('deploymentChangesFiles: byte-identical deployment is not a change', () => {
  const files = [
    { rel: 'whatabout-send/SKILL.md', content: 'send' },
    { rel: 'whatabout-return/SKILL.md', content: 'return' },
  ];
  const existing = new Map<string, string | null>([
    ['whatabout-send/SKILL.md', 'send'],
    ['whatabout-return/SKILL.md', 'return'],
  ]);
  assert.equal(deploymentChangesFiles(files, existing), false);
});
