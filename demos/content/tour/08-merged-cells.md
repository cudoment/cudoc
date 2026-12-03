---
title: Merged table cells
description: A cell holding only `^^` joins the cell above it and one holding only `>>` the cell on its left, so one value spans rows or columns.
result: ["td[rowspan]", "td[colspan]"]
shows: ["key_revoked"]
---

| Code          | HTTP | Retry               |
| ------------- | ---- | ------------------- |
| `key_invalid` | 401  | No                  |
| `key_revoked` | ^^   | No                  |
| `maintenance` | 503  | After `Retry-After` |
| Anything else | >>   | >>                  |
