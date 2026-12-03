---
title: Code titles and highlighted lines
description: A fence's meta names the block with `title="…"` and marks lines with `{…}`, so a sample says which file it belongs in and which line matters.
result:
  [".cudoc-code-title", "[class*=codeBlockTitle]", "figure.has-title .title"]
shows: ["retry.js"]
---

```js title="retry.js" {2}
const attempt = 3
const delay = Math.min(1000 * 2 ** attempt, 30_000)
```
