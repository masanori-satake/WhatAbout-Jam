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
      // Same id and the same pin (file + anchor, neighbours included):
      // a return dropped twice — dedupe as before. Same id but a
      // DIFFERENT pin: the writer allocated from a snapshot that
      // predates the existing pin (two agents returning at once).
      // Keep both; the incoming pin takes a fresh id instead of being
      // silently dropped.
      if (
        clash.file === pin.file &&
        clash.anchor.text === pin.anchor.text &&
        clash.anchor.before === pin.anchor.before &&
        clash.anchor.after === pin.anchor.after
      ) {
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
  /** Pins whose id changed so both sides of an id collision survive. */
  remapped: number;
  /** True when anything at all changed, including state-only movement
   * (a resolution, a seen flag, a label name, the round). */
  changed: boolean;
}

/** Identity of a pin across instances: where it points, exactly. The
 * anchor (text plus its neighbouring lines) is fixed at creation and
 * never rewritten for a pin already in the session, so two pins that
 * share an identity are one pin seen by two instances, and two pins
 * that share only an id are different pins that happened to be
 * allocated the same id. Identical text at a different place in the
 * file has different neighbours, hence a different identity. */
function pinIdentityKey(p: Pin): string {
  return [p.file, p.anchor.text, p.anchor.before, p.anchor.after].join('\n');
}

function sessionFingerprint(s: Session): string {
  const pins = s.pins.map((p) => JSON.stringify(p)).sort();
  return JSON.stringify({
    pins,
    labels: s.labels,
    round: s.round,
    deletedIds: [...s.deletedIds].sort(),
  });
}

/**
 * Fold a session read back from pins.json (written by another editor
 * instance holding the same board — VS Code and Kiro can both be open
 * on one workspace) into the live session. pins.json is otherwise a
 * whole-file overwrite, so without this fold the last instance to
 * save silently erases the other's pins.
 *
 * Rules: no pin is lost, and no pin is duplicated. Pins are matched
 * across instances by identity (file + anchor), not by id. Tombstones
 * unite, and a deletion on either side wins over a live copy on the
 * other. For one pin seen by both sides, resolution is progress and
 * wins from either side, and `seen` is monotonic. Position stays
 * local — this instance relocates against the document its user is
 * looking at, and anchors make both sides converge on the file's
 * truth.
 *
 * Ids are display labels, and both sides may have allocated the same
 * id to different pins. Id assignment is therefore recomputed over
 * the identity union with a deterministic rule (uncontested claims
 * keep their id; contested ids go to the first identity in identity
 * order, the rest fall back to their other claims or the smallest
 * free id in their label), so two instances folding the same union
 * land on the same assignment instead of remapping each other's pins
 * again on every round trip. Label names: a name from disk fills an
 * unnamed label; conflicting names stay local. The round takes the
 * maximum. Label pruning is the caller's job.
 */
export function mergeDiskSession(
  local: Session,
  disk: Session,
): DiskMergeResult {
  const result: DiskMergeResult = {
    added: 0,
    removed: 0,
    remapped: 0,
    changed: false,
  };
  const before = sessionFingerprint(local);

  for (const label of disk.labels) ensureLabel(local, label.id, label.name);

  const tombstones = new Set([...local.deletedIds, ...disk.deletedIds]);
  local.deletedIds = [...tombstones];
  const diskTombstones = new Set(disk.deletedIds);
  const diskIdentities = new Set(disk.pins.map(pinIdentityKey));

  // A pin the other side deleted is dropped — unless the disk session
  // still holds the same pin (by identity) under another id, in which
  // case it lives on and the union below sorts the id out.
  local.pins = local.pins.filter((p) => {
    if (diskTombstones.has(p.id) && !diskIdentities.has(pinIdentityKey(p))) {
      result.removed++;
      return false;
    }
    return true;
  });

  interface Side {
    local?: Pin;
    disk?: Pin;
    claims: Set<string>;
  }
  const byIdentity = new Map<string, Side>();
  const addSide = (pin: Pin, side: 'local' | 'disk'): void => {
    const key = pinIdentityKey(pin);
    let entry = byIdentity.get(key);
    if (!entry) {
      entry = { claims: new Set() };
      byIdentity.set(key, entry);
    }
    entry[side] = pin;
    entry.claims.add(pin.id);
  };
  for (const p of local.pins) addSide(p, 'local');
  for (const p of disk.pins) {
    // Deleted on this side and not held here: the disk copy is stale.
    if (tombstones.has(p.id) && !byIdentity.has(pinIdentityKey(p))) continue;
    addSide(p, 'disk');
  }

  // Deterministic id assignment over the union.
  const claimants = new Map<string, string[]>();
  for (const [key, entry] of byIdentity) {
    for (const id of entry.claims) {
      const list = claimants.get(id) ?? [];
      list.push(key);
      claimants.set(id, list);
    }
  }
  const assigned = new Map<string, string>();
  const usedIds = new Set<string>();
  const assign = (key: string, id: string): void => {
    assigned.set(key, id);
    usedIds.add(id);
  };
  // Uncontested claims keep their id.
  for (const [key, entry] of byIdentity) {
    if (entry.claims.size !== 1) continue;
    const [id] = entry.claims;
    if (claimants.get(id)?.length === 1) assign(key, id);
  }
  // A claim is safe once no other unassigned identity claims it.
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const key of [...byIdentity.keys()].sort()) {
      if (assigned.has(key)) continue;
      const entry = byIdentity.get(key)!;
      const safe = [...entry.claims]
        .filter((id) => !usedIds.has(id))
        .filter((id) =>
          (claimants.get(id) ?? []).every(
            (other) => other === key || assigned.has(other),
          ),
        )
        .sort();
      if (safe.length > 0) {
        assign(key, safe[0]);
        progressed = true;
      }
    }
  }
  // Pure collisions with no spare claim: smallest free id in the
  // label, identities in identity order.
  const labelOf = (key: string): string => {
    const entry = byIdentity.get(key)!;
    return (entry.local ?? entry.disk)!.label;
  };
  for (const key of [...byIdentity.keys()].sort()) {
    if (assigned.has(key)) continue;
    const label = labelOf(key);
    let n = 1;
    while (usedIds.has(`${label}${n}`)) n++;
    assign(key, `${label}${n}`);
  }

  // Materialise: local pins keep their order and their position;
  // disk-only pins follow in disk order.
  const mergedPins: Pin[] = [];
  const emitted = new Set<string>();
  const emit = (key: string): void => {
    const entry = byIdentity.get(key)!;
    const id = assigned.get(key)!;
    let pin: Pin;
    if (entry.local && entry.disk) {
      pin = entry.local;
      if (entry.disk.status === 'resolved' && pin.status !== 'resolved') {
        pin.status = 'resolved';
        pin.resolvedBy = entry.disk.resolvedBy;
      }
      if (entry.disk.seen) pin.seen = true;
    } else if (entry.local) {
      pin = entry.local;
    } else {
      pin = { ...entry.disk!, anchor: { ...entry.disk!.anchor } };
      result.added++;
    }
    if (pin.id !== id) result.remapped++;
    pin.id = id;
    mergedPins.push(pin);
    emitted.add(key);
  };
  for (const p of local.pins) emit(pinIdentityKey(p));
  for (const p of disk.pins) {
    const key = pinIdentityKey(p);
    if (!emitted.has(key) && byIdentity.has(key)) emit(key);
  }
  local.pins = mergedPins;

  local.round = Math.max(local.round, disk.round);
  result.changed = sessionFingerprint(local) !== before;
  return result;
}
