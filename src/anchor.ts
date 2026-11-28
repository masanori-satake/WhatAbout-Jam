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

function rangeText(lines: string[], startIdx: number, count: number): string {
  return lines.slice(startIdx, startIdx + count).join('\n');
}

export function relocate(pin: Pin, fileText: string): Relocated | null {
  const lines = fileText.split('\n');
  const anchorLines = pin.anchor.text.split('\n');
  const count = anchorLines.length;
  if (count === 0 || pin.anchor.text === '') return null;

  const candidates: number[] = [];
  for (let i = 0; i + count <= lines.length; i++) {
    if (rangeText(lines, i, count) === pin.anchor.text) candidates.push(i);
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
