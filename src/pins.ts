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
  /** How the pin was resolved without the user's own hand: 'proposal'
   * when it resolved itself because its proposal was carried out, 'ai'
   * when the AI reported the work done through the return path.
   * Absent for pins the user resolved by hand. */
  resolvedBy?: 'proposal' | 'ai';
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
  if (/^[A-Za-z]:/.test(file)) return false; // drive absolute or relative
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
  const tombstoned = new Set(session.deletedIds);
  for (const pin of incoming) {
    if (tombstoned.has(pin.id)) continue;
    const clash = session.pins.find((p) => p.id === pin.id);
    if (clash) {
      // Same id and the same pin (file + anchored text): a return
      // dropped twice — dedupe as before. Same id but a DIFFERENT pin:
      // the writer allocated from a snapshot that predates the existing
      // pin (two agents returning at once). Keep both; the incoming
      // pin takes a fresh id instead of being silently dropped.
      if (clash.file === pin.file && clash.anchor.text === pin.anchor.text) {
        continue;
      }
      pin.id = nextPinId(session, pin.label);
    }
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

export interface AiFinishes {
  /** Ids of AI pins the AI reports as done (resolve). */
  resolve: string[];
  /** Ids of AI pins the AI removes outright (delete). */
  delete: string[];
}

export interface FinishResult {
  resolved: number;
  deleted: number;
  /** Ids that were not applied (unknown, the user's pins, or a
   * resolve request for an already-resolved pin). */
  rejected: string[];
}

/**
 * Apply the AI's finish instructions for its own pins. When the user
 * asks the AI to fix a pinned spot and clean up after itself, the AI
 * returns the pin id under `resolve` (kept as a record, stamped
 * resolvedBy 'ai') or `delete` (removed, tombstoned like a manual
 * delete). The user's pins are never touched — the board belongs to
 * the user, the same rule as label ownership. Deleting wins when an
 * id appears in both lists. Label pruning is the caller's job, as
 * with mergeAiPins.
 */
export function applyAiFinishes(
  session: Session,
  finishes: AiFinishes,
): FinishResult {
  const result: FinishResult = { resolved: 0, deleted: 0, rejected: [] };
  const deleteSet = new Set(finishes.delete);
  for (const id of finishes.resolve) {
    if (deleteSet.has(id)) continue; // deletion below covers it
    const pin = session.pins.find((p) => p.id === id);
    if (!pin || pin.source !== 'ai' || pin.status === 'resolved') {
      result.rejected.push(id);
      continue;
    }
    pin.status = 'resolved';
    pin.resolvedBy = 'ai';
    result.resolved++;
  }
  for (const id of finishes.delete) {
    const idx = session.pins.findIndex((p) => p.id === id);
    if (idx < 0 || session.pins[idx].source !== 'ai') {
      result.rejected.push(id);
      continue;
    }
    session.pins.splice(idx, 1);
    if (!session.deletedIds.includes(id)) session.deletedIds.push(id);
    result.deleted++;
  }
  return result;
}

export interface DiskMergeResult {
  /** Pins that existed only on disk and were adopted. */
  added: number;
  /** Local pins dropped because the other side deleted them. */
  removed: number;
  /** Disk pins adopted under a fresh id: the id was already taken by a
   * different local pin (both sides allocated it independently). */
  remapped: number;
}

/** Identity of a pin across instances: where it points. Two pins that
 * share an id but not an identity are different pins that happened to
 * be allocated the same id; two pins sharing both are one pin seen by
 * two instances. */
function samePinIdentity(a: Pin, b: Pin): boolean {
  return a.file === b.file && a.anchor.text === b.anchor.text;
}

/**
 * Fold a session read back from pins.json (written by another editor
 * instance holding the same board — VS Code and Kiro can both be open
 * on one workspace) into the live session. pins.json is otherwise a
 * whole-file overwrite, so without this fold the last instance to
 * save silently erases the other's pins.
 *
 * Rules: no pin is lost. Tombstones unite, and a deletion on either
 * side wins over a live copy on the other. For one pin seen by both
 * sides, resolution is progress and wins from either side, and `seen`
 * is monotonic. Position and anchor stay local — this instance
 * relocates against the document its user is looking at, and anchors
 * make both sides converge on the file's truth. A disk pin whose id
 * is taken by a *different* local pin is adopted under a fresh id
 * rather than conflated or dropped. Label names: a name from disk
 * fills an unnamed label; conflicting names stay local. The round
 * takes the maximum. Label pruning is the caller's job.
 */
export function mergeDiskSession(
  local: Session,
  disk: Session,
): DiskMergeResult {
  const result: DiskMergeResult = { added: 0, removed: 0, remapped: 0 };

  for (const label of disk.labels) ensureLabel(local, label.id, label.name);

  const diskTombstones = new Set(disk.deletedIds);
  local.pins = local.pins.filter((p) => {
    if (diskTombstones.has(p.id) && !disk.pins.some((d) => d.id === p.id)) {
      result.removed++;
      return false;
    }
    return true;
  });
  const tombstones = new Set([...local.deletedIds, ...disk.deletedIds]);
  local.deletedIds = [...tombstones];

  for (const diskPin of disk.pins) {
    const existing = local.pins.find((p) => p.id === diskPin.id);
    if (existing) {
      if (!samePinIdentity(existing, diskPin)) {
        const adopted: Pin = {
          ...diskPin,
          id: nextPinId(local, diskPin.label),
          anchor: { ...diskPin.anchor },
        };
        ensureLabel(local, adopted.label);
        local.pins.push(adopted);
        result.remapped++;
      } else {
        if (diskPin.status === 'resolved' && existing.status !== 'resolved') {
          existing.status = 'resolved';
          existing.resolvedBy = diskPin.resolvedBy;
        }
        if (diskPin.seen) existing.seen = true;
      }
      continue;
    }
    if (tombstones.has(diskPin.id)) continue;
    ensureLabel(local, diskPin.label);
    local.pins.push({ ...diskPin, anchor: { ...diskPin.anchor } });
    result.added++;
  }

  local.round = Math.max(local.round, disk.round);
  return result;
}
