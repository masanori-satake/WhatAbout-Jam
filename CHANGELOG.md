# Changelog

## [0.1.0] - 2026-11-28

- First prototype: labelled pins on code ranges, a Pins tree view, gutter badges and highlights.
- Jam sheet (Markdown) export/import via clipboard, and automatic import of AI pins from `.jam/return.md`.
- Bundled Skills (`whatabout-send` / `whatabout-return`) deployed into `.agents/skills/`, with automatic refresh on extension update (unmodified Skills only) and a manual update button.
- Anchor-based pin relocation with an honest "lost" state when a pin's text cannot be found.

## [0.2.0] - 2026-11-28

- The canonical exchange format is now JSON (`.jam/pins.json`); the Markdown sheet remains as a human-readable export.
- Pins carry a `round` (which exchange they were created in) alongside their `source` (user / AI); both are shown in the tree and on hover, so AI pins read as "mine from an earlier round", not as new requests.
- AI pins are expected to carry a meaning note (what the location is: redundant, a sample, a decision needed); the note is what the hover shows.
- The return path now runs through a validating script bundled with the `whatabout-return` skill (`write-pins.mjs`): entries are checked against the real files, anchors are filled by the script, and bad entries are rejected individually instead of sinking the whole file. `.jam/return.json` is watched alongside the legacy `.jam/return.md`.
- Bundled Skills rewritten in English, with an explicit rule to always respond — and write pin notes — in the language the user is using.

## [0.2.1] - 2026-11-28

- On activation, existing `.jam/return.json` / `.jam/return.md` files are merged once, so AI pins written while the editor was closed (or just before the file watchers were ready) are no longer missed.

## [0.3.0] - 2026-11-28

- Label ownership: a label belongs to whoever pinned under it first. AI pins can no longer be added to a label that holds user pins — in a real trial, AI findings returned under the user's label C and polluted the user's grouping. The return script now remaps such entries to a fresh label named `Re: <label> — <topic>` and reports the remap; the Skills' instructions state the rule as well. Reusing a label that holds only the AI's own pins is still allowed.

## [0.4.0] - 2026-11-28

- AI pins are now impossible to miss. In a real trial, AI pins pointing at different locations (label E) were invisible next to the user's existing pins: gutter icons show only one badge per line, and nothing led the eye to the new pins.
- End-of-line chips: every label pinned on a line is rendered as text at the end of that line (e.g. `[C] [E]`), with a `●` while an AI pin on the line is still unseen. Labels stack instead of hiding each other.
- AI pins carry an unseen state: the Pins view shows a badge with the number of unseen AI pins, and the arrival notification gains a "ピンを見る" button that jumps straight to the first unseen pin. Revealing a pin marks it seen.

## [0.5.0] - 2026-11-29

- Pin creation now happens in one place: a "WhatAbout: ピンを打つ" composer form in the side panel. It live-shows the current editor selection, offers labels as chips plus a new-label name field in the same form, a note field, and one Add button. The right-click commands (Start New Label / Add Pin to Current Label) no longer open command-palette input boxes at the top of the window; they focus the composer instead, so the eyes stay in one place while pinning.

## [0.6.0] - 2026-11-29

- Pins can now be deleted individually: hover a pin in the Pins view and click the trash icon (or right-click → Delete Pin). Until now the only options were resolving a pin (kept, greyed) or clearing the whole session — a wrongly placed pin had no way out.

## [0.6.1] - 2026-11-29

- Fix: pin actions were effectively invisible. Resolve Pin had no icon (so its hover button never rendered) and was contributed only to the `inline` group (so it never appeared in the right-click menu either). Resolve Pin now has a check icon and a context-menu entry alongside Delete Pin; both actions appear on hover and on right-click.

## [0.7.0] - 2026-11-29

- Labels no longer outlive their pins. Deleting a label's last pin now removes the label itself (it no longer lingers in the composer chips or blocks its letter), and orphan labels from earlier sessions are pruned on restore.
- Labels can also be deleted deliberately: right-click a label in the Pins view (or hover for the trash icon) → Delete Label, which removes the label together with its pins after a confirmation.

## [0.7.1] - 2026-11-29

- Fix: editor decorations could survive a pin deletion. When a label was pruned (its last pin deleted) or the session was cleared, the refresh loop only touched current labels, so the removed label's gutter badges and highlights were never cleared and stayed visible until the tab was switched. The refresh now clears every decoration type ever created.

## [0.8.0] - 2026-11-29

- Localisation pass. View titles are now in English in every language ("WhatAbout Pins" / "WhatAbout: Pin Composer") — the composer's Japanese title sat badly next to "WhatAbout Pins". Everything inside the views (composer form, tree suffixes, notifications, confirmations) follows the VS Code display language: Japanese when the display language is Japanese, English otherwise. Manifest strings go through package.nls.json / package.nls.ja.json; runtime strings through a small dictionary keyed on the display language.

