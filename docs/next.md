# Next.js

**English** | [한국어](./next.ko.md) | [All guides](./README.md)

Set up cudoc in a Next.js App Router site: the Markdown extensions first, then document embedding, and an optional HTML export at the end.

**See it first:** the [Next.js demo](https://cudoment.github.io/cudoc/demos/next/) is the `create-next-app` starter with this guide's setup, built by Next.js 16.4.6, with [its source](../demos/next/next.config.ts) beside it. → [Host demos](./README.md#host-demos)

Follow the steps in order. Steps 1–4 enable the Markdown extensions; steps 5–6 add document embedding, which lets one document reuse another; steps 7 and 8 are optional.

This guide assumes an existing App Router application. Match `@next/mdx` to your Next.js version.

`@next/mdx` is the loader, not a format requirement. The configuration below compiles `.md` and `.mdx` alike, and a project that only ever writes `.md` is a supported setup. → [Choosing `.md` or `.mdx`](./README.md#choosing-md-or-mdx)

## Set it up with `cudoc init`

Run `npx @cudoment/cudoc init` in the site folder to set up the starter. It updates `dev` and `build` when their full values match the recorded Next.js starter. It writes a missing `cudoc.config.mjs` and prints the install command and Next.js configuration to merge. It prints the example page when it can assign a route.

For the default App Router starter from `create-next-app` 16.4.6, init prints the `next.config.ts` merge with both caching options and the starter's Tailwind rule. With an unrecorded filename such as `next.config.mts`, init prints manual setup.

Init updates starter scripts only when `next` declares an exact version or a full version prefixed with `^` or `~`. For other version declarations, it preserves both scripts and prints examples for Next.js 15 and 16.

Use `--dry-run` to preview the setup. When init prints the examples or agent instructions for manual setup, follow its placement instructions. → [Automatic setup conditions](./api-reference/node.md#cli)

For automatic placement, init prints an App Router page at `/cudoc-example` that imports `docs/cudoc-example/index.md`.

### Check the first embed

Apply the printed settings and add the example page if init shows one. Run `npm run dev` if init gives an example URL. Open `/cudoc-example`.

When init quotes the example sentence, edit the `Limits` section in `docs/cudoc-example/reference.md`. The same page shows the change.

When init gives no example URL, follow the steps below to check embedding in your site's documents.

## Step 1 — Install

Install cudoc, its remark adapter, `remark-gfm`, `@next/mdx` and the two packages it needs:

```sh
npm install @cudoment/cudoc cudoc-remark remark-gfm @next/mdx @mdx-js/loader @mdx-js/react
```

## Step 2 — Register the remark plugins

Merge this into `next.config.mjs`, keeping your site's other settings:

```js
// next.config.mjs
import createMDX from "@next/mdx"

const withMDX = createMDX({
  extension: /\.mdx?$/,
  options: {
    format: "detect",
    remarkPlugins: [
      ["remark-gfm"],
      ["cudoc-remark", { host: "next", syntax: {} }],
    ],
  },
})

export default withMDX({
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
})
```

**Keep plugin names as strings and their options JSON-serializable.** Turbopack passes them across a worker boundary, so a function reference does not survive. This form works under webpack too.

## Step 3 — Provide `mdx-components.jsx`

Next.js requires the file. If your project already has one, keep its mappings and add nothing:

```jsx
// mdx-components.jsx
export function useMDXComponents(components) {
  return { ...components }
}
```

No cudoc anchor, badge or table component needs registering.

## Step 4 — Import the stylesheet

Import the stylesheet once, from your root layout:

```js
// app/layout.jsx — add at the top
import "@cudoment/cudoc/styles.css"
```

Author documents under `docs/` and render them through your existing MDX routing, for instance `app/guide/page.jsx` importing `../../docs/guide.md`.

**Stop here if you only want the syntax extensions.** Run your app and the features in [Markdown syntax](./syntax.md) work. Continue for document embedding.

## Step 5 — Add the embed plugin and the library loader

The embed plugin goes after `cudoc-remark` in the same `remarkPlugins` array, and the pass-through loader on the same files, for both bundlers. With both, `next.config.mjs` reads as follows, your site's other settings kept:

```js
// next.config.mjs
import createMDX from "@next/mdx"
import { libraryLoader } from "cudoc-remark/loader"

const withMDX = createMDX({
  extension: /\.mdx?$/,
  options: {
    format: "detect",
    remarkPlugins: [
      ["remark-gfm"],
      ["cudoc-remark", { host: "next", syntax: {} }],
      [
        "cudoc-remark/embed",
        { sourceRoot: "docs", outDir: ".cudoc/documents" },
      ],
    ],
  },
})

const library = libraryLoader(".cudoc/documents")

export default withMDX({
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  webpack(config) {
    config.module.rules.push({ test: /\.mdx?$/, use: [library] })
    return config
  },
  turbopack: { rules: { "*.{md,mdx}": { loaders: [library] } } },
})
```

If collection uses `roots`, pass the same list to the embed plugin instead of `sourceRoot`, so a file maps to the id it was collected under.

The embed plugin splices each embed's prepared content into the page while it compiles, so a component in an embedded section renders through your `mdx-components.jsx` like any other. The compiled page therefore depends on `.cudoc/documents/embeds.json`, which the bundler cannot see.

The loader makes the bundler see that dependency. It leaves your files alone and adds one invisible line to what the bundler compiles, a reference definition carrying the library's hash. So the dev server and both bundlers' build caches see that a page changed when the library did, and `cudoc collect` reaches pages that were already compiled. → [Prepared-embed splicing](./api-reference/adapters.md#prepared-embed-splicing)

## Step 6 — Collect before every build

Create the collection configuration. `host: "next"` makes collection read documents the way `cudoc-remark` compiles them; keep `syntax` equal to the options in `next.config.mjs`. `check.assetDirs` tells `cudoc check` where root-relative images such as `/img/logo.png` come from:

```js
// cudoc.config.mjs
export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  host: "next",
  syntax: {},
  check: { assetDirs: ["public"] },
}
```

Then add the scripts to `package.json`:

```json
{
  "scripts": {
    "collect": "cudoc collect --config cudoc.config.mjs",
    "check": "cudoc check --config cudoc.config.mjs",
    "dev": "cudoc dev --config cudoc.config.mjs -- next dev",
    "build": "npm run collect && npm run check && next build"
  }
}
```

Collection has to run before Next.js does. `cudoc dev` collects first, starts `next dev` once that succeeds and collects again on every change under `docs/`. The loader rule from the previous step brings each result into pages the dev server has already compiled. If the first collection fails, `next dev` does not start; a later failure leaves the last good library in place. → [Collection setup](./embedding.md#set-up-collection), [CLI](./api-reference/node.md#cli)

The embed plugin generates no runtime component, and authors write no imports in Markdown. Only the images of step 7 add imports, and the plugin writes them.

**Match collected routes to your App Router paths.** A `guide.md` served at `/help/guide` needs `routes: { guide: "/help/guide" }`. A site with a `basePath` serves every route below it, and a Markdown link renders as a plain `<a>` that Next.js does not prefix: map `a` to `next/link` in `mdx-components.jsx`, which adds it, as the [example](../examples/next-mdx/mdx-components.jsx) does.

## Step 7 — Optionally point `.md` links and images at what the site serves

`localLinks: true` on the embed plugin makes `[Limits](reference.md#limits)` and `![Flow](./assets/flow.png)` work as written. `@next/mdx` leaves both addresses alone, and the site serves neither file. With the option, `next.config.mjs` reads as follows:

```js
// next.config.mjs
import createMDX from "@next/mdx"
import { libraryLoader } from "cudoc-remark/loader"

const withMDX = createMDX({
  extension: /\.mdx?$/,
  options: {
    format: "detect",
    remarkPlugins: [
      ["remark-gfm"],
      ["cudoc-remark", { host: "next", syntax: {} }],
      [
        "cudoc-remark/embed",
        { sourceRoot: "docs", outDir: ".cudoc/documents", localLinks: true },
      ],
    ],
  },
})

const library = libraryLoader(".cudoc/documents", { localLinks: true })

export default withMDX({
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  webpack(config) {
    config.module.rules.push({ test: /\.mdx?$/, use: [library] })
    return config
  },
  turbopack: { rules: { "*.{md,mdx}": { loaders: [library] } } },
})
```

A relative link to a collected document takes that document's route from the library, `/reference#limits` here, with its query and fragment. A relative image becomes an import, which Turbopack and webpack both serve under `/_next/static/media/`. Links an embed brings in already carry routes, and only their images change. The loader takes `localLinks: true` as well, so a page that links to a document compiles again when a route changes. → [Prepared-embed splicing](./api-reference/adapters.md#prepared-embed-splicing)

When a page whose links it rewrote holds no loader marker, the embed plugin warns once per process with the page's path, since a route change would leave its links as compiled. A page the default loader marks for its `cudoc-embed` fence gets no warning, yet a recollection that changes only routes leaves its rewritten links as compiled; the loader above with `localLinks: true` recompiles it.

## Step 8 — Optionally export HTML, PDF and Word

Reuse the library you just collected to produce a shareable HTML bundle:

```sh
npm install cudoc-export
npx cudoc-export build docs --library .cudoc/documents --out-dir shared-html \
  --links host --host-url https://docs.example.com/project/ --asset-dir public
```

Your Next.js build and its collected data are not modified. → [Export](./export.md)

Add `--format pdf --format docx --granularity volume` to the same command for a bound PDF and Word file of these documents, with a cover and a contents page, to hand over beside the site. PDF also needs `npx cudoc-export install-browser` once. → [Export alongside an existing site](./export.md#export-alongside-an-existing-site)

---

## What you can now write

The first eight rows are the syntax extensions from steps 1–4 and the last five the embed shapes from steps 5–6; each row links to its reference:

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

## Next.js specifics

**Both bundlers.** The string-specifier form above builds under Turbopack and webpack alike. The [runnable example](../examples/README.md) exercises both.

**`.md` versus `.mdx`.** `format: "detect"` keeps `.md` as plain Markdown, where `{value}` stays literal text, and treats `.mdx` as MDX for your own React components. → [Choosing `.md` or `.mdx`](./README.md#choosing-md-or-mdx)

**Optional MDX table of contents.** Adding `toc: true` to the remark options exports a `toc` binding, a two-level outline, from a compiled `.mdx` module. Plain `.md` receives no ESM export. The outline is collected before the embed plugin runs, so headings an embed brings in are anchors on the page but not entries in it. → [TOC reference](./api-reference/adapters.md#remark)

**Links to `.md` files stay as written without step 7.** Next.js routes pages by the files under `app/`, and `@next/mdx` leaves a link's address alone, so `[Limits](reference.md#limits)` points at a file the site does not serve. Turn on `localLinks` (step 7), or link to the route, `/reference#limits`, in documents and in `linkReferences` alike.

**A custom remark pipeline.** The generic collector matches the standard cudoc/GFM setup above. If your pipeline differs, collection and source replacement must use that same compiler. → [Compiler capture](./api-reference/adapters.md#compiler-capture)

**Syntax colours and highlighted lines.** `@next/mdx` has no highlighter, so a code block is plain text. Add a rehype highlighter such as `rehype-pretty-code` to `rehypePlugins`, named as a string like the remark plugins. cudoc takes `title="…"` out of the meta and leaves `{…}`, which `rehype-pretty-code` marks as highlighted lines.

**Starting from `create-next-app`.** The starter's defaults, TypeScript and Tailwind CSS 4 in `src/`, change seven things in the steps above. The [Next.js demo](../demos/next/next.config.ts) is that starter set up this way.

| Where                    | Change                                                                                                                                                                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `next.config.ts`         | Holds the configuration of steps 2, 5 and 7, in TypeScript                                                                                                                                                                                                                 |
| `src/mdx-components.tsx` | Next.js reads the file from `src/` in a project that has one                                                                                                                                                                                                               |
| `src/app/layout.tsx`     | Holds the stylesheet import from step 4                                                                                                                                                                                                                                    |
| `turbopack.rules`        | Add the `*.{md,mdx}` rule beside the starter's `*.css` rule, which runs Tailwind; replacing the object drops Tailwind from every page                                                                                                                                      |
| Markdown styles          | Tailwind's base styles reset every element, so a page of Markdown shows plain text; wrap it in `@tailwindcss/typography`'s `prose`, as the Next.js MDX guide suggests. It pins `postcss-selector-parser` 6.0.10, which carries an advisory, so pin 6.1.6 under `overrides` |
| `next build --webpack`   | The starter connects Tailwind for Turbopack only; under webpack add `@tailwindcss/webpack` to Next.js's CSS rules, as the demo's `webpack` function does                                                                                                                   |
| `cacheComponents`        | Keep both starter options for a Turbopack server build. For a static export (`output: "export"`), turn off both `cacheComponents` and `partialPrefetching`                                                                                                                 |

## Next

Continue with the embedding guide, the adapter internals or the runnable example:

- [Document embedding](./embedding.md): selection, multiple sources, refresh rules
- [Adapter internals](./api-reference/adapters.md#remark): plugin ordering and entry points
- [Runnable example](../examples/README.md): App Router imports under both bundlers
