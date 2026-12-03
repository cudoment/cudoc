---
title: Reword the copy
description: "`replace` changes words in the embedded copy only, so one source reads right in a new place."
result: ["[id^='embed-']"]
shows: ["Every plan, Community included, shares one rule"]
---

```cudoc-embed
sources: [reference/limits.md#windows]
select:
  includeChildren: false
replace:
  - find: "Every plan shares one rule"
    replace: "Every plan, Community included, shares one rule"
```