## [0.8.1] - 2026-11-29

- Rename the pins view title from "WhatAbout Pins" to "WhatAbout: Pins" so it matches "WhatAbout: Pin Composer".

## [0.8.2] - 2026-11-29

- Fix: deleted AI pins came back after an update or restart. Return files (.jam/return.json / return.md) were merged but never consumed, and merging dedupes by pin id — so once a pin was deleted, its id vanished from pins.json and the stale return file imported it again at the next start as if new (resolved pins and pruned labels returned the same way). Return files are now deleted after they are merged; the return script recreates the file on its next run.

## [0.8.3] - 2026-11-29

- Fix (again, properly): deleted pins could still come back on the first start after updating, because the stale return file left by an older version was merged once before being consumed. Three defences now: (1) deleting a pin, a label or the whole session records the pin ids as tombstones in pins.json, and tombstoned ids are never merged again, whatever file carries them; (2) at startup, a return file older than the last saved pins.json is consumed without merging — it has already been incorporated, so anything it lists that the session lacks was deleted on purpose; (3) the return script drops tombstoned pins when it rewrites return.json, and deleting also removes any return file still on disk.

## [1.0.0] - 2026-11-29

First store release candidate.

- Everything from the 0.1–0.8 prototype rounds, hardened for release:
  labelled pins with a side-panel composer, two-way pointing via the bundled whatabout-send / whatabout-return Skills, rounds and source on every pin, end-of-line chips with unseen markers, anchor-based relocation, label ownership, persistent pins with tombstoned deletions, and a localised UI (Japanese / English).
