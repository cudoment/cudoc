// The examples the Playground's selector loads, each a pair of documents:
// index.md embeds from reference.md.
import type { PlaygroundFiles } from "./transform.js"

export type Example = { name: string; files: PlaygroundFiles }

const REFERENCE = `# API reference

Every endpoint, its limits and its errors.

## Limits

You may make 100 calls a minute with one key.

### Rate limits

Calls are counted per key, over a sliding minute.

## Errors

A failed call answers with a code and a message.
`

export const EXAMPLES: Example[] = [
  {
    name: "Section embed",
    files: {
      "index.md": `# Getting started

Read the limits before your first call.

\`\`\`cudoc-embed
sources: [reference.md#limits]
\`\`\`
`,
      "reference.md": REFERENCE,
    },
  },
  {
    name: "Table embed",
    files: {
      "index.md": `# Getting started

The reference covers these topics.

\`\`\`cudoc-embed
sources: [reference.md]
select:
  depth: 2
render:
  type: table
  columns: [title, link, summary]
\`\`\`
`,
      "reference.md": REFERENCE,
    },
  },
  {
    name: "Merged cells",
    files: {
      "index.md": `# Getting started

Each error and what to do about it.

\`\`\`cudoc-embed
sources: [reference.md#error-codes]
\`\`\`
`,
      "reference.md": `# API reference

## Error codes

\`^^\` joins a cell to the one above, \`>>\` to the one on its left.

| Code | Status | Message         |
| ---- | :----: | --------------- |
| E400 | 400    | Missing field   |
| ^^   | ^^     | Malformed value |
| E429 | 429    | Too many calls  |
| Note | >>     | >>              |
`,
    },
  },
  {
    name: "Callout",
    files: {
      "index.md": `# Getting started

> [!TIP] Before you start
> Create a key in the console.

\`\`\`cudoc-embed
sources: [reference.md#keys]
\`\`\`
`,
      "reference.md": `# API reference

## Keys

> [!WARNING] Keep keys secret
> A key in a public repository can be used by anyone.

Rotate a key from the console at any time.
`,
    },
  },
]
