# cudoc-remark

`cudoc-remark` connects cudoc syntax and prepared embeds to remark or MDX: Next.js on `@next/mdx`, or the layer under the Docusaurus and Nextra adapters.

**Most sites do not set this package up themselves.** On Docusaurus and Nextra it sits under the adapter: install it beside `cudoc-docusaurus` or `cudoc-nextra` and take only its embed plugin, library loader and compiler capture from it, as the [Docusaurus](https://github.com/cudoment/cudoc/tree/main/docs/docusaurus.md) and [Nextra](https://github.com/cudoment/cudoc/tree/main/docs/nextra.md) guides show.

Configure it directly in two cases only: a Next.js site on `@next/mdx`, which has no adapter ([Next.js guide](https://github.com/cudoment/cudoc/tree/main/docs/next.md)), and a remark or MDX pipeline you assemble yourself. Otherwise start from [your site generator](https://github.com/cudoment/cudoc#pick-your-site-generator).

It is a pipeline adapter, not a second implementation of cudoc's rules: shared document semantics live in `@cudoment/cudoc`. VitePress and Eleventy share `cudoc-markdown-it`, and HTML export uses its own adapter; none of them needs this plugin.

ESM · Node.js 22+

```sh
npm install @cudoment/cudoc cudoc-remark remark-gfm
```

```js
import remarkGfm from "remark-gfm"
import cudoc from "cudoc-remark"

const remarkPlugins = [remarkGfm, [cudoc, { host: "next", syntax: {} }]]
```

Default settings produce component-free output in both `.md` and `.mdx`; `syntax: {}` makes the defaults explicit. Let the host detect the document format. For Next.js Turbopack, use package-name plugin strings and JSON options as shown in the guide.

After collection and preparation, `cudoc-remark/embed` splices each prepared embed into the page as it compiles, so embedded components render through the host's own component mapping. `cudoc-remark/loader` keeps a recollection visible to the dev server and the build cache. On `@next/mdx`, its `localLinks` option points `.md` links at the collected routes and relative images at imports the bundler serves.

Each of `headingAnchor`, `badge`, `tableCellList`, `tableCellSpan`, `tableNote`, `callout`, `link`, `codeMeta` and `tabs` takes `host`, `cudoc`, `both` or `off` independently. The representative callout is `> [!NOTE] Title`. Authors do not register any cudoc components in the recommended setup. Syntax-only rendering needs no stored JSON; cross-document embedding requires document collection.

Tested with Next.js 16.4.6 and `@next/mdx` 16.4.6, under Turbopack and webpack. → [Supported versions](https://github.com/cudoment/cudoc/tree/main/docs/README.md#supported-versions)

- [Demo](https://cudoment.github.io/cudoc/demos/next/): the `create-next-app` starter with a Markdown handbook and a feature tour, as Next.js 16.4.6 renders them
- [Usage guide](https://github.com/cudoment/cudoc/tree/main/docs/next.md) · [한국어 가이드](https://github.com/cudoment/cudoc/tree/main/docs/next.ko.md)
- [Markdown syntax](https://github.com/cudoment/cudoc/tree/main/docs/syntax.md)
- [Embedding](https://github.com/cudoment/cudoc/tree/main/docs/embedding.md)
- [Standalone HTML alongside a host](https://github.com/cudoment/cudoc/tree/main/docs/export.md#export-alongside-an-existing-site)
- [API reference](https://github.com/cudoment/cudoc/tree/main/docs/api-reference/README.md)
- [Runnable examples](https://github.com/cudoment/cudoc/tree/main/examples/README.md)
