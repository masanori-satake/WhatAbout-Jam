---
name: whatabout-return
description: At the end of work done with WhatAbout-Jam, write the locations your reply refers to back as pins. Use whenever your reply points at specific files and lines.
---

# WhatAbout Return — send locations back as pins

If your reply refers to specific locations (files and lines), write them back as pins. The script drops one return file per run into `.whatabout/returns/`, where the WhatAbout-Jam extension picks them up and shows the pins in the editor, so the user can click through them instead of hunting for the places in your text.

Do not hand-write the return JSON. Use the bundled script, which validates every entry against the real files and fills in anchors:

1. Collect the locations your reply refers to. For each, note the file, the line range, and a short message saying **what the location means** (for example "redundant — safe to remove", "the sample to imitate", "needs your decision"). The note is how the user understands why you pointed there, so make it count.
2. Write them to a temporary JSON file under `.whatabout/` with a name unique to this run, e.g. `.whatabout/return-input-<your name>-<a few random digits>.json` — another agent may be returning at the same time, and a shared name would collide. This input file is the **only** file you ever create under `.whatabout/` — the folder is the extension's workspace, not a scratch area: never put notes, drafts, or any other working files there. The input itself is transient: the script deletes it after a clean run (if it reports errors, the input stays so you can fix the entries and re-run), so nothing of yours should need to survive in `.whatabout/`.

   ```json
   [
     { "label": "C", "name": "redundant code", "file": "src/a.ts", "startLine": 20, "endLine": 24, "note": "Duplicates the helper in B1 — safe to remove", "proposal": { "kind": "delete" } },
     { "file": "src/b.ts", "startLine": 8, "note": "Where the fix landed" }
   ]
   ```

   - **Label ownership**: a label belongs to whoever pinned under it first. Never reuse a label that holds the user's pins — your pins would pollute the user's grouping. For locations that answer or relate to a user label, take a **new** label and name it `Re: <label> — <topic>` (for example `Re: C — root check improvements`). You may reuse a label that holds only your own earlier pins. If you pass a user label anyway, the script remaps it to a fresh label and reports the remap.
   - Lines are 1-based and must be lines you actually verified in the file.
   - **Proposals (optional)**: when a pin *suggests a change* to exactly the range it pins, add a machine-readable `proposal` next to the note (the note still says why, in words):
     - `{ "kind": "delete" }` — you advise removing the pinned range itself.
     - `{ "kind": "replace", "text": "..." }` — you advise replacing the whole pinned range; `text` is the complete replacement for that range (at most 100 lines).
     Attach a proposal only when the change is exactly the pinned range — never for pins that merely point, ask, or show an example. If the user carries the proposal out, the extension notices and resolves the pin on its own, so a fulfilled proposal needs no follow-up from you. A malformed proposal is dropped by the script (the pin is still written) and reported in its errors.
   - **Finishing your pins (optional)**: when the user asks you to *do* the work a pin points at ("fix this and mark it resolved"), finish the pin after you complete the work. Make the input an object with `resolve` and/or `delete` lists of pin ids (the pin entries move under `pins`, which may be empty):

     ```json
     { "pins": [], "resolve": ["C1"], "delete": ["C2"] }
     ```

     Prefer `resolve` — the pin stays as a record, marked as resolved by the AI, and the user can reopen it if your judgement was wrong. Use `delete` only when the user asked for the pin to be removed, or agreed that no record is needed. You can only finish **your own pins** (pins you placed); the user's pins are theirs — the script rejects them with an error, as it does unknown or already-resolved ids. Only finish a pin when the work is actually done, never in advance.
3. Run the script bundled with this skill — it sits next to this SKILL.md in the personal skill folder — from the workspace root (the script reads and writes `.whatabout/` relative to the current directory):

   ```bash
   node ~/.agents/skills/whatabout-return/write-pins.mjs .whatabout/return-input-<your-unique-name>.json
   ```

   If you loaded this skill from `~/.kiro/skills` instead, use that path: `node ~/.kiro/skills/whatabout-return/write-pins.mjs .whatabout/return-input-<your-unique-name>.json`.

   It prints `{ "written": n, "finished": { "resolved": n, "deleted": n }, "errors": [...] }`. If there are errors, fix those entries and run it again.
4. In your reply text, briefly say that the locations are pinned.

## Language

Always respond in the language the user is using, regardless of the language of these instructions. Write pin notes in the user's language too — the note is what the user reads in the editor.

## Notes

- If your reply refers to no specific location, do not call this skill.
- Never invent line numbers. If you did not open the file, do not pin it.
