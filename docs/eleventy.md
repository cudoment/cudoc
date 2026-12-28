# Eleventy

**English** | [한국어](./eleventy.ko.md) | [All guides](./README.md)

Set up cudoc in an Eleventy site: the Markdown extensions first, then document embedding, and an optional HTML export at the end.

**See it first:** the [Eleventy demo](https://cudoment.github.io/cudoc/demos/eleventy/) is the `eleventy-base-blog` starter with this guide's setup, built by Eleventy 3.1.7, with [its source](../demos/eleventy/eleventy.config.js) beside it. → [Host demos](./README.md#host-demos)

Follow the steps in order. Steps 1–4 enable the Markdown extensions; steps 5–7 add document embedding, which lets one document reuse another; step 8 is optional.

## Set it up with `cudoc init`

Run `npx @cudoment/cudoc init` in the site folder to set up the starter. It adds a missing `dev` and updates `build` when its full value matches the recorded Eleventy starter. It writes a missing `cudoc.config.mjs` or `markdown.mjs` and prints the install command and the Eleventy configuration to merge.

For the recognized `eleventy-base-blog` starter, init keeps `content` as the input and collection root. Its printed merge preserves the existing homepage and places the examples under `content/cudoc-example/` when the name is free.

Use `--dry-run` to preview the setup. With the blank-site guide's `eleventy.config.mjs`, init prints the examples and any requested agent instructions for manual placement. Follow the printed instructions. → [Automatic setup conditions](./api-reference/node.md#cli)

### Check the first embed

Apply the printed settings. Run `npm run dev` if init gives an example URL. Open `/cudoc-example/`.

When init quotes the example sentence, edit the `Limits` section in `content/cudoc-example/reference.md`. The server restarts after each collection; reload the page to see the change.

When init gives no example URL, follow the steps below to check embedding in your site's documents.

## Step 1 — Install

Install the core package, the Eleventy adapter and three markdown-it plugins:

```sh
npm install @cudoment/cudoc cudoc-eleventy markdown-it-attrs markdown-it-anchor markdown-it-container
```

Eleventy uses markdown-it, not remark, so it does not use `cudoc-remark`. `cudoc-eleventy` brings the shared markdown-it layer, `cudoc-markdown-it`, with it. The three `markdown-it-*` plugins are the native syntax the next step registers.

## Step 2 — Build the renderer in a shared module

Create the markdown-it instance once, in a module that both the configuration and the collector import, because Eleventy owns that instance:

```js
// markdown.mjs
import attrs from "markdown-it-attrs"
import anchor from "markdown-it-anchor"
import container from "markdown-it-container"
import { createMarkdownRenderer } from "cudoc-eleventy"

export const syntax = { headingAnchor: "both", callout: "both" }

export const createRenderer = (library) =>
  createMarkdownRenderer({ syntax, library }, (md) => {
    md.use(attrs, { allowedAttributes: ["id"] })
    md.use(anchor, { permalink: anchor.permalink.linkInsideHeader() })
    for (const type of ["warning", "tip", "info", "danger", "details"])
      md.use(container, type)
  })
```

Native syntax comes from the plugins **you** register. `callout: "host"` has nothing to normalize until `markdown-it-container` is registered, and `headingAnchor: "host"` needs `markdown-it-attrs`.

## Step 3 — Wire it into the config

Use the complete `eleventy.config.mjs` below for a blank site. It reads Markdown from `docs`:

```js
// eleventy.config.mjs
import { createRenderer } from "./markdown.mjs"

export default function (eleventyConfig) {
  eleventyConfig.setLibrary("md", createRenderer())
  eleventyConfig.addPassthroughCopy({
    "node_modules/@cudoment/cudoc/styles.css": "cudoc.css",
  })
  return {
    dir: { input: "docs", output: "_site" },
    markdownTemplateEngine: false,
  }
}
```

> **Two of these settings are required, not preferences.**
>
> `markdownTemplateEngine: false` stops Liquid rewriting the Markdown before markdown-it sees it. cudoc reads source positions out of the token stream, and the adapter raises an error when it detects a source another engine already rendered.
>
> `anchor.permalink.linkInsideHeader()` puts the permalink **inside** the heading, and cudoc tells the permalink from the heading's text by its default class `header-anchor`. A permalink that wraps the heading puts the heading's own text inside a link, where cudoc's `(#id)` anchors are no longer part of it.

For an existing site, keep its configuration file. Add the import at the top of the file and the two calls at the start of the configuration function. Keep the existing plugins and filters. Set `markdownTemplateEngine: false` on the exported `config` object if it exists, or in the returned object otherwise. Keep the existing `dir` settings.

For `eleventy-base-blog`, edit `eleventy.config.js` and keep `dir.input: "content"` in its exported `config`. Keep `content/index.njk` as the homepage. Put any example Markdown under `content/cudoc-example/` if the name is available.

## Step 4 — Link the stylesheet from your layout

Link `/cudoc.css`, copied through by step 3, from your layout: Eleventy ships no theme, so the layout is where the stylesheet and navigation belong.

The stylesheet draws callouts, code titles and tabs dark when the system prefers dark and leaves the text colour to the page. So a layout that stays light gives its `<html>` the class `light`, and one that follows the system declares `<meta name="color-scheme" content="light dark">`.

Tables and code are also the site's to style. Without borders a merged cell shows no edge, so give tables borders in your site's stylesheet:

```css
/* Borders that show where a merged cell ends */
table {
  border-collapse: collapse;
}
th,
td {
  border: 1px solid #c0c0c0;
  padding: 0.25em 0.5em;
}
```

Code blocks take their colours from the highlighter's theme, so include it in the layout every page uses. `eleventy-base-blog` includes its Prism theme in the post layout only.

**Stop here if you only want the syntax extensions.** Build your site and the features in [Markdown syntax](./syntax.md) work. Continue for document embedding.

## Step 5 — Add the collector

Give `cudoc.config.mjs` the collector's whole configuration as its default export, which the collector, `cudoc check` and the editor all read. Its compiler is `createDocumentCompiler` over the renderer from the same `markdown.mjs` the site uses:

```js
// cudoc.config.mjs
import { createDocumentCompiler } from "cudoc-eleventy"
import { createRenderer, syntax } from "./markdown.mjs"

// The renderer the site builds with. It needs no library: collection
// resolves embeds from the documents it collects.
export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  host: "eleventy",
  // Eleventy writes directory URLs, so `reference.md` is served at `/reference/`.
  routeSuffix: "/",
  syntax,
  compiler: createDocumentCompiler(createRenderer()),
  // Change it whenever markdown.mjs or the Eleventy version changes.
  compilerId: "eleventy-v1",
}
```

Set `sourceRoot` to your site's `dir.input`. Use `"content"` for `eleventy-base-blog`. Two pages in the pinned starter use JavaScript front matter. Add `exclude: ["./about.md", "blog/fifthpost.md"]` to leave these pages to Eleventy.

`cudoc collect --config cudoc.config.mjs` runs this compiler. It writes the library and the prepared embeds together, and a failed run leaves the previous pair in place.

## Step 6 — Load the library into the renderer

Load the collected library in the renderer. For a blank site, replace the full `eleventy.config.mjs` from step 3 with this file:

```js
// eleventy.config.mjs
import { loadLibrary } from "@cudoment/cudoc/node/library"
import { createRenderer } from "./markdown.mjs"

export default function (eleventyConfig) {
  eleventyConfig.setLibrary(
    "md",
    createRenderer(loadLibrary(".cudoc/documents")),
  )
  eleventyConfig.addPassthroughCopy({
    "node_modules/@cudoment/cudoc/styles.css": "cudoc.css",
  })
  return {
    dir: { input: "docs", output: "_site" },
    markdownTemplateEngine: false,
  }
}
```

For an existing site, add the `loadLibrary` import to the file you edited in step 3. Pass `loadLibrary(".cudoc/documents")` to `createRenderer()` in the existing `setLibrary` call.

**Collection and rendering must agree** on every Markdown option. Both come from `markdown.mjs`, so they agree by construction: keep it that way, and change `compilerId` when relevant settings change.

## Step 7 — Collect before every build

Add the scripts to `package.json`:

```json
{
  "scripts": {
    "collect": "cudoc collect --config cudoc.config.mjs",
    "check": "cudoc check --config cudoc.config.mjs",
    "dev": "cudoc dev --config cudoc.config.mjs --restart -- eleventy --serve",
    "build": "npm run collect && npm run check && eleventy"
  }
}
```

Run the site with these, not with the scripts it started Eleventy with before. `eleventy-base-blog`'s `start` and the others run it without collecting, so a first run of them stops with `ENOENT` on `.cudoc/documents/manifest.json`. Every collection rewrites `.cudoc/`, so add it to `.gitignore`.

`cudoc check` runs after `collect` with the same configuration: it reads the library `collect` published and collects nothing. `cudoc lsp` and the VS Code extension read it too, and collect as you save.

Root-relative images, such as `/img/logo.png`, are looked up under the collection root. If your passthrough copies them from a directory outside it, name that directory in `check: { assetDirs: [...] }` in `cudoc.config.mjs` and with `--asset-dir` in step 8.

After editing a source document, `dev` collects again and restarts the server, then you reload the page. `cudoc dev --restart` does this after each successful collection that changed something: it stops the command and everything below it, waits for them to exit and starts it again. The restart is needed because the plugin holds the library it loaded when the configuration was evaluated, and reports a stale source until it is reloaded. A failed collection restarts nothing, and the server keeps the last good library. → [Reference checking](./check.md)

On Alpine Linux, whose BusyBox `ps` cannot report when a process started, a restart cannot confirm the old server is gone, so it stops the server and ends `dev` with exit code 1. There, drop `--restart` from the script and restart the server yourself after a collection. In a container whose PID 1 does not reap orphans, such as one `docker run` starts without `--init`, run with `--init` or tini, since an unreaped process counts as alive and the restart fails. → [CLI](./api-reference/node.md#cli)

Front matter does not count as a change: Eleventy hands the renderer the page without it, and a page whose text after the front matter is what was collected is current.

## Step 8 — Optionally export HTML, PDF and Word

Install `cudoc-export` and export the collected library as HTML:

```sh
npm install cudoc-export
npx cudoc-export build docs --library .cudoc/documents --out-dir shared-html \
  --links host --host-url https://docs.example.com/project/
```

Use your collection root as the input argument. Use `content` for `eleventy-base-blog`.

Your Eleventy build and its collected data are not modified. → [Export](./export.md)

Add `--format pdf --format docx --granularity volume` to the same command for a bound PDF and Word file of these documents, with a cover and a contents page, to hand over beside the site. PDF also needs `npx cudoc-export install-browser` once. → [Export alongside an existing site](./export.md#export-alongside-an-existing-site)

---

## What you can now write

The syntax rows below work after step 4, and the embedding rows after step 7:

| Feature                           | Example                            | Details                                                       |
| --------------------------------- | ---------------------------------- | ------------------------------------------------------------- |
| Explicit heading anchors          | `## Limits (#limits)`              | [Syntax](./syntax.md#anchors-and-badges)                      |
| Native heading anchors            | `## Limits {#limits}`              | [Syntax](./syntax.md#anchors-and-badges)                      |
| Heading badges                    | `## Limits (#limits) (@New)`       | [Syntax](./syntax.md#anchors-and-badges)                      |
| Callouts with titles              | `> [!NOTE] Before you start`       | [Syntax](./syntax.md#callouts)                                |
| Native containers                 | `::: warning Title`                | [Syntax](./syntax.md#callouts)                                |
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

`details` containers keep their expandable behaviour.

## Eleventy specifics

**Routes are directory URLs.** The collector uses `routeSuffix: "/"` to match Eleventy's default, so `reference.md` is collected as `/reference/` and `api/api.md`, whose folder has its name, as `/api/`. Change the collected routes when you change `permalink` or output extensions, and for a `pathPrefix` unless Eleventy's `HtmlBasePlugin` is added, which puts the prefix in front of every root-relative address in the built pages, the ones an embed draws included.

**Links to `.md` files need a plugin.** Eleventy keeps a link's address as written, so `[Limits](reference.md#limits)` points at a file the site does not serve. Eleventy's `InputPathToUrlTransformPlugin`, which `eleventy-base-blog` adds, turns such links into page URLs. Without it, link to the page's URL, `/reference/#limits`, in documents and in `linkReferences` alike; the links an embed draws already use the collected routes.

**One heading anchor.** A layout that adds its own heading anchors, such as `eleventy-base-blog`'s `<heading-anchors>` element, puts a second link beside the permalink of step 2. Remove that element from the layout and keep `markdown-it-anchor`, which cudoc reads.

**Gitignored input.** Eleventy skips gitignored files by default. If your documents are gitignored, as the synced fixtures in this repository's example are, add `eleventyConfig.setUseGitIgnore(false)`.

**Markdown only.** Write `.md`. React `.mdx` is not processed. → [Choosing `.md` or `.mdx`](./README.md#choosing-md-or-mdx)

**YAML or JSON front matter.** Collection splits front matter the way Eleventy does with its default front-matter options, and reads YAML, the default, or `---json`. JavaScript front matter (`---js`) would have to run to be read, so collection fails on it, naming the file; write that page's front matter as YAML.

Leave `setFrontMatterParsingOptions` at its defaults. An excerpt or other delimiters change the text Eleventy renders, so collection no longer matches it, and another default language has Eleventy read front matter that names no language differently from collection, which reads it as YAML. → [markdown-it internals](./api-reference/adapters.md#markdown-it)

**Your plugins keep their rendering.** A code block goes through the fence renderer your site registered. A `markdown-it-container` whose name is not a callout type, such as a site's own `::: demo`, opens and closes as that plugin renders it. Inside it, cudoc reads the content like the rest of the page, so a heading anchor or an embed there still works. cudoc replaces only what it normalizes.

**Tables of contents and embedded headings.** Eleventy has none of its own. One built by a markdown-it plugin reads the tokens and lists the page's own headings; one built from the rendered HTML, such as an Eleventy transform, also lists headings that arrive through an embed.

**Warnings while building.** A diagnostic, such as an unregistered callout type or two headings with the same ID, is printed as a warning naming the page and line while Eleventy renders it. The line counts from the top of the file when the renderer has the collected library, and from the end of the front matter otherwise. Pass `onDiagnostic(diagnostic, documentId)` in the renderer options to handle them yourself. → [markdown-it internals](./api-reference/adapters.md#markdown-it)

**Shared with VitePress.** This adapter and the [VitePress adapter](./vitepress.md) both sit on `cudoc-markdown-it`, so the two hosts convert the actual native token stream through the same code and keep heading and TOC integration identical.

## Next

Continue with the embedding guide, the markdown-it internals or the runnable example:

- [Document embedding](./embedding.md): selection, multiple sources, refresh rules
- [markdown-it internals](./api-reference/adapters.md#markdown-it): token conversion and host definitions
- [Runnable example](../examples/eleventy/eleventy.config.mjs): a working site
