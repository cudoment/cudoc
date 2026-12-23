# cudoc-starlight

cudoc for Starlight lets you reuse a section of one page in another; check links, anchors and embeds; and write merged cells, tabs and variables in Markdown.

The reused section stays in step with its source, and `cudoc check` checks every link between the documents, every anchor and every embed. Merged table cells, lists inside cells, tabs and variables are plain Markdown. Starlight keeps its asides, its code frames and its table of contents. The same documents export to HTML, PDF and Word with `cudoc-export`.

An embed is not an MDX partial: it takes one section of a real page by its heading and puts that section's own text into the page at build time. → [Why not a shared component?](https://github.com/cudoment/cudoc/tree/main/docs/embedding.md#embed-or-shared-component)

ESM, Node.js 22+

```sh
npm install @cudoment/cudoc cudoc-starlight @astrojs/markdown-remark
```

```js
// astro.config.mjs
import { defineConfig } from "astro/config"
import starlight from "@astrojs/starlight"
import { unified } from "@astrojs/markdown-remark"
import cudocStarlight from "cudoc-starlight"

export default defineConfig({
  markdown: { processor: unified() },
  integrations: [
    starlight({ title: "My Docs", customCss: ["@cudoment/cudoc/styles.css"] }),
    cudocStarlight({ syntax: { headingAnchor: "both", callout: "cudoc" } }),
  ],
})
```

Astro 7 runs remark plugins only in its `unified()` processor, so the site chooses it over the default `satteri()`; the integration says so when it does not.

For embedding, collect with `createStarlightCompiler`, which renders each page with Astro's own `unified()` renderers, and run the collector before `astro build`. The integration re-renders every page after a recollection, and restarts the development server.

Each of `headingAnchor`, `badge`, `tableCellList`, `tableCellSpan`, `tableNote`, `callout`, `link`, `codeMeta` and `tabs` takes `host`, `cudoc`, `both` or `off` independently. Under `host` or `both`, a `:::note[Title]` aside is read as a callout. Authors do not register any cudoc components.

Tested with Starlight 0.43.2 on Astro 7.5.0. → [Supported versions](https://github.com/cudoment/cudoc/tree/main/docs/README.md#supported-versions)

- [Demo](https://cudoment.github.io/cudoc/demos/starlight/): the official Starlight starter with a Markdown handbook and a feature tour, as Starlight 0.43.2 renders them
- [Usage guide](https://github.com/cudoment/cudoc/tree/main/docs/starlight.md) | [한국어 가이드](https://github.com/cudoment/cudoc/tree/main/docs/starlight.ko.md)
- [Markdown syntax](https://github.com/cudoment/cudoc/tree/main/docs/syntax.md)
- [Embedding](https://github.com/cudoment/cudoc/tree/main/docs/embedding.md)
- [API reference](https://github.com/cudoment/cudoc/tree/main/docs/api-reference/adapters.md#starlight)
- [Runnable example](https://github.com/cudoment/cudoc/tree/main/examples/starlight/astro.config.mjs)
