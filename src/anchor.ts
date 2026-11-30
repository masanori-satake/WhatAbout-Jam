// Anchor relocation: find where a pinned range lives now, inside one file's
// lines. Pure module (no vscode).
//
// Strategy (most certain first):
//  1. Exact: anchor text + before/after context matches around the old spot.
//  2. Exact text anywhere in the file (context preferred when ambiguous).
//  3. Partial: the first line of the anchor text matches uniquely.
// Returns null when nothing trustworthy is found (the pin becomes "lost")
// rather than pointing at a wrong line.

import type { Pin } from './pins';

export interface Relocated {
  startLine: number; // 1-based
  endLine: number; // 1-based
}

/** Element-wise window comparison. Lines come from splitting on
 * '\n', so no line contains '\n' and window equality is exactly the
 * equality of the joined texts — without building a joined string
 * for every window position (this runs on the typing path). */
function linesEqualAt(
  lines: string[],
  startIdx: number,
  expected: string[],
): boolean {
  for (let k = 0; k < expected.length; k++) {
    if (lines[startIdx + k] !== expected[k]) return false;
  }
  return true;
}

export function relocate(pin: Pin, fileText: string): Relocated | null {
  const lines = fileText.split('\n');
  const anchorLines = pin.anchor.text.split('\n');
  const count = anchorLines.length;
  if (count === 0 || pin.anchor.text === '') return null;

  const candidates: number[] = [];
  for (let i = 0; i + count <= lines.length; i++) {
    if (lines[i] === anchorLines[0] && linesEqualAt(lines, i, anchorLines)) {
      candidates.push(i);
    }
  }

  if (candidates.length > 0) {
    // Prefer the candidate whose surrounding context also matches.
    const withContext = candidates.filter((i) => {
      const beforeOk =
        pin.anchor.before === '' || (i > 0 && lines[i - 1] === pin.anchor.before);
      const afterIdx = i + count;
      const afterOk =
        pin.anchor.after === '' ||
        (afterIdx < lines.length && lines[afterIdx] === pin.anchor.after);
      return beforeOk && afterOk;
    });
    const pool = withContext.length > 0 ? withContext : candidates;
    // Among equals, prefer the one closest to the recorded position.
    const oldIdx = pin.startLine - 1;
    pool.sort((a, b) => Math.abs(a - oldIdx) - Math.abs(b - oldIdx));
    const start = pool[0];
    return { startLine: start + 1, endLine: start + count };
  }

  // Partial fallback: a unique match of the anchor's first line.
  const first = anchorLines[0];
  if (first.trim() !== '') {
    const hits: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] === first) hits.push(i);
    }
    if (hits.length === 1) {
      return { startLine: hits[0] + 1, endLine: hits[0] + count };
    }
  }
  return null;
}

/**
 * Proposal fulfilment: has the pin's proposal been carried out in this
 * file text? Called only when relocate() found nothing — the pinned
 * text is gone, and the question is whether it went away *as proposed*
 * (pin resolves itself) or some other way (pin is lost).
 *
 * The bar is mechanical certainty, never a guess:
 * - delete: fulfilled only when no line of the anchor survives as a
 *   whole line anywhere in the file. A partial deletion leaves lines
 *   behind and does not count; a range containing a ubiquitous line
 *   (e.g. "}") may never count — a conservative miss, by design.
 * - replace: fulfilled only when the proposal text is found with the
 *   anchor's before/after context intact around it. The proposal text
 *   alone, without its context, could be an unrelated identical block.
 */
export function checkFulfilment(pin: Pin, fileText: string): boolean {
  const proposal = pin.proposal;
  if (!proposal || pin.anchor.text === '') return false;
  const lines = fileText.split('\n');
  if (proposal.kind === 'delete') {
    const lineSet = new Set(lines);
    const anchorLines = pin.anchor.text.split('\n');
    return anchorLines.every((l) => !lineSet.has(l));
  }
  const propLines = proposal.text.split('\n');
  const count = propLines.length;
  if (proposal.text === '' || count === 0) return false;
  for (let i = 0; i + count <= lines.length; i++) {
    if (lines[i] !== propLines[0] || !linesEqualAt(lines, i, propLines)) {
      continue;
    }
    const beforeOk =
      pin.anchor.before === '' || (i > 0 && lines[i - 1] === pin.anchor.before);
    const afterIdx = i + count;
    const afterOk =
      pin.anchor.after === '' ||
      (afterIdx < lines.length && lines[afterIdx] === pin.anchor.after);
    if (beforeOk && afterOk) return true;
  }
  return false;
}
