# Design Notes

The decisions that shape WhatAbout-Jam, in brief. The full design record
started as a working draft on 2026-11-28; these notes keep the load-bearing
decisions next to the code.

## Exchange model

- The canonical exchange format is JSON: `.whatabout/pins.json` in the workspace.
  The Markdown sheet (`.whatabout/session.md`) is a human-readable export only.
- The bundled Skills are the transport. `whatabout-send` expands the pins
  into the AI's context; `whatabout-return` writes the AI's pins through a
  validating script (`write-pins.mjs`) into per-invocation files under
  `.whatabout/returns/`, which the extension merges and then consumes (deletes).

## Pins

- A pin is a file + line range with a label, a note, a source (`user` /
  `ai`), a round number, and a status (`open` / `resolved` / `lost`).
- Pins persist until the user explicitly clears them. A reply does not
  always come back through the return Skill, so "turn complete" cannot be
  defined mechanically.
- AI pins must carry a meaning message (the note). An unseen AI pin is
  marked in the editor (end-of-line `●`) and in the Pins view badge until
  it is revealed.

## Label ownership

- Labels belong to whoever created them. The AI never adds pins to a
  user-owned label; the return script remaps such entries to a fresh label
  named `Re: <label> — <original name>` (unless a name is given) and
  reports the remap.
- Labels with no pins are pruned automatically.

## Deletion safety (tombstones)

- Deleting a pin, a label, or the whole session records the pin ids in
  `deletedIds` (tombstones) inside `pins.json`, and removes any return
  files on disk.
- A return file older than `pins.json` by more than 2 seconds is consumed
  without merging at startup: anything it lists that the session lacks
  was deleted on purpose. Tombstoned ids are dropped when the extension
  merges a return, and a return pin whose id was independently allocated
  by two writers is kept under a fresh id rather than dropped.

## Language

- View titles are English in every display language; view contents follow
  the VS Code display language. The bundled Skills are written in English
  and instruct the AI to respond, and write pin notes, in the language
  the user is using.

## Skill deployment

- Pins are workspace state and live in the workspace (`.whatabout/`). The
  bundled Skills are tools, not state, so since 1.1.0 they are deployed
  to the personal skill folders — `~/.agents/skills/` (Copilot) and
  `~/.kiro/skills/` (Kiro) — once per machine, shared by every
  workspace, and updated in one place. A manifest in each skills root
  tracks the deployed version and file hashes.
- The 1.0.x per-workspace deployments are migrated automatically:
  unmodified copies are removed once the personal deployment is in
  place; edited copies are left with a warning.
- VS Code gives extensions no uninstall hook, so removal is a manual
  command ("Remove Bundled Skills") that deletes only files verifiably
  deployed by the extension.

## Anchoring

- When a pinned file changes, pins are relocated by anchor text (exact
  match with context, then exact match anywhere, then a unique first
  line). A pin that cannot be relocated becomes `lost` instead of
  pointing at the wrong place.

## Proposals

- An AI pin may carry a machine-readable `proposal` next to its note:
  `{ kind: "delete" }` or `{ kind: "replace", text }`, covering exactly
  the pinned range. The note says why (in words, in the user's
  language); the proposal says what (in a verifiable form). Proposals
  arrive only through the return path; the writer script validates
  them and drops a malformed one without sinking the pin.
- When relocation fails for a proposal pin, the extension checks
  fulfilment before marking the pin lost: a delete counts only when
  no line of the range survives anywhere in the file, a replace only
  when the proposed text is found with the anchor's before/after
  context intact. On fulfilment the pin resolves itself with
  `resolvedBy: "proposal"`, shown in the Pins view as "proposal
  fulfilled".
- Detection only, by decision: the extension never applies a proposal
  or edits user code. It is a whiteboard, not an editor. Conservative
  misses (partial deletions, rewrites that also touch neighbouring
  lines, ranges containing ubiquitous lines) stay open or lost rather
  than resolving on a guess.

## Finishing pins

- The return input may carry finish instructions next to new pins:
  `resolve` and `delete` lists of pin ids. The AI uses them after it
  completes work the user asked it to do ("fix this and mark it
  resolved"). Resolve is the default — the pin stays as a record,
  stamped `resolvedBy: "ai"` and shown as "resolved by AI", and the
  user can reopen it. Delete removes the pin through the same
  tombstone path as a manual delete.
- Only the AI's own pins (source `ai`) can be finished. The writer
  script validates ids against the session and the extension
  re-checks on intake; the user's pins are refused on both sides —
  the board belongs to the user, as with label ownership. When a
  return file applies finishes, the extension notifies the counts,
  so the AI's effect on the board is never silent.

## The .whatabout folder

- `.whatabout/` is the extension's workspace, not the agent's scratch
  area. The return script's input (`return-input.json`) is the only
  file an agent creates there, and it is transient: when the
  extension consumes a return file, the input is deleted with it.
  While no return exists the input stays, so a failed script run can
  be fixed and retried.

## Composer label sync

- Every path that changes the session's labels must push the new
  list to the composer (`composer.setLabels`). The return-intake
  merges (JSON and sheet) and session end originally missed it, so
  labels the AI created only appeared in the composer after a
  restart or an unrelated edit.

## Safety limits

- Intake is capped and validated on the extension side too (the
  script's caps alone are bypassable by a hand-written return
  file): pin/label counts, note/name/title lengths, anchor size,
  and the proposal limits all apply in the JSON parser. Oversized
  text is truncated or dropped, never sunk with its pin.
- Files are read whole only up to 10 MB — the exchange files and
  pinned sources alike, in the extension and in the return script.
- The Markdown sheet is line-based, so titles, label names and
  notes are written with line breaks collapsed; a note can never
  forge a pin line on re-import. The JSON keeps the full text.
- Skill manifests never steer reads or deletions outside their
  deployment: relative paths with traversal segments are ignored,
  and the manifest shape itself is validated before use.
