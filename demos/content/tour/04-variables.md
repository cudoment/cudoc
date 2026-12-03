---
title: Variables
description: "A marker such as `(=sdk.version)` is replaced everywhere it is written, code included, by the one value the site's options define for it."
result: ["p", "pre"]
shows: ["SDK 2.8.3", "npm install sdk@2.8.3"]
---

These samples use SDK (=sdk.version), served from `(=api.host)`.

```sh
npm install sdk@(=sdk.version)
```
