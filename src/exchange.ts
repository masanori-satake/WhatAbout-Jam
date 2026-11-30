// Canonical JSON exchange format (.jam/pins.json for the session, and the
// AI's return file). Pure module (no vscode).
//
// The JSON document is the source of truth; the Markdown sheet is a
// human-readable export. Parsing is per-pin tolerant: entries that fail
// validation are reported as "unread" instead of sinking the whole file.

import {
  ensureLabel,
  isSafeRelativePath,
  type Label,
  type Pin,
  type Session,
} from './pins';

export interface PinsDocument {
  title: string;
  round: number;
  labels: Label[];
  pins: Pin[];
  deletedIds: string[];
}

export function toPinsJson(session: Session): string {
  const doc: PinsDocument = {
    title: session.title,
    round: session.round,
    labels: session.labels,
    pins: session.pins,
    deletedIds: session.deletedIds,
  };
  return JSON.stringify(doc, null, 2);
}

export interface ParseJsonResult {
  title: string;
  round: number;
  labels: Label[];
  pins: Pin[];
  deletedIds: string[];
  /** Return files only: ids of AI pins the AI asks to resolve. */
  resolveIds: string[];
  /** Return files only: ids of AI pins the AI asks to delete. */
  deleteIds: string[];
  /** Human-readable descriptions of entries that failed validation. */
  unread: string[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Lenient proposal parse: a malformed proposal is dropped, never
 * allowed to sink the pin that carries it. */
function validProposal(raw: unknown): Pin['proposal'] {
  if (!isRecord(raw)) return undefined;
  if (raw.kind === 'delete') return { kind: 'delete' };
  if (raw.kind === 'replace' && typeof raw.text === 'string' && raw.text !== '') {
    return { kind: 'replace', text: raw.text };
  }
  return undefined;
}

function validPin(raw: unknown): Pin | null {
  if (!isRecord(raw)) return null;
  const { id, label, file, startLine, endLine, note, status, source, round, anchor, seen } =
    raw as Record<string, unknown>;
  if (typeof id !== 'string' || !/^[A-Z]+\d+$/.test(id)) return null;
  if (typeof label !== 'string' || !/^[A-Z]+$/.test(label)) return null;
  if (typeof file !== 'string' || !isSafeRelativePath(file)) return null;
  if (typeof startLine !== 'number' || startLine < 1) return null;
  const end = typeof endLine === 'number' && endLine >= startLine ? endLine : startLine;
  const a = isRecord(anchor) ? anchor : {};
  const proposal = validProposal((raw as Record<string, unknown>).proposal);
  return {
    id,
    label,
    file,
    startLine,
    endLine: end,
    note: typeof note === 'string' ? note : '',
    ...(proposal ? { proposal } : {}),
    status: status === 'resolved' || status === 'lost' ? status : 'open',
    ...((raw as Record<string, unknown>).resolvedBy === 'proposal'
      ? { resolvedBy: 'proposal' as const }
      : (raw as Record<string, unknown>).resolvedBy === 'ai'
        ? { resolvedBy: 'ai' as const }
        : {}),
    source: source === 'ai' ? 'ai' : 'user',
    round: typeof round === 'number' && round >= 1 ? round : 1,
    seen: typeof seen === 'boolean' ? seen : source !== 'ai',
    anchor: {
      text: typeof a.text === 'string' ? a.text : '',
      before: typeof a.before === 'string' ? a.before : '',
      after: typeof a.after === 'string' ? a.after : '',
    },
  };
}

export function parsePinsJson(text: string): ParseJsonResult {
  const result: ParseJsonResult = {
    title: 'Jam session',
    round: 1,
    labels: [],
    pins: [],
    deletedIds: [],
    resolveIds: [],
    deleteIds: [],
    unread: [],
  };
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    result.unread.push('could not be parsed as JSON');
    return result;
  }
  if (!isRecord(doc)) {
    result.unread.push('top level is not an object');
    return result;
  }
  if (typeof doc.title === 'string' && doc.title) result.title = doc.title;
  if (typeof doc.round === 'number' && doc.round >= 1) result.round = doc.round;
  if (Array.isArray(doc.labels)) {
    for (const raw of doc.labels) {
      if (isRecord(raw) && typeof raw.id === 'string') {
        result.labels.push({
          id: raw.id,
          name: typeof raw.name === 'string' ? raw.name : '',
        });
      }
    }
  }
  if (Array.isArray(doc.deletedIds)) {
    for (const raw of doc.deletedIds) {
      if (typeof raw === 'string' && /^[A-Z]+\d+$/.test(raw)) {
        result.deletedIds.push(raw);
      }
    }
  }
  if (Array.isArray(doc.pins)) {
    doc.pins.forEach((raw, i) => {
      const pin = validPin(raw);
      if (pin) result.pins.push(pin);
      else result.unread.push(`pins[${i}] could not be parsed`);
    });
  }
  for (const [key, out] of [
    ['resolve', result.resolveIds],
    ['delete', result.deleteIds],
  ] as const) {
    const list = (doc as Record<string, unknown>)[key];
    if (Array.isArray(list)) {
      for (const raw of list) {
        if (
          typeof raw === 'string' &&
          /^[A-Z]+\d+$/.test(raw) &&
          !out.includes(raw)
        ) {
          out.push(raw);
        }
      }
    }
  }
  return result;
}

/** Build a Session from a parsed document (used when restoring state). */
export function sessionFromDocument(doc: ParseJsonResult): Session {
  const session: Session = {
    title: doc.title,
    labels: [],
    pins: doc.pins,
    currentLabel: '',
    round: doc.round,
    deletedIds: doc.deletedIds,
  };
  for (const label of doc.labels) ensureLabel(session, label.id, label.name);
  for (const pin of doc.pins) ensureLabel(session, pin.label);
  session.currentLabel =
    session.labels.length > 0
      ? session.labels[session.labels.length - 1].id
      : '';
  return session;
}
