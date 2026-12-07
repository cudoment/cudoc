---
title: Summary table of sections
description: The same block can collect every section of a document into a table, one row each, with columns read from each section.
result: ["table"]
shows: ["/v1/forecast/daily"]
---

```cudoc-embed
sources: [reference/endpoints.md]
select:
  depth: 2
render:
  type: table
  columns:
    - { header: Endpoint, value: title, link: section }
    - { header: Path, value: { row: 1, column: 1 } }
```
