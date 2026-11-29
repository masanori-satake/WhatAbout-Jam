// Pin / label / session model for WhatAbout-Jam. Pure module (no vscode).

export type PinStatus = 'open' | 'resolved' | 'lost';
export type PinSource = 'user' | 'ai';

/** A machine-readable change an AI pin proposes for its own range.
 * The note carries the "why" in words; the proposal carries the "what"
 * in a form the extension can verify. When the user carries the
 * proposal out (by hand, in their own editor), the pin resolves
 * itself — see checkFulfilment in anchor.ts. The extension never
 * applies a proposal; it only detects that it happened. */
export type PinProposal =
  | { kind: 'delete' }
  | { kind: 'replace'; text: string };

export interface PinAnchor {
  /** Full text of the pinned range (lines joined with \n). */
  text: string;
  /** Text of the line immediately before the range ('' if none). */
  before: string;
  /** Text of the line immediately after the range ('' if none). */
  after: string;
}

export interface Pin {
  /** e.g. "A1" */
  id: string;
  /** e.g. "A" */
  label: string;
  /** Workspace-relative path, forward slashes. */
  file: string;
  /** 1-based, inclusive. */
  startLine: number;
  /** 1-based, inclusive. */
  endLine: number;
  note: string;
  /** Optional change proposal (AI pins, via the return path only). */
  proposal?: PinProposal;
  status: PinStatus;
  /** Set when the pin resolved itself because its proposal was
   * carried out; absent for pins the user resolved by hand. */
  resolvedBy?: 'proposal';
  source: PinSource;
  /** Exchange round in which this pin was created (1-based). */
  round: number;
  /** AI pins start unseen; revealing one marks it seen. User pins are
   * always seen. Drives the tree badge count. */
  seen: boolean;
  anchor: PinAnchor;
}

export interface Label {
  /** e.g. "A" */
  id: string;
  /** Free-form phenomenon name (may be ''). */
  name: string;
}

export interface Session {
  title: string;
  labels: Label[];
  pins: Pin[];
  /** Label that new pins attach to. */
  currentLabel: string;
  /** Current exchange round. User pins take this round; when AI pins are
   * merged, the round advances so the next user pins start a new round. */
  round: number;
  /** Ids of pins the user deleted. A stale or cumulative return file may
   * still carry them; tombstoned ids are never merged again. */
  deletedIds: string[];
}

/** Build a relocation anchor from plain document lines (1-based range). */
export function anchorFromLines(
  lines: string[],
  startLine: number,
  endLine: number,
): PinAnchor {
  return {
    text: lines.slice(startLine - 1, endLine).join('\n'),
    before: startLine >= 2 ? (lines[startLine - 2] ?? '') : '',
    after: lines[endLine] ?? '',
  };
}

/** Remove labels that no longer hold any pin, and repair currentLabel.
 * A label is just a grouping for its pins; with no pins left it should
 * not linger in the composer chips or block its letter. Labels in
 * `keep` survive without pins — the composer protects labels it has
 * just created, so they are not pruned before their first pin. */
export function pruneLabels(
  session: Session,
  keep?: ReadonlySet<string>,
): void {
  session.labels = session.labels.filter(
    (l) => session.pins.some((p) => p.label === l.id) || keep?.has(l.id),
  );
  if (
    session.currentLabel &&
    !session.labels.some((l) => l.id === session.currentLabel)
  ) {
    session.currentLabel =
      session.labels[session.labels.length - 1]?.id ?? '';
  }
}

/** Pin files are workspace-relative by design. Reject absolute paths
 * (POSIX, Windows drive, UNC) and any '..' segment, so a crafted return
 * file or sheet can never point a pin — and the context a Skill expands
 * from it — at files outside the workspace. */
export function isSafeRelativePath(file: string): boolean {
  if (!file || file.trim() === '') return false;
  if (file.startsWith('/') || file.startsWith('\\')) return false;
  if (/^[A-Za-z]:[\\/]/.test(file)) return false;
  return !file.split(/[\\/]/).some((seg) => seg === '..');
}

export function emptySession(title = 'Jam session'): Session {
  return { title, labels: [], pins: [], currentLabel: '', round: 1, deletedIds: [] };
}

/** Next label letter: A..Z, then AA, AB... */
export function nextLabelId(existing: string[]): string {
  const used = new Set(existing);
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const a of letters) {
    if (!used.has(a)) return a;
  }
  for (const a of letters) {
    for (const b of letters) {
      const id = a + b;
      if (!used.has(id)) return id;
    }
  }
  return `L${existing.length + 1}`;
}

/** Next pin id within a label: A1, A2, ... considering existing pins. */
export function nextPinId(session: Session, label: string): string {
  let max = 0;
  for (const p of session.pins) {
    if (p.label !== label) continue;
    const n = Number.parseInt(p.id.slice(label.length), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${label}${max + 1}`;
}

/** Ensure the label exists in the session; returns the (possibly new) label. */
export function ensureLabel(session: Session, id: string, name = ''): Label {
  let label = session.labels.find((l) => l.id === id);
  if (!label) {
    label = { id, name };
    session.labels.push(label);
  } else if (name && !label.name) {
    label.name = name;
  }
  return label;
}

/** Start a fresh label and make it current. Returns the new label id. */
export function startLabel(session: Session, name = ''): string {
  const id = nextLabelId(session.labels.map((l) => l.id));
  ensureLabel(session, id, name);
  session.currentLabel = id;
  return id;
}

/**
 * Merge pins that arrived from the AI. Each incoming pin is stamped with
 * source 'ai' and the current round; ids that already exist are skipped.
 * When at least one pin is merged, the session round advances.
 * Returns how many pins were added.
 */
export function mergeAiPins(session: Session, incoming: Pin[]): number {
  let added = 0;
  for (const pin of incoming) {
    if (session.pins.some((p) => p.id === pin.id)) continue;
    if (session.deletedIds.includes(pin.id)) continue;
    ensureLabel(session, pin.label);
    pin.source = 'ai';
    pin.round = session.round;
    pin.seen = false;
    session.pins.push(pin);
    added++;
  }
  if (added > 0) session.round += 1;
  return added;
}
