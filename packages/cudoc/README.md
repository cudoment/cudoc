# @cudoment/cudoc

Write a section once in Markdown, reuse it on every page that needs it, and let the build catch what breaks, inside the site generator you already use.

An embed names a section of another document, and the build puts that section's real text in its place. Correct `reference.md` and every page that embeds `#limits` follows; rename the heading, and `cudoc check` lists each link and embed that pointed at it:

````md
```cudoc-embed
sources: [reference.md#limits]
```
````

Try it in the [Playground](https://cudoment.github.io/cudoc/playground/), or read the [documentation site](https://cudoment.github.io/cudoc/).

## Install

`@cudoment/cudoc` is the core that every site needs, with the `cudoc` CLI. A site generator's adapter comes beside it. → [Pick your site generator](https://github.com/cudoment/cudoc/tree/main/README.md#pick-your-site-generator)

ESM, Node.js 22+

```sh
npm install @cudoment/cudoc
```

Run `npx @cudoment/cudoc init` in a Next.js, Docusaurus, Nextra, VitePress, Eleventy or Starlight site. `init` detects the site generator, writes the missing setup files and prints the rest for you to do; `--dry-run` shows the changes first.

`--agents` adds reference-checking instructions to a Markdown file directly in the site root. Follow the printed manual setup steps when init cannot place the example documents and instructions automatically. → [CLI](https://github.com/cudoment/cudoc/tree/main/docs/api-reference/node.md#cli)

## API

The core also compiles and renders Markdown on its own, with no site and no collection:

```js
import { compileDocument } from "@cudoment/cudoc/markdown"
import { renderDocument } from "@cudoment/cudoc/render"

const { tree } = compileDocument(
  "## Setup (#setup)\n\n> [!NOTE] Requirements\n> Node.js 22+.",
  { format: "md", syntax: {} },
)
const html = renderDocument(tree)
```

Each API has its own entry point, and the Node entry points belong in build or server code:

| Import                               | From                       |
| ------------------------------------ | -------------------------- |
| Reusable AST operations              | the root and `/query`      |
| Compilation                          | `/markdown`                |
| Rendering                            | `/render`                  |
| Collection                           | `/node/library`            |
| One AST snapshot                     | `/embed`                   |
| Complete libraries and fenced embeds | the explicit `node/*` APIs |

The core has no React runtime dependency.

Each of `headingAnchor`, `badge`, `tableCellList`, `tableCellSpan`, `tableNote`, `callout`, `link`, `codeMeta` and `tabs` takes `host`, `cudoc`, `both` or `off` independently. The representative callout is `> [!NOTE] Title`. Authors do not register any cudoc components in the recommended setup. Syntax-only rendering needs no stored JSON; cross-document embedding requires document collection.

- [Usage guide](https://github.com/cudoment/cudoc/tree/main/README.md#pick-your-site-generator) | [한국어 가이드](https://github.com/cudoment/cudoc/tree/main/README.ko.md#사이트-생성기-고르기)
- [Markdown syntax](https://github.com/cudoment/cudoc/tree/main/docs/syntax.md)
- [Embedding](https://github.com/cudoment/cudoc/tree/main/docs/embedding.md)
- [Reference checking](https://github.com/cudoment/cudoc/tree/main/docs/check.md)
- [Standalone HTML alongside a host](https://github.com/cudoment/cudoc/tree/main/docs/export.md#export-alongside-an-existing-site)
- [API reference](https://github.com/cudoment/cudoc/tree/main/docs/api-reference/README.md)
- [Runnable examples](https://github.com/cudoment/cudoc/tree/main/examples/README.md)