- Security pass: pins can only point at workspace-relative paths (absolute paths and '..' segments are rejected in the JSON format, the Markdown sheet and the return script); pin notes are escaped before rendering in Markdown hovers; the return script refuses paths that escape the workspace.
- Store readiness: extension icon drawn to the series design grammar (common-design GUIDE: rounded square, white line work, one accent — Jam's own plum ground with a lavender accent point; motif: two pins converging on one shared point), MIT LICENSE file, categories and keywords, and a README in the series format (badges, centred language switch, anchored sections, English / Japanese). Screenshots and development fixtures are no longer bundled into the VSIX.
- View title tidy-up: the Start New Label button duplicated the pin composer's new-label chip and was removed from the view title; Copy Jam Sheet is now an icon button with a tooltip.

## [1.0.1] - 2026-11-29

- Fixed the release packaging: `package.json` now declares `vscode:prepublish`, so the release workflow builds the extension bundle before packaging. The 1.0.0 release run failed at the packaging step (missing `dist/extension.js`) before anything was published, so this version was never published either; there are no functional changes.

## [1.0.2] - 2026-11-29

- Aligned `.vscodeignore` with the series template: CI workflows, helper scripts, design docs and lint/hook configs are no longer bundled into the VSIX. The package now contains only the runtime, the bundled Skills, and the store documents. First published release.

## [1.1.0] - 2026-11-29

- The bundled Skills are now deployed to your personal skill folders (`~/.agents/skills/` for Copilot, `~/.kiro/skills/` for Kiro) instead of into each workspace: install once per machine, use them in every workspace, update them in one place. Per-workspace deployments made by 1.0.x are migrated automatically — unmodified copies are removed once the personal deployment is in place; edited copies are left with a warning.
- New command **Remove Bundled Skills**: deletes the deployed Skills from the personal folders (only files the extension itself deployed; edited files ask first). Run it before uninstalling — VS Code extensions cannot delete files on uninstall.
- The return Skill now points at the writer script in the personal skill folder.

## [1.1.1] - 2026-11-29

- First-run offer: when the bundled Skills are not deployed anywhere yet, the extension now offers once at startup to deploy them to the personal folders (declining is remembered; the Install command stays available). In 1.1.0 a fresh install in a workspace without a legacy deployment got no deployment and no hint, so agents could not find the Skills.
- The Install / Update Skills commands are state-aware: no confirmation when nothing is deployed yet or when everything is already current (the message says so instead), and the overwrite warning appears only when edited files would actually be overwritten.

## [1.2.0] - 2026-11-29

- The Pin Composer now accepts multiple labels for one selection: label chips toggle, and pressing Add Pin creates one pin per selected label, so the same location can carry several concerns at once (for example A: wording worries and B: logic worries). A new label can be combined with existing ones. The pin format and the bundled Skills are unchanged — the editor, the Pins view and the return path already supported several pins on one location.

## [1.3.0] - 2026-11-29

- Labels can now be created on their own in the Pin Composer: type a name and press Create (or Enter) and the label exists immediately, selected and ready — create several fresh labels first, then pin them all in one Add Pin. Until now a label only came into existence at the moment a pin was added, so attaching two new labels to one location meant two rounds of pinning (with a risk of duplicating the first label's pin).
- Pin-less labels are listed in the WhatAbout: Pins view with a 0 count, so a label created by mistake can be deleted there with the existing Delete Label action.
- Labels created during a session are protected from the automatic pruning of empty labels until they gain a pin; labels still pin-less at the next startup are tidied away then.

## [1.3.1] - 2026-11-29

- The .jam working folder now keeps itself out of git: a .gitignore that ignores everything inside .jam is placed there automatically (by the extension when it saves, and by the return Skill's script when it creates the folder), so pin sessions never show up in a project's git status or get committed by accident. An existing .gitignore is never overwritten, and deleting it is all it takes to track pins in git instead.

## [1.4.0] - 2026-11-29

- Pins can now be judged where they stand: a pin's hover in the editor carries "Mark resolved" and "Delete" actions, so reading an AI pin and deciding "fair point" or "you are worrying too much" completes on the editor itself — no trip to the Pins view, no context switch away from the code. The commands also accept a pin id directly, which is what the hover links use.

## [1.5.0] - 2026-11-29

- Resolving a pin is no longer one-way: a resolved pin can be reopened from the Pins view (Reopen Pin, inline and in the right-click menu), which puts it back on the editor as an open pin. Resolved pins now carry their own tree context, so they offer Reopen and Delete instead of Resolve.

## [1.6.0] - 2026-11-30

- AI pins can now carry a machine-readable **proposal** alongside the note: delete the pinned range, or replace it with given code. The return Skill attaches a proposal only when the suggested change is exactly the pinned range, and the pin's hover shows the proposal (including the replacement code) so it can be judged where it stands.
- When you carry a proposal out — by hand, in your own editor — the extension detects it and resolves the pin on its own, recorded as "proposal fulfilled" in the Pins view. Detection is conservative by design: a delete counts only when no line of the pinned range survives, a replace only when the proposed code is found with its surrounding context intact; anything less certain leaves the pin open or lost, as before. The extension never edits your code — it only notices that the change happened. Until now, a pin whose suggestion you acted on ended as "lost", which misrepresented a finished pin as a missing one.

## [1.7.0] - 2026-11-30

- The AI can now finish its own pins. When you ask the AI to do the work a pin points at — "fix this, and mark it resolved when you are done" — the return path accepts finish instructions (`resolve` / `delete` lists of pin ids) alongside new pins. A resolved-by-AI pin is recorded as such in the Pins view ("resolved by AI") and can be reopened like any other resolved pin; a deleted one goes through the same tombstone path as a manual delete, and the extension notifies you how many pins were finished. Only the AI's own pins can be finished: the writer script validates every id against the session, the extension re-checks on intake, and a return file that tries to close the user's pins is refused — the board belongs to the user, the same rule as label ownership. Until now the return path could only add pins, so work the AI completed itself left its pins open (or lost) for the user to close by hand.

## [1.7.1] - 2026-11-30

- The return script's input file no longer lingers. The return Skill has the AI write its entries to `.jam/return-input.json`, but nothing removed that working file afterwards, so it accumulated in `.jam/` and made the folder look like the agent's scratch area. The extension now deletes the input together with the return file it consumes (a stale return's input goes too; pin deletion and session end sweep it as well), while an input whose script run failed stays in place so the AI can fix and rerun it. The return Skill now also states plainly that the input is the only file an agent creates under `.jam/`, and a transient one.

## [1.7.2] - 2026-11-30

- Fixed: labels the AI creates in a return did not appear in the Pin Composer. The return merges registered the labels in the session and refreshed the Pins tree, but never pushed the new label list to the composer — every other editing path did — so an AI-created label only showed up in the composer after a restart or an unrelated edit. Both return paths (JSON and sheet) now refresh the composer, and ending a session clears its label list too.

## [1.7.3] - 2026-11-30

- Security and performance audit pass. Security: a proposal's code block in the pin hover could be broken out of with backticks in the proposal text, injecting raw Markdown — the block now uses a fence longer than any backtick run in the text. Sheet export collapses line breaks in titles, label names and notes, so a note cannot forge pin lines on re-import. The JSON parser now enforces intake limits itself (pin/label counts, note and name lengths, anchor size, the proposal caps the return script already had), validates label ids and integer line numbers, and rejects drive-relative paths. Skill manifests can no longer steer reads or deletions outside their deployment (traversal paths ignored, manifest shape validated), whole-file reads are capped at 10 MB in the extension and the return script, the legacy state restore validates what it imports, the composer only accepts labels that exist, and its CSP nonce is cryptographic. Performance: selection snapshots cache the split document per version instead of splitting on every cursor move, relocation reads the document text once per edit and skips files no pin points at, anchor matching compares lines instead of joining strings per window, and decoration refresh scans a file's pins once.
