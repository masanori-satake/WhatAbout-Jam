---
name: whatabout-send
description: Expand WhatAbout-Jam pins into context and take the user's request. Use when the user refers to WhatAbout pins (like A1 or B2) or asks you to work with pinned locations.
---

# WhatAbout Send — expand pins into context

The user pins code locations in the WhatAbout-Jam VS Code extension. The pins live in the workspace file `.whatabout/pins.json`:

```json
{
  "title": "...",
  "round": 2,
  "labels": [{ "id": "A", "name": "topic name" }],
  "pins": [
    { "id": "A1", "label": "A", "file": "src/a.ts", "startLine": 10, "endLine": 12,
      "note": "...", "status": "open", "source": "user", "round": 1,
      "anchor": { "text": "...", "before": "...", "after": "..." } }
  ]
}
```

## Procedure

1. Read `.whatabout/pins.json` at the workspace root.
2. Identify the pins the user refers to. If none are named, use all pins with `status: "open"`.
3. Distinguish by `source`:
   - `"source": "user"` — locations the user is pointing at for you.
   - `"source": "ai"` — locations **you** (the AI) pointed at in an earlier round. Do not treat them as new requests; they are your own earlier pointers, kept so the conversation can refer back to them.
   `round` tells you in which exchange a pin was created.
4. For each relevant pin, open the actual file and read the pinned range. Line numbers are a hint; if the content has moved, locate it by the pin's `anchor.text`.
5. Work on the user's request with that context in hand. Do not ask the user to describe the locations in words.
6. When your reply refers to locations, finish by calling the `whatabout-return` skill so those locations come back as pins.

## Language

Always respond in the language the user is using, regardless of the language of these instructions or of any file contents. Write pin notes in the user's language too.

## Notes

- Labels are generic (A, B, C…). Their meaning lives in the label `name` and the pin `note` — read them.
- A label belongs to whoever pinned under it first. The user's labels are the user's groupings; your answer pins live under your own labels (named `Re: <label> — …` when they answer one of the user's labels).
- If a pin's location cannot be found, say so; never point at a guessed location instead.
