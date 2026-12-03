# Starlight

**English** | [한국어](./starlight.ko.md) | [All guides](./README.md)

Set up cudoc in a Starlight site: the Markdown extensions first, then document embedding, and an optional HTML export at the end.

**See it first:** the [Starlight demo](https://cudoment.github.io/cudoc/demos/starlight/) is the official Starlight starter with this guide's setup, built by Starlight 0.43.2 on Astro 7.4.14, with [its source](../demos/starlight/astro.config.mjs) beside it. → [Host demos](./README.md#host-demos)

Follow the steps in order. Steps 1–4 enable the Markdown extensions; steps 5–6 add document embedding, which lets one document reuse another; step 7 is optional.

## Step 1 — Install

Install the core package, the Starlight adapter and Astro's remark-based Markdown processor:

```sh
npm install @cudoment/cudoc cudoc-starlight @astrojs/markdown-remark
```

cudoc supports Starlight 0.43 on Astro 7. → [Supported versions](./README.md#supported-versions)

## Step 2 — Keep the cudoc options in one module

Keep the cudoc options in `cudoc.config.mjs`, which the site, the collector, `cudoc check` and the editor all read. Its default export is the collector's whole configuration, the compiler included:

```js
// cudoc.config.mjs
import { createStarlightCompiler } from "cudoc-starlight"

/** The options that change what a page says, given to the site and the collector alike. */
export const documentOptions = {
  syntax: { headingAnchor: "both", callout: "cudoc" },
}

export default {
  sourceRoot: "src/content/docs",
  outDir: ".cudoc/documents",
  // Starlight serves each page as a directory, such as /guides/setup/.
  routeSuffix: "/",
  host: "starlight",
  ...documentOptions,
  compiler: createStarlightCompiler(documentOptions),
  // Change it whenever these options or the Starlight version change.
  compilerId: "starlight-v1",
  check: { assetDirs: ["public"] },
}
```

## Step 3 — Switch to the unified processor and add the integration

Merge this into `astro.config.mjs`, keeping your sidebar and other Starlight settings:

```js
// astro.config.mjs
import { defineConfig } from "astro/config"
import starlight from "@astrojs/starlight"
import { unified } from "@astrojs/markdown-remark"
import cudocStarlight from "cudoc-starlight"
import { documentOptions } from "./cudoc.config.mjs"

export default defineConfig({
  markdown: { processor: unified() },
  integrations: [
    starlight({
      title: "My Docs",
      customCss: ["@cudoment/cudoc/styles.css", "./src/styles/tables.css"],
    }),
    cudocStarlight(documentOptions),
  ],
})
```

Astro 7 compiles Markdown with its `satteri()` processor unless the site picks another, and only `unified()` runs remark plugins such as cudoc's. Starlight supports both, and the integration stops the build with that reason when the site keeps `satteri()`.

## Step 4 — Add the stylesheets

`customCss` above loads cudoc's stylesheet, which draws callouts, tabs and table cell lists. Starlight draws code titles and highlighted lines itself.

Starlight draws a line under each table row only, so a cell merged across rows has no edge at its sides. Create the second stylesheet `customCss` names:

```css
/* src/styles/tables.css */
/* Starlight draws a line under each table row only. A cell merged across
   rows also takes a line at each side, so where it ends shows. */
.sl-markdown-content td[rowspan] {
  border-inline: 1px solid var(--sl-color-gray-5);
  padding-inline: 1rem;
}
```

**Stop here if you only want the syntax extensions.** Run your site and the features in [Markdown syntax](./syntax.md) work. Continue for document embedding.

## Step 5 — Add the collector

Create `collect.mjs` in your site root. [`collectDocuments`](./api-reference/node.md#watching) reads the configuration from step 2 and writes the library and the prepared embeds together; a failed run leaves the previous pair in place.

```js
// collect.mjs
import { collectDocuments } from "@cudoment/cudoc/node/watch"
import config from "./cudoc.config.mjs"

await collectDocuments(config)
```

The compiler renders each page with Astro's own `unified()` renderers for `.md` and `.mdx`. A site that gives its `unified()` `remarkPlugins`, `gfm` or `smartypants` passes the same values to `createStarlightCompiler`, since each changes what collection keeps. → [Starlight adapter](./api-reference/adapters.md#starlight)

## Step 6 — Collect before every build

Add the scripts to `package.json`:

```json
{
  "scripts": {
    "collect": "node collect.mjs",
    "check": "cudoc check --config cudoc.config.mjs",
    "dev": "npm run collect && astro dev",
    "build": "npm run collect && npm run check && astro build"
  }
}
```

`cudoc check` reads the library the collector published, and `check.assetDirs` names `public`, where Starlight serves root-relative images from. → [Reference checking](./check.md)

After editing a source document, run collection again. The integration watches the library's files, so the development server restarts and every page that embeds the document shows the new text.

## Step 7 — Optionally export HTML

Install `cudoc-export` and export the collected library as HTML:

```sh
npm install cudoc-export
npx cudoc-export build src/content/docs --library .cudoc/documents --out-dir shared-html \
  --links host --host-url https://docs.example.com/ --asset-dir public
```

Your Starlight build and its collected data are not modified. → [Export](./export.md)

---

## What you can now write

The syntax rows below work after step 4, and the embedding rows after step 6:

| Feature                           | Example                            | Details                                                       |
| --------------------------------- | ---------------------------------- | ------------------------------------------------------------- |
| Explicit heading anchors          | `## Limits (#limits)`              | [Syntax](./syntax.md#anchors-and-badges)                      |
| Heading badges                    | `## Limits (#limits) (@New)`       | [Syntax](./syntax.md#anchors-and-badges)                      |
| Callouts with titles              | `> [!NOTE] Before you start`       | [Syntax](./syntax.md#callouts)                                |
| Nested lists in table cells       | `- Account<br />-- Verified email` | [Syntax](./syntax.md#lists-inside-table-cells)                |
| Merged table cells                | `^^` or `>>` alone in a cell       | [Syntax](./syntax.md#merged-table-cells)                      |
| Code titles and highlighted lines | ` ```js title="retry.js" {2} `     | [Syntax](./syntax.md#code-block-titles-and-highlighted-lines) |
| Tabs                              | `> [!TAB] npm`                     | [Syntax](./syntax.md#tabs)                                    |
| Variables                         | `(=version)`                       | [Syntax](./syntax.md#variables)                               |
| Embed a whole document            | `sources: [reference.md]`          | [Embedding](./embedding.md#reuse-a-section)                   |
| Embed one section                 | `sources: [reference.md#limits]`   | [Embedding](./embedding.md#reuse-a-section)                   |
| Heading summary table             | `select: { depth: 2 }`             | [Embedding](./embedding.md#create-a-heading-summary-table)    |
| Document tree                     | `render: { type: tree }`           | [Embedding](./embedding.md#draw-a-tree-of-documents)          |
| Replace text in the copy          | `replace: [{ find, replace }]`     | [Embedding](./embedding.md#find-and-replace)                  |

## Starlight specifics

**Asides stay Starlight's.** With `callout: "cudoc"`, a `:::note[Title]` aside renders as Starlight renders it. `host` or `both` reads the four aside types as callouts too, so they embed and export like `> [!NOTE]`, and they then render as cudoc callouts.

**cudoc settles every heading id.** Astro slugs headings only after remark and does not record an id a page gave, so a later heading could take the same one. cudoc assigns every id first, with the same slugger, and Starlight's table of contents links to those ids.

**Link to the Markdown file.** Astro leaves a link to `reference.md` as written, a file the site does not serve. The integration points a relative link to a collected `.md` or `.mdx` file at that page's collected route, so `[Limits](reference.md#limits)` opens `/reference/#limits`. A site that has not collected yet keeps such a link as written. Embeds, summary tables and trees link the same routes, which `routeSuffix: "/"` spells as Starlight serves them.

**A directive nothing handles stays text.** Starlight reads `:name` as a text directive and writes it back as text when no plugin handles it, so `12:00:30` keeps its `:30`. The collector does the same, so the check and the export see the text the site shows.

**Code blocks are Expressive Code's.** Starlight reads `title="…"` and `{2}` itself, so a code title and a highlighted line keep its frame, copy button and theme.

**MDX components stay the site's.** A `.mdx` page can use Starlight's components, such as `<Card>`; they render on the site, and an export that reaches one stops with `no portable renderer for <name>`. → [Choosing `.md` or `.mdx`](./README.md#choosing-md-or-mdx)

## Next

Continue with the embedding guide, the adapter reference or the runnable example:

- [Document embedding](./embedding.md): selection, multiple sources, refresh rules
- [Starlight adapter](./api-reference/adapters.md#starlight): the integration and the compiler
- [Runnable example](../examples/starlight/astro.config.mjs): a working site
