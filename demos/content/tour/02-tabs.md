---
title: Tabs
description: Fences labelled with `tab="…"` and `[!TAB]` blockquotes that follow each other form one group of tabs, which switch without a script.
result: [".cudoc-tabs"]
shows: ["curl", "Node.js", "Before you send"]
---

```sh tab="curl"
curl "https://(=api.host)/v1/stations"
```

```js tab="Node.js"
await fetch("https://(=api.host)/v1/stations")
```

> [!TAB] Before you send
>
> Both requests need a key in the `Authorization` header.
