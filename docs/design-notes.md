# Design Notes

The decisions that shape WhatAbout-Jam, in brief. The full design record
started as a working draft on 2026-11-28; these notes keep the load-bearing
decisions next to the code.

## Exchange model

- The canonical exchange format is JSON: `.jam/pins.json` in the workspace.
  The Markdown sheet (`.jam/session.md`) is a human-readable export only.
- The bundled Skills are the transport. `whatabout-send` expands the pins
  into the AI's context; `whatabout-return` writes the AI's pins through a
  validating script (`write-pins.mjs`) into `.jam/return.json`, which the
  extension merges and then consumes (deletes).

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
  was deleted on purpose. The return script also drops tombstoned ids
  when writing `return.json`.

## Language

- View titles are English in every display language; view contents follow
  the VS Code display language. The bundled Skills are written in English
  and instruct the AI to respond, and write pin notes, in the language
  the user is using.

## Skill deployment

- Pins are workspace state and live in the workspace (`.jam/`). The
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
