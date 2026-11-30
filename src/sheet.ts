// Jam sheet (Markdown) serialisation and tolerant parsing. Pure module.
//
// Grammar:
//   # Jam: <title>
//   ## <Label>: <phenomenon name>
//   - <Label><n> `<file>:<start>-<end>` <note>
// Lines that look like pin lines but cannot be parsed are returned as
// "unread" entries so the UI can show them honestly instead of dropping them.

import {
  ensureLabel,
  isSafeRelativePath,
  type Pin,
  type Session,
} from './pins';

export interface ParseResult {
  session: Session;
  /** Raw lines that looked like pins but failed to parse. */
  unread: string[];
}

const PIN_RE =
  /^-\s+([A-Z]+\d+)\s+`([^`]+):(\d+)(?:-(\d+))?`\s*(.*)$/;
const PIN_LIKE_RE = /^-\s+[A-Z]+\d+\b/;
const LABEL_RE = /^##\s+([A-Z]+)\s*:\s*(.*)$/;
const TITLE_RE = /^#\s+Jam:\s*(.*)$/;

export const AI_FOOTER = [
  '---',
  'This sheet shares locations. When you refer to locations in your reply, use pins in the same format.',
  'Start a new topic with the next unused label; refer to an existing topic by its label.',
  'Write locations as `path:start-end`, and finish by calling the whatabout-return skill.',
  'Always respond in the language the user is using, and write pin notes in that language too.',
].join('\n');

/** The sheet grammar is line-based: a newline inside a title, label
 * name or note would break out of its line and could forge pin or
 * label lines that parse back as real pins on re-import. Collapse
 * line breaks when writing (the JSON keeps the full text). */
function oneLine(text: string): string {
  return text.replace(/[\r\n]+/g, ' ');
}

export function toSheet(session: Session, pins: Pin[]): string {
  const out: string[] = [];
  out.push(`# Jam: ${oneLine(session.title)}`);
  out.push('');
  for (const label of session.labels) {
    const labelPins = pins.filter((p) => p.label === label.id);
    if (labelPins.length === 0) continue;
    out.push(`## ${label.id}: ${oneLine(label.name)}`);
    for (const p of labelPins) {
      const range =
        p.startLine === p.endLine
          ? `${p.startLine}`
          : `${p.startLine}-${p.endLine}`;
      const note = p.note ? ` ${oneLine(p.note)}` : '';
      out.push(`- ${p.id} \`${p.file}:${range}\`${note}`);
    }
    out.push('');
  }
  out.push(AI_FOOTER);
  out.push('');
  return out.join('\n');
}

export function parseSheet(text: string, source: 'user' | 'ai'): ParseResult {
  const session: Session = {
    title: 'Jam session',
    labels: [],
    pins: [],
    currentLabel: '',
    round: 1,
    deletedIds: [],
  };
  const unread: string[] = [];
  let currentLabel = '';

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    const title = TITLE_RE.exec(line);
    if (title) {
      session.title = title[1].trim() || session.title;
      continue;
    }
    const label = LABEL_RE.exec(line);
    if (label) {
      currentLabel = label[1];
      ensureLabel(session, currentLabel, label[2].trim());
      continue;
    }
    if (line.startsWith('- ')) {
      const m = PIN_RE.exec(line);
      if (m && !isSafeRelativePath(m[2])) {
        unread.push(rawLine);
      } else if (m) {
        const id = m[1];
        const labelId = id.replace(/\d+$/, '');
        ensureLabel(session, labelId, '');
        const start = Number.parseInt(m[3], 10);
        const end = m[4] ? Number.parseInt(m[4], 10) : start;
        session.pins.push({
          id,
          label: labelId,
          file: m[2],
          startLine: start,
          endLine: end,
          note: (m[5] ?? '').trim(),
          status: 'open',
          source,
          round: 1,
          seen: source !== 'ai',
          anchor: { text: '', before: '', after: '' },
        });
        if (!currentLabel) currentLabel = labelId;
      } else if (PIN_LIKE_RE.test(line)) {
        unread.push(rawLine);
      }
    }
  }
  session.currentLabel =
    session.labels.length > 0
      ? session.labels[session.labels.length - 1].id
      : '';
  return { session, unread };
}
