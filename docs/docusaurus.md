# Docusaurus

**English** | [한국어](./docusaurus.ko.md) | [All guides](./README.md)

Set up cudoc in a Docusaurus site: the Markdown extensions first, then document embedding, and an optional HTML export at the end.

**See it first:** the [Docusaurus demo](https://cudoment.github.io/cudoc/demos/docusaurus/) is the official classic starter with this guide's setup, built by Docusaurus 3.10.2, with [its source](../demos/docusaurus/docusaurus.config.js) beside it. → [Host demos](./README.md#host-demos)

Follow the steps in order. Steps 1–3 enable the Markdown extensions; steps 4–6 add document embedding, which lets one document reuse another; step 7 is optional.

## Set it up with `cudoc init`

Run `npx @cudoment/cudoc init` in the site folder to set up the starter. It updates `start` and `build` when their full values match the recorded Docusaurus starter. It writes a missing `cudoc.config.mjs` and prints the install command, the pins and the host configuration and stylesheet code to merge.

Init disables MDX 1 compatibility in the collection template for the recorded classic starter configuration or the printed merge with its `future.v4` flag kept. If init cannot confirm the compatibility settings, it keeps the host file and asks you to match collection settings to the site.

Use `--dry-run` to preview the setup. When init prints the examples or agent instructions for manual setup, follow its placement instructions. → [Automatic setup conditions](./api-reference/node.md#cli)

### Check the first embed

Apply the printed settings. Run `npm run start` if init gives an example URL. Open `/docs/cudoc-example/`.

When init quotes the example sentence, edit the `Limits` section in `docs/cudoc-example/reference.md`. The same page shows the change.

When init gives no example URL, follow the steps below to check embedding in your site's documents.

## Step 1 — Install

Install cudoc, its remark adapter and the Docusaurus adapter:

```sh
npm install @cudoment/cudoc cudoc-remark cudoc-docusaurus
```

Docusaurus 3.10 depends on four packages whose advisories `npm audit` reports, and its own ranges do not let npm choose the fixed releases:

| Package                     | Where Docusaurus 3.10 uses it    |
| --------------------------- | -------------------------------- |
| `serialize-javascript` 6    | its webpack plugins              |
| `uuid` 8                    | its development server           |
| `postcss-selector-parser` 6 | its CSS minifier                 |
| `tinypool` 1                | building pages on worker threads |

The [example site](../examples/docusaurus/package.json) builds and runs its development server with the fixed releases pinned, so add the same `overrides` to `package.json`, beside any it already has, and install again:

```json
{
  "overrides": {
    "postcss-selector-parser": "7.1.8",
    "serialize-javascript": "7.1.3",
    "tinypool": "2.2.0",
    "uuid": "11.1.1"
  }
}
```

```sh
npm install
```

Remove an entry once a Docusaurus release depends on the fixed version itself; `npm audit` shows whether one is still needed.

`npm audit` still reports advisories in `websocket-driver`, which the development server reaches through `sockjs`, and no `sockjs` release accepts the fixed version. Only `docusaurus start` runs that code, not the build or the built site. → [Advisories the examples keep](../examples/README.md)

## Step 2 — Register the remark plugins

Keep the options that change what a page says in `cudoc.config.mjs`, which the site, the collector, `cudoc check` and the editor all read:

```js
// cudoc.config.mjs
export const documentOptions = { syntax: {} }
```

Merge this into `docusaurus.config.mjs`, keeping your site's other settings:

```js
// docusaurus.config.mjs
import { cudocParseFrontMatter, cudocRemarkPlugins } from "cudoc-docusaurus"
import { documentOptions } from "./cudoc.config.mjs"

export default {
  // Your site's own settings stay as they are.
  title: "My docs",
  url: "https://docs.example.com",
  baseUrl: "/",
  markdown: {
    format: "detect",
    parseFrontMatter: cudocParseFrontMatter(documentOptions),
  },
  presets: [
    [
      "classic",
      {
        docs: {
          path: "docs",
          routeBasePath: "docs",
          beforeDefaultRemarkPlugins: cudocRemarkPlugins(documentOptions),
        },
        theme: { customCss: "./src/css/custom.css" },
      },
    ],
  ],
}
```

It must be `beforeDefaultRemarkPlugins`, not `remarkPlugins`. cudoc assigns heading anchors, and Docusaurus generates its own heading IDs and table of contents afterwards; running cudoc second would leave the two disagreeing.

`parseFrontMatter` gives Docusaurus the page's text without cudoc's heading markers. Docusaurus reads each page's title and description from the file itself, so without it `# Features (#features)` titles the page "Features (#features)". → [Docusaurus and Nextra](./api-reference/adapters.md#docusaurus-and-nextra)

## Step 3 — Import the stylesheet

Import the stylesheet once, at the top of your custom CSS:

```css
/* src/css/custom.css — add at the top */
@import "@cudoment/cudoc/styles.css";
```

This styles callouts, badges, code titles, tabs, table notes and document trees. It sets no text colour of its own, so it follows your site's light and dark themes.

**Stop here if you only want the syntax extensions.** Start your site and the features in [Markdown syntax](./syntax.md) work. Continue for document embedding.

## Step 4 — Add the embed plugin and the library loader

The embed plugin goes in the same `docs` options, in `remarkPlugins`, so it runs after Docusaurus's own processing. The loader goes in a small plugin of the site's own. With both, the configuration reads as follows, your site's other settings kept:

```js
// docusaurus.config.mjs
import path from "node:path"
import { cudocParseFrontMatter, cudocRemarkPlugins } from "cudoc-docusaurus"
import embed from "cudoc-remark/embed"
import { libraryLoader } from "cudoc-remark/loader"
import { documentOptions } from "./cudoc.config.mjs"

export default {
  // Your site's own settings stay as they are.
  title: "My docs",
  url: "https://docs.example.com",
  baseUrl: "/",
  markdown: {
    format: "detect",
    parseFrontMatter: cudocParseFrontMatter(documentOptions),
  },
  presets: [
    [
      "classic",
      {
        docs: {
          path: "docs",
          routeBasePath: "docs",
          beforeDefaultRemarkPlugins: cudocRemarkPlugins(documentOptions),
          remarkPlugins: [
            [embed, { sourceRoot: "docs", outDir: ".cudoc/documents" }],
          ],
        },
        theme: { customCss: "./src/css/custom.css" },
      },
    ],
  ],
  plugins: [
    () => ({
      name: "cudoc-library",
      configureWebpack: () => ({
        module: {
          rules: [
            {
              test: /\.mdx?$/,
              include: [path.resolve("docs")],
              use: [libraryLoader(".cudoc/documents")],
            },
          ],
        },
      }),
    }),
  ],
}
```

The embed plugin splices prepared content into the page as it compiles, so the compiled page depends on `.cudoc/documents/embeds.json`. The loader makes a recollection reach pages the dev server and the build cache have already compiled; it leaves your files alone and adds one invisible reference definition to the compiled input.

The rule has to name your content directory in `include`: Docusaurus builds its fallback MDX loader from the `include` of every rule matching `.mdx`, and a rule without one stops the build with an invalid webpack configuration. Docusaurus loads the config as CommonJS, so resolve the path from the working directory rather than from `import.meta`.

## Step 5 — Add the collector

Give `cudoc.config.mjs` the collector's whole configuration as its default export. Its compiler runs the actual Docusaurus MDX processor and captures what Docusaurus does to each document:

```js
// cudoc.config.mjs
import path from "node:path"
import { createRequire } from "node:module"
import { cudocRemarkPlugins } from "cudoc-docusaurus"
import { createCompilerCapture } from "cudoc-remark"

/** The options docusaurus.config.mjs passes to cudocRemarkPlugins. */
export const documentOptions = { syntax: {} }

// Docusaurus's own MDX processor, the one @docusaurus/core depends on. It
// is not a public entry point, and is loaded only when collection runs.
const processor = () =>
  createRequire(
    createRequire(import.meta.url).resolve("@docusaurus/core/package.json"),
  )("@docusaurus/mdx-loader/lib/processor.js")

export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  routeBase: "/docs",
  host: "docusaurus",
  // Change it whenever these settings or the Docusaurus version change.
  compilerId: "docusaurus-v1",
  ...documentOptions,
  async compiler(source, { filePath, options }) {
    // An image named through Docusaurus's `@site` alias is recorded at the
    // address the site serves it from, which the check and the export find.
    const capture = createCompilerCapture({ aliases: { "@site/static/": "/" } })
    const compile = await processor().createProcessorUncached({
      format: options.format,
      options: {
        siteDir: process.cwd(),
        // The site's `staticDirectories`, where `/img/…` images resolve.
        staticDirs: [path.resolve("static")],
        admonitions: true,
        removeContentTitle: false,
        // The `markdown` settings of docusaurus.config.mjs, with Docusaurus's
        // defaults for anything the site does not set.
        markdownConfig: {
          anchors: { maintainCase: false },
          hooks: {
            onBrokenMarkdownLinks: "warn",
            onBrokenMarkdownImages: "throw",
          },
          mdx1Compat: { comments: true, admonitions: true, headingIds: true },
          emoji: true,
          mermaid: false,
        },
        beforeDefaultRemarkPlugins: [
          ...cudocRemarkPlugins(documentOptions),
          capture.remark,
        ],
        rehypePlugins: [capture.rehype],
      },
    })
    await compile.process({
      content: source,
      filePath,
      frontMatter: {},
      compilerName: "server",
    })
    return capture.read()
  },
  check: { assetDirs: ["static"] },
}
```

Set `sourceRoot`, `outDir` and `routeBase` to match your site. `cudoc collect --config cudoc.config.mjs` runs this compiler. It writes the library and the prepared embeds together, and a failed run leaves the previous pair in place.

**Collection and rendering must agree**: the same syntax options, the same native Markdown settings. The site and the compiler both take `documentOptions` from this one module, so the syntax options agree by construction; keep the compiler's `markdownConfig` in step with the site's `markdown` settings. The official starter's `future: { v4: true }` turns every `mdx1Compat` option off, so on such a site set all three to `false`. → [Compiler capture](./api-reference/adapters.md#compiler-capture)

Your static directories are named in four places, so that an image written as `@site/static/img/logo.png` is checked and exported as `/img/logo.png`:

- `staticDirs` in the compiler lists each of them.
- `aliases` maps `@site/` followed by each one to `/`, the address Docusaurus serves its files at.
- `check.assetDirs` names each of them.
- `--asset-dir` names each of them on every export.

> The compiler reads Docusaurus's internal processor module, `@docusaurus/mdx-loader/lib/processor.js`, which is not a public API. Check it when you upgrade Docusaurus; [supported versions](./README.md#supported-versions) lists the version it is tested with.

## Step 6 — Collect before every build

Add the scripts to `package.json`:

```json
{
  "scripts": {
    "collect": "cudoc collect --config cudoc.config.mjs",
    "check": "cudoc check --config cudoc.config.mjs",
    "start": "cudoc dev --config cudoc.config.mjs -- docusaurus start",
    "build": "npm run collect && npm run check && docusaurus build"
  }
}
```

`cudoc check` reads the library `collect` published and collects nothing, so it runs after `collect`, with the same configuration. `cudoc lsp` and the VS Code extension read it too, and collect as you save. → [Reference checking](./check.md)

`start` runs `cudoc dev`, which collects, starts Docusaurus once the first collection succeeds and collects again on every change. The library loader brings each pass into the pages the dev server has compiled, so a page that embeds a changed section shows it without a restart. → [CLI](./api-reference/node.md#cli)

`cudoc check` reports every broken link, anchor, image and embed in one pass and exits non-zero, so a broken reference stops the build before the site is generated. → [Reference checking](./check.md)

## Step 7 — Optionally export HTML, PDF and Word

Reuse the library you just collected to produce a shareable HTML bundle:

```sh
npm install cudoc-export
npx cudoc-export build docs --library .cudoc/documents --out-dir shared-html \
  --links host --host-url https://docs.example.com/project/ --asset-dir static
```

Your Docusaurus build and its collected data are not modified. → [Export](./export.md)

Add `--format pdf --format docx --granularity volume` to the same command for a bound PDF and Word file of these documents, with a cover and a contents page, to hand over beside the site. PDF also needs `npx cudoc-export install-browser` once. → [Export alongside an existing site](./export.md#export-alongside-an-existing-site)

---

## What you can now write

The first eight rows are the syntax extensions from steps 1–3 and the last five the embed shapes from steps 4–6; each row links to its reference:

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

## Docusaurus specifics

**Native syntax alongside cudoc syntax.** Docusaurus admonitions and `{#id}` heading IDs keep working. To have cudoc normalize them too, so that embedded copies and HTML export carry the same semantics:

```js
cudocRemarkPlugins({ syntax: { headingAnchor: "both", callout: "both" } })
```

Supported native forms are listed in the [syntax guide](./syntax.md).

**Two native forms are the site's alone.** Docusaurus rewrites `:::note Title` and, in `.mdx`, `{#id}` before its own compiler reads the file, and collection reads the file as written. The page draws both. A copy or an export of that section shows `:::note Title` as text, and a `{#id}` heading in `.mdx` stops collection. Write `:::note[Title]` and `## Limits (#limits)`, which work in both.

**Heading IDs are kept as written.** The adapter hands a heading ID that Docusaurus's slugger would change to Docusaurus as a trailing `{#id}`, which Docusaurus keeps rather than slugging again, so `## Version (#v1.2)` stays `v1.2` in the page and in its table of contents. Other IDs stay on the heading, where the slugger leaves them as they are and numbers a later heading that slugs to the same value past them.

The reverse order differs between hosts. An ID that an earlier heading's text already produced, `## Setup` followed by `## Intro (#setup)`, comes out as `setup-1` here and on Nextra, where VitePress, Eleventy and the standalone export keep `setup` on the explicit one and number the earlier heading. Write the heading with the explicit ID first, or give the other heading its own ID.

The page's `#` heading always keeps its ID on the heading, because Docusaurus reads the page title from its text before taking a `{#id}` out. Give that heading a slug-shaped ID, since one such as `(#v1.0)` comes out as `v10` there. Docusaurus's theme draws the `#` heading without an ID, so link to the page itself rather than to that ID.

Headings that arrive through an embed are anchors on the page but not entries in the table of contents, which Docusaurus builds before the embed plugin runs.

**Format detection.** `markdown: { format: "detect" }` keeps `.md` as plain Markdown, where `{value}` stays literal text, and treats `.mdx` as MDX. Author your own React components in `.mdx`. → [Choosing `.md` or `.mdx`](./README.md#choosing-md-or-mdx)

A site that keeps Docusaurus's default `format: "mdx"` compiles `.md` as MDX too. Tell cudoc so with `markdownFormat: "mdx"` in `cudoc.config.mjs`, and collection compiles `.md` as MDX and the check reads it so. → [Collection](./api-reference/node.md#collection)

**No theme plugin.** This setup needs no cudoc theme plugin and no component registration. Authors write Markdown.

**Custom slugs.** Supply `routes` to the collector when your document IDs and URLs differ, and bump `compilerId` when you change settings that affect compilation. Three file names differ by Docusaurus's own defaults: `01-intro.md` is served at `/docs/intro`, and `api/README.md` and `api/api.md` at `/docs/api/`. Without their `routes`, a link in an embedded copy names an address the site does not have, and the build reports it as broken.

## Next

Continue with the embedding guide, the adapter internals or the runnable example:

- [Document embedding](./embedding.md): selection, multiple sources, refresh rules
- [Adapter internals](./api-reference/adapters.md#docusaurus-and-nextra): ordering, capture, what the adapter sets
- [Runnable example](../examples/docusaurus/docusaurus.config.mjs): a working site
