# Runnable examples

[Usage guides](../docs/README.md) | [한국어 가이드](../docs/README.ko.md) | [API reference](../docs/api-reference/README.md)

Five host sites and the HTML export example render the same two documents, [`portable.md`](./fixtures/portable.md) and [`reference.md`](./fixtures/reference.md), each built and checked on its own.

They demonstrate callouts, explicit anchors, badges, lists inside table cells, a heading-summary table and original-source replacement without author-written cudoc components. HTML output can accompany every host; the HTML example also demonstrates use without another host.

## Build an example

Install and build packages from the repository root first:

```sh
npm ci
npm run build
```

Examples install independently, using their own lockfiles and local `file:` package dependencies. For example:

```sh
cd examples/next-mdx
npm ci
npm run build
npm run dev
```

| Directory                                           | Host configuration    | Build           | Development or view                      | Example page         | Host demo                                                                                       |
| --------------------------------------------------- | --------------------- | --------------- | ---------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------- |
| [next-mdx](./next-mdx/next.config.mjs)              | Next.js + `@next/mdx` | `npm run build` | `npm run dev`                            | `/portable`          | [Next.js](../demos/next/README.md)                                                              |
| [docusaurus](./docusaurus/docusaurus.config.mjs)    | Docusaurus            | `npm run build` | `npm start`                              | `/docs/portable`     | [Docusaurus](../demos/docusaurus/README.md)                                                     |
| [nextra](./nextra/next.config.mjs)                  | Nextra                | `npm run build` | `npm run dev`                            | `/portable`          | [Nextra](../demos/nextra/README.md)                                                             |
| [vitepress](./vitepress/docs/.vitepress/config.mjs) | VitePress             | `npm run build` | `npx vitepress preview docs` after build | `/portable.html`     | [VitePress](../demos/vitepress/README.md)                                                       |
| [eleventy](./eleventy/eleventy.config.mjs)          | Eleventy              | `npm run build` | `npx eleventy --serve`                   | `/portable/`         | [Eleventy](../demos/eleventy/README.md)                                                         |
| [starlight](./starlight/astro.config.mjs)           | Starlight on Astro    | `npm run build` | `npm run dev`                            | `/portable/`         | [Starlight](../demos/starlight/README.md)                                                       |
| [export](./export/package.json)                     | HTML export           | `npm run build` | Open `site/index.html`                   | `site/portable.html` | its showcase, on the [documentation site](https://cudoment.github.io/cudoc/showcase/index.html) |
| [rag](./rag/package.json)                           | none, a dataset       | `npm run build` | Read `chunks.json`                       | `chunks.json`        | [retrieval tutorials](../docs/rag.md)                                                           |

Commands in the table run inside the corresponding example directory after `npm ci`. Next.js also provides `dev:webpack` and `build:webpack`.

The RAG example renders no fixture: it collects its own two documents, writes a dataset and splits it into `chunks.json` with [`chunk.mjs`](./rag/chunk.mjs). `npm run build:copied` chunks [`rag/copied`](./rag/copied/guide.md), the same documents with the embedded section pasted, into `chunks.copied.json` for comparison. Three tutorials below it read `chunks.json`, each an install unit of its own that links no cudoc package: [`rag/langchain`](./rag/langchain/package.json) and [`rag/mcp`](./rag/mcp/package.json) with `npm ci`, and [`rag/llamaindex`](./rag/llamaindex/pyproject.toml) with `uv sync --locked`. → [Retrieval tutorials](../docs/rag.md)

Each build synchronizes shared fixtures and collects documents before rendering. Edit [fixtures](./fixtures/portable.md), not the generated copies under each example's docs/content directory, and rebuild after editing them. The HTML example can be shared by copying its entire `site/` directory.

Package manifests and lockfiles define the dependency versions; check those when upgrading a host. The locked host releases are the ones the [supported versions](../docs/README.md#supported-versions) table names.

Where a host's own dependency tree carries a published advisory and a fixed release builds the example as before, the lockfile takes that release, pinned under `overrides` where the host's own range does not reach it:

- The Docusaurus example pins `postcss-selector-parser`, `serialize-javascript`, `tinypool` and `uuid` (11.1.1, the fixed release whose CommonJS entry still serves `sockjs`'s one `v4()` call in `webpack-dev-server`).
- The Nextra example pins `@xmldom/xmldom` and `postcss`.
- The Eleventy example depends on `markdown-it` 14.3.3.

The [Docusaurus](../docs/docusaurus.md#step-1--install) and [Nextra](../docs/nextra.md#step-1--install) guides give readers the same pins, and the guide check fails when a site built from a guide reports an advisory its example does not.

`npm audit` reports nothing in the Next.js, export and RAG examples or in the two Node tutorials under `rag/`. What it still reports in the others has no fixed release the host accepts, and none of it handles input from a visitor of the built site:

| Example    | Advisories                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Why it stays                                                                                                                                                               |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docusaurus | [GHSA-v36f-rjg3-3v46](https://github.com/advisories/GHSA-v36f-rjg3-3v46) (critical, message corruption and denial of service), [GHSA-c4gv-fww2-jp3r](https://github.com/advisories/GHSA-c4gv-fww2-jp3r), [GHSA-9g4r-f5gq-qjrr](https://github.com/advisories/GHSA-9g4r-f5gq-qjrr), [GHSA-mxfr-rg9v-vp3c](https://github.com/advisories/GHSA-mxfr-rg9v-vp3c) (high, denial of service or a server crash), [GHSA-7487-9gcw-9w8w](https://github.com/advisories/GHSA-7487-9gcw-9w8w), [GHSA-v674-7268-hvqh](https://github.com/advisories/GHSA-v674-7268-hvqh), [GHSA-j7r2-xppq-m353](https://github.com/advisories/GHSA-j7r2-xppq-m353) and [GHSA-pgmr-8h6h-x8vv](https://github.com/advisories/GHSA-pgmr-8h6h-x8vv) (high, memory exhaustion) in `websocket-driver` 0.7.5, through `sockjs` in `webpack-dev-server`                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | The fix is in websocket-driver 0.8.3; `sockjs` 0.3.24, its latest release, requires 0.7.x. Only `docusaurus start` runs it, not the build or the generated site            |
| Docusaurus | [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4) (moderate, CSS delimiters re-emitted from a selector), [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942) and [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff) (moderate, call stack overflow on deeply nested selectors) in `css-what` 6.2.2, through `svgo` 3, `css-select` and `cheerio`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | The fixes are in css-what 8.1.0; `css-select` 4 and 5 and `svgo` 3 require 6.x. The selectors come from the site's own SVG and CSS files at build time                     |
| Docusaurus | [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84) (high, a crash on two consecutive low surrogates) in `parse5` 7.3.0, through `cheerio` 1.0.0-rc.12 in the blog plugin                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | The fix is in parse5 8.1.1; the `cheerio` release Docusaurus names requires 7.x. The blog plugin parses the site's own built pages, to write its feeds                     |
| Docusaurus | [GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) (high, excessive CPU use removing nested nodes), [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr) (high, media objects multiplied in a nested feed), [GHSA-pvqx-4ghw-x6gp](https://github.com/advisories/GHSA-pvqx-4ghw-x6gp) (moderate, quadratic time comparing positions), [GHSA-qx47-vpjg-465w](https://github.com/advisories/GHSA-qx47-vpjg-465w) (moderate, quadratic time in `find()`), [GHSA-f3vc-4w2g-4762](https://github.com/advisories/GHSA-f3vc-4w2g-4762) and [GHSA-5pwf-qwq7-cwxj](https://github.com/advisories/GHSA-5pwf-qwq7-cwxj) (moderate, call stack overflow on deeply nested documents) in `domutils` 2.8.0 and 3.2.2, through `cheerio`, `svgo` 3 and `renderkid`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The fixes are in domutils 4.1.0; the releases that Docusaurus uses require 2.x and 3.x. The documents are the site's own pages, SVG files and HTML template, at build time |
| Eleventy   | [GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) (high, excessive CPU use removing nested nodes), [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr) (high, media objects multiplied in a nested feed), [GHSA-pvqx-4ghw-x6gp](https://github.com/advisories/GHSA-pvqx-4ghw-x6gp) (moderate, quadratic time comparing positions), [GHSA-f3vc-4w2g-4762](https://github.com/advisories/GHSA-f3vc-4w2g-4762) and [GHSA-5pwf-qwq7-cwxj](https://github.com/advisories/GHSA-5pwf-qwq7-cwxj) (moderate, call stack overflow on deeply nested documents) in `domutils` 2.8.0, through `posthtml-parser`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | The fixes are in domutils 4.1.0; `posthtml-parser` 0.11 uses an `htmlparser2` that requires 2.x. The documents are the site's own built pages                              |
| Nextra     | [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) (moderate, glob-pattern amplification) and [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) (moderate, `minimatch.escape()` output that does not match the literal input) in `minimatch` 10.2.6, through `ts-morph`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | The fixes are in minimatch 11.0.1 and 11.0.8; `@ts-morph/common` requires 10.x, so its range does not accept the fixed major                                               |
| Nextra     | [GHSA-238p-pmpm-9mq7](https://github.com/advisories/GHSA-238p-pmpm-9mq7) (low, a prototype pollution already present can bypass `trust`) in KaTeX 0.16.47, Nextra's math rendering                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Nextra 4.6 depends on KaTeX 0.16, and the fixed 0.18 releases rename KaTeX's CSS classes, which changes how a site's math looks; the example has no math                   |
| VitePress  | [GHSA-fx2h-pf6j-xcff](https://github.com/advisories/GHSA-fx2h-pf6j-xcff) (moderate, `server.fs.deny` bypass on Windows), [GHSA-4w7w-66w2-5vf9](https://github.com/advisories/GHSA-4w7w-66w2-5vf9) and [GHSA-v6wh-96g9-6wx3](https://github.com/advisories/GHSA-v6wh-96g9-6wx3) in Vite 5.4.21, [GHSA-587h-7wmj-h5pm](https://github.com/advisories/GHSA-587h-7wmj-h5pm) (high, an existence check bypassed on Windows), [GHSA-698v-4r3x-3vcv](https://github.com/advisories/GHSA-698v-4r3x-3vcv) and [GHSA-r825-w8mm-5pxw](https://github.com/advisories/GHSA-r825-w8mm-5pxw) in the launch-editor code Vite 5.4.21 bundles to open a file from the development server, [GHSA-9jrq-w75r-8gcw](https://github.com/advisories/GHSA-9jrq-w75r-8gcw) (low, cross-origin script execution through custom middleware) [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) (remote code execution on a network-exposed development server) and [GHSA-rq7h-c2jc-7f22](https://github.com/advisories/GHSA-rq7h-c2jc-7f22) (moderate, files outside `server.fs.allow` served when project paths match system paths) in Vite 5.4.21, and [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99) in esbuild 0.21.5, all reached through `vitepress dev` | VitePress 1.6.4 depends on Vite 5, and no Vite 5 release fixes them                                                                                                        |
| Starlight  | [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4) (moderate, CSS delimiters re-emitted from a selector), [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942) and [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff) (moderate, call stack overflow on deeply nested selectors) in `css-what` 7.0.0, through `svgo` 4.1.0 in Astro                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | The fixes are in css-what 8.1.0; `svgo` 4.1.0, its latest release, requires 7.x. The selectors come from the site's own SVG files at build time                            |
| Starlight  | [GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) (high, excessive CPU use removing nested nodes), [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr) (high, media objects multiplied in a nested feed), [GHSA-pvqx-4ghw-x6gp](https://github.com/advisories/GHSA-pvqx-4ghw-x6gp) (moderate, quadratic time comparing positions), [GHSA-qx47-vpjg-465w](https://github.com/advisories/GHSA-qx47-vpjg-465w) (moderate, quadratic time in `find()`), [GHSA-f3vc-4w2g-4762](https://github.com/advisories/GHSA-f3vc-4w2g-4762) and [GHSA-5pwf-qwq7-cwxj](https://github.com/advisories/GHSA-5pwf-qwq7-cwxj) (moderate, call stack overflow on deeply nested documents) in `domutils` 3.2.2, through `svgo` 4.1.0 in Astro                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | The fixes are in domutils 4.1.0; `css-select` 6 requires 3.x. The documents are the site's own SVG files at build time                                                     |

The Python packages of `rag/llamaindex` are pinned by its `uv.lock` and stay outside this npm advisory comparison.

Run `npm audit` in each example and each [host demo](../demos/README.md) before a release; the demos install the hosts these examples lock and report only advisories listed here. A finding not in this table is fixed first if a compatible release exists, and added here with its reason if none does.

Each lockfile also records the linked workspace packages, their version and their dependencies, as npm saw them when it was written. After a version bump or a dependency change under `packages/`, run `npm run lock:examples` from the repository root to rewrite them without installing anything; `npm run test:examples` fails while they disagree.

The documentation site publishes the host demos under [`demos/`](../demos/README.md) rather than these examples. Each demo is the host's official starter set up as its guide says, on the host release its example locks, and the pages the site once published for an example now lead to that demo's feature tour.

## Export showcase

[`export/showcase/`](./export/showcase/) is a six-document handbook for a fictional weather API, in English with Korean translations of two documents. Four configurations export it, and every output is committed so it can be opened without building anything:

| Configuration                                                           | Writes                                                                                    | Into                                                   |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| [`export/showcase.config.mjs`](./export/showcase.config.mjs)            | a site, per-document PDF and Word files and a bound volume with a cover and contents page | [`export/showcase-output/`](./export/showcase-output/) |
| [`standalone.config.mjs`](./export/standalone.config.mjs), importing it | single pages                                                                              | `standalone-output/`                                   |
| [`annotate.config.mjs`](./export/annotate.config.mjs), importing it     | a page to review                                                                          | `annotate-output/`                                     |
| [`review.config.mjs`](./export/review.config.mjs), importing it         | a hosted review                                                                           | `review-output/`                                       |

[`export/review-samples/`](./export/review-samples/) holds returned notes with the report made from them. `npm run showcase` inside `export/` rebuilds every sample, and `tests/scripts/export-showcase.mjs` checks that the committed copies match the current packages.

The [documentation site](../docs-site/site.config.mjs), which [`pages.yml`](../.github/workflows/pages.yml) deploys when a release completes, publishes the site and the two single-page samples beside the guides. [The export guide](../docs/export.md#complete-examples) walks through what they demonstrate.

## Collection integrations

Each host example collects its documents with its own compiler, through the collector beside its configuration:

| Host       | Collector                                                                   |
| ---------- | --------------------------------------------------------------------------- |
| Next.js    | [collect.mjs](./next-mdx/collect.mjs), standard cudoc compiler              |
| Docusaurus | [collect.mjs](./docusaurus/collect.mjs), actual host MDX processor          |
| Nextra     | [collect.mjs](./nextra/collect.mjs), `nextra/compile`                       |
| VitePress  | [collect.mjs](./vitepress/collect.mjs), actual configured Markdown renderer |
| Eleventy   | [collect.mjs](./eleventy/collect.mjs), the renderer shared with the site    |
| Export     | Collection is part of `cudoc-export build`                                  |
| RAG        | `cudoc collect` with [cudoc.config.mjs](./rag/cudoc.config.mjs), no host    |

Every collector calls `collectDocuments` from `@cudoment/cudoc/node/watch`, which writes the library and the prepared embeds in one publication, so a failed collection leaves the previous pair in place. Collection must finish before a host attempts to render an embed.

Every example also reads [`fixtures/cudoc-options.mjs`](./fixtures/cudoc-options.mjs), VitePress and Eleventy through their `markdown.mjs`, which exists only in this repository so that every example is given the same options. To set up a site of your own, follow the [host guide](../docs/README.md#set-up-your-site), which shows every file it needs.

When adapting a collector, match syntax, plugins and routes to the rendering configuration and change `compilerId` after relevant changes. The Docusaurus and Nextra collectors keep their document options in one `documentOptions` object that they give both to `collectDocuments` and to the host's remark plugins. Internal Docusaurus processor imports are version-specific.

## Export HTML from a host example

After building a host example, export its collected documents from the repository root. For Docusaurus:

```sh
node packages/cudoc-export/dist/cli.js build examples/docusaurus/docs \
  --library examples/docusaurus/.cudoc/documents --out-dir .cudoc-export-preview \
  --links host --host-url https://docs.example.com/project/ \
  --asset-dir examples/docusaurus/static
```

The existing host build and library stay unchanged. Use `--links relative` for local navigation or `--links none` to remove all hyperlinks. Adjust source and library paths for the other examples; Nextra uses `content`, and the Eleventy example needs no `--asset-dir`. Remove the generated preview directory when finished. See the [export guide](../docs/export.md) for deployment routes, shared assets and configuration.

## Verify integrations

Every check is a test. `npm test` runs four tiers, and a tier whose
prerequisite is missing reports skipped cases with the command that satisfies
it, so a fresh clone still finishes with a meaningful result. With
`CUDOC_STRICT=1` set, any skipped case fails the run instead.

| Tier                                          | Needs              | Command                 | What it asserts                                                                                                                                                |
| --------------------------------------------- | ------------------ | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/*/__tests__/`                       | nothing            | `npm run test:run`      | Each package's own contract, against its source                                                                                                                |
| [`tests/integration/`](../tests/integration/) | examples installed | `npm run test:examples` | The shared fixtures compiled by each example's own compiler: syntax, native syntax, cross-host parity and the whole embed and export pipeline                  |
| [`tests/built/`](../tests/built/)             | examples built     | `npm run test:built`    | The built pages themselves: the portable document on all six hosts, the library export under each link policy, and the MDX showcase across the three MDX hosts |
| [`tests/demos/`](../tests/demos/)             | demos built        | `npm run test:demos`    | The host demos as each host builds them, read back and opened in a browser                                                                                     |

```sh
npm ci
npm run build
npm test
```

The integration tier needs no site build, so it is the fastest way to catch a
syntax, normalization or embedding regression:

```sh
npm run test:examples
```

Its fixtures are [showcase.md](../tests/fixtures/showcase.md), which carries
every configurable feature in portable form, and its embed source
[reference.md](../tests/fixtures/reference.md). Native host syntax cannot live
in a shared fixture because each host spells it differently, so
[native.test.ts](../tests/integration/native.test.ts) composes that half per
host.

The tiers are described in [`tests/README.md`](../tests/README.md). Seven
further checks live in [`tests/scripts/`](../tests/scripts/README.md)
rather than in the runner: two of them rewrite a fixture that every example
shares, and the third packs and installs every package. The fourth follows each host guide in a new project, and the fifth sets each host's starter up with `cudoc init` and runs its development loop. The sixth builds the StackBlitz starters, and the seventh rebuilds the committed export showcase and compares
it with the committed copy. Run
them in sequence, or run everything at once:

```sh
npm run test:scripts
npm run test:all
```

For source or API changes, run `npm run test:examples` first, then `npm test`
once the examples are built, and keep the
[API reference](../docs/api-reference/README.md) up to date. A documentation-only
change does not require rebuilding every host.

The three MDX examples also contain a component-based `showcase.mdx` fixture and a direct-AST consumer for lower-level API coverage. These are implementation fixtures, not required authoring setup. They are covered by [mdx-showcase.test.ts](../tests/built/mdx-showcase.test.ts) in the built tier and by `tests/scripts/rebuild-mdx.mjs`.
