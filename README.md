# cudoc

[![CI](https://img.shields.io/github/actions/workflow/status/cudoment/cudoc/ci.yml?branch=main&label=CI&logo=githubactions&logoColor=white)](https://github.com/cudoment/cudoc/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@cudoment/cudoc?logo=npm)](https://www.npmjs.com/package/@cudoment/cudoc)
[![npm downloads](https://img.shields.io/npm/dm/@cudoment/cudoc)](https://www.npmjs.com/package/@cudoment/cudoc)
[![Node.js](https://img.shields.io/node/v/@cudoment/cudoc?logo=nodedotjs&logoColor=white)](./docs/README.md#supported-versions)
[![License](https://img.shields.io/npm/l/@cudoment/cudoc)](./LICENSE)
[![Hosts](https://img.shields.io/badge/hosts-Next.js%2C%20Docusaurus%2C%20Nextra%2C%20VitePress%2C%20Eleventy%2C%20Starlight-blue)](#pick-your-site-generator)
[![Export](https://img.shields.io/badge/export-HTML%2C%20PDF%2C%20Word-blue)](./docs/export.md)

**English** | [한국어](./README.ko.md)

**Write each fact once in Markdown. Reuse its source section wherever readers need it.**

cudoc adds syntax extensions, document embedding and export to the Markdown documentation and the site generator you already use. Authors keep writing Markdown, with no component to import, and every reader below gets the same source:

| Reader                                 | The problem                                                                                                     | What cudoc gives it                                                                                                      | Start                                                                        |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| A team building a retrieval index      | A copied sentence becomes several chunks, and a pasted copy can tie with or outrank the page that owns the fact | A dataset where an embed stays a pointer to its source section, and an example that splits it into one chunk per section | [Retrieval tutorials](./docs/rag.md)                                         |
| A team whose docs a coding agent edits | A renamed heading breaks links and embeds in pages the agent never opened                                       | Every broken reference in one JSON run after each collection, with a checklist for `AGENTS.md`                           | [For coding agents](./docs/check.md#for-coding-agents)                       |
| A team that hands over Word and PDF    | The site is edited, and the deliverable is edited again by hand                                                 | A bound PDF and an editable Word file from the collection the site already uses                                          | [One source, a site and a deliverable](#one-source-a-site-and-a-deliverable) |

**Start where you are:**

- **Try it in the browser.** Edit an embed or a merged cell in the [Playground](https://cudoment.github.io/cudoc/playground/) and see the page and its AST follow.
- **Add it to your site.** Run `npx @cudoment/cudoc init` in your site folder to detect the host and apply the recorded starter setup. It prints the remaining changes for you to make. [Next.js](./docs/next.md) | [Docusaurus](./docs/docusaurus.md) | [Nextra](./docs/nextra.md) | [VitePress](./docs/vitepress.md) | [Eleventy](./docs/eleventy.md) | [Starlight](./docs/starlight.md) | [no generator yet](./docs/export-quickstart.md)

**This README is also a [website](https://cudoment.github.io/cudoc/index.html)**, built by `cudoc-export` from this file and `docs/` with no static site generator: cudoc's documentation, exported by cudoc.

---

## The problem: the same sentence in eleven places

A fact that belongs on several pages gets copied, and the copies drift apart as soon as one of them changes. A rate limit, a required permission, a supported version table: one copy is corrected, and the other ten quietly become wrong.

**cudoc removes the copies.** A fact lives in exactly one document, and every other document points at it:

````md
```cudoc-embed
sources: [reference.md#limits]
```
````

At build time cudoc pulls the real content in. Readers see a complete page, and authors maintain one paragraph.

---

## The second reader: your retrieval pipeline

Duplicated documentation now **poisons your retrieval index** as well as costing you maintenance. Over duplicated docs, a RAG pipeline turns the eleven near-identical copies into chunks: a query retrieves several of them, spends the context window repeating one sentence, and dilutes the relevance score of the chunk that actually answers the question. When a fact is updated in one page and not the others, stale copies compete with the fresh one, and the model has no way to tell which is current.

The [retrieval example](./docs/rag.md#copies-against-embeds) measures it on two documents. Pasted into a second page, one section ties with its source in a search, and one sentence fills two of the three results.

Single-sourcing fixes that at the root. cudoc then gives the machine side four more things:

- **Resolved output, not a pointer.** Embeds are expanded at build time, so the HTML a crawler or retriever reads is whole. Authors maintain a reference, and machines receive the full text.
- **Chunks by meaning, not by character count.** `cudoc dataset` exports compiled documents as AST JSON with a manifest, keeping heading hierarchy, anchors and section boundaries, so a chunk can be a section rather than a window that lands mid-sentence. One config line drops `code` blocks or internal-only components from what you index. → [AST datasets](./docs/dataset.md)
- **A corpus that holds each shared fact once.** An embed stays the `cudoc-embed` block that names its source, so a fact shared through embeds is indexed once, at the document that owns it; the dataset does not look for duplicates, so text copied by hand stays copied. Every section is addressable as `document#anchor`, so a tool can answer "what is the rate limit?" with one section and cite the anchor it came from. → [Retrieval tutorials](./docs/rag.md)
- **Source a model can read.** Authors never import or register a component, so the `.md` file a model ingests is the same text a person reads: no JSX to strip, no runtime state that only exists after a render.

---

## The third reader: a coding agent

An agent that edits documents needs to know what it broke, in a form it can read. After a collection succeeds, `cudoc check --config cudoc.config.mjs --format json` reports every broken link, anchor, image and embed in one run, each with its file and line. A collection that fails, such as on an embed whose source is gone, names its error first, and a check would then read the previous library. → [Reference checking](./docs/check.md)

On eligible sites, `npx @cudoment/cudoc init --agents` writes the steps into `AGENTS.md` at the site root. Use `--agents CLAUDE.md` to name a different top-level Markdown file. Add the steps by hand when init cannot confirm the collection and publishing paths. → [For coding agents](./docs/check.md#for-coding-agents)

A recorded run goes from a wrong suggestion to a check that exits 0. `cudoc lsp` runs the same check in an editor on every save and offers likely corrections as quick fixes. → [Recorded run](./docs/check.md#one-pass-from-a-broken-anchor-to-exit-0)

---

## One source, a site and a deliverable

A team that hands over Word and PDF files keeps writing Markdown, and the deliverable comes out of the same build as the site. `cudoc-export` turns the collected documents into HTML, PDF and Word with one set of design tokens. The paginated files share a cover, a contents page, running headers and page numbers, and each embed is resolved as on the site.

| You hand over         | It comes from                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------- |
| A website             | [The handbook as a site](./examples/export/showcase-output/index.html), in two languages |
| A bound PDF           | [The same handbook as a PDF](./examples/export/showcase-output/northlight-handbook.pdf)  |
| An editable Word file | [The same handbook as Word](./examples/export/showcase-output/northlight-handbook.docx)  |

With no site generator, two commands start from an empty folder, and a third adds PDF and Word. With a site, the export reads the library the site's own collection wrote. → [Export quickstart](./docs/export-quickstart.md), [Export alongside an existing site](./docs/export.md#export-alongside-an-existing-site)

---

## Pick your site generator

Each guide is a numbered walkthrough (install, configure, wire up collection, build). Every step is a copy-pasteable command or file, so you can work through one yourself or hand it to a coding agent and have it set the project up for you.

| Your site            | Guide                                              | Demo                                                                      | Install                                         |
| -------------------- | -------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------- |
| **Next.js**          | [Set up Next.js →](./docs/next.md)                 | [Built by Next.js](https://cudoment.github.io/cudoc/demos/next/)          | `@cudoment/cudoc cudoc-remark`                  |
| **Docusaurus**       | [Set up Docusaurus →](./docs/docusaurus.md)        | [Built by Docusaurus](https://cudoment.github.io/cudoc/demos/docusaurus/) | `@cudoment/cudoc cudoc-remark cudoc-docusaurus` |
| **Nextra**           | [Set up Nextra →](./docs/nextra.md)                | [Built by Nextra](https://cudoment.github.io/cudoc/demos/nextra/)         | `@cudoment/cudoc cudoc-remark cudoc-nextra`     |
| **VitePress**        | [Set up VitePress →](./docs/vitepress.md)          | [Built by VitePress](https://cudoment.github.io/cudoc/demos/vitepress/)   | `@cudoment/cudoc cudoc-vitepress`               |
| **Eleventy**         | [Set up Eleventy →](./docs/eleventy.md)            | [Built by Eleventy](https://cudoment.github.io/cudoc/demos/eleventy/)     | `@cudoment/cudoc cudoc-eleventy`                |
| **Starlight**        | [Set up Starlight →](./docs/starlight.md)          | [Built by Starlight](https://cudoment.github.io/cudoc/demos/starlight/)   | `@cudoment/cudoc cudoc-starlight`               |
| **No generator yet** | [Export quickstart →](./docs/export-quickstart.md) | [This README as a site](https://cudoment.github.io/cudoc/index.html)      | `@cudoment/cudoc cudoc-export`                  |

The core package is `@cudoment/cudoc`, scoped because the name `cudoc` was already taken on npm. Adapters and the exporter keep their existing `cudoc-*` names, and `init` prints the install command for your host.

Run `npx @cudoment/cudoc init` in a site folder to set up its starter. It writes missing guide files and updates development and build scripts that match the recorded starter values. For custom scripts, it prints complete examples to adapt.

It writes new examples to `cudoc-example/` under the collection root. It prints the example documents for manual placement when `cudoc.config.mjs` differs from the generated file. Use `--dry-run` to see the install command, host configuration and planned writes. → [CLI](./docs/api-reference/node.md#cli)

Each host demo is a site that host built with cudoc, and [Host demos](./docs/README.md#host-demos) says what each one shows. With no generator yet, the last row starts from an empty directory: two commands and two documents give you a complete site. → [Export quickstart](./docs/export-quickstart.md)

The install column lists cudoc's own packages, and a guide's first step installs anything else its host needs. Every package is ESM and needs Node.js 22 or later. [Supported versions](./docs/README.md#supported-versions) lists the host releases every change is tested against, and gives the details of what each host asks of your setup:

- **Docusaurus.** Collection runs Docusaurus's own MDX processor from `@docusaurus/mdx-loader/lib/processor.js`, an internal module rather than a public API, so re-check it when you upgrade Docusaurus.
- **Nextra.** The site builds and serves with webpack rather than Turbopack, which cannot carry the plugin functions the adapter hands Nextra; on Next.js 16 that takes `--webpack`. Nextra 4.6.1, the release npm installs today, builds nothing beside zod 4.4 or later with or without cudoc, so the guide has you stay on 4.6.0; pinning zod below 4.4 also builds 4.6.1.
- **VitePress and Eleventy.** The plugin holds the library it loaded at startup, so restart the development server after collecting again.
- **VitePress.** VitePress 1 runs Vite 5, whose development server has published advisories no Vite 5 release fixes; they do not reach the built site.

Every host takes `.md`, and the three MDX hosts also take `.mdx`, decided per file by its extension. Every cudoc feature works in both; only on Nextra are a code title and named tab components drawn differently in `.md`. → [Choosing `.md` or `.mdx`](./docs/README.md#choosing-md-or-mdx)

HTML, PDF and Word export works beside every host, reusing the same collected documents, so it is not a seventh choice you make instead of the others. → [One source, a site and a deliverable](#one-source-a-site-and-a-deliverable)

---

## "Can't I just import a shared component?"

You can, and it removes the copies too, but an import and an embed produce different things. Every MDX host lets you write a partial and import it, and the markdown-it hosts have include directives that do the same.

An import is a **reference that stays a reference**: the page holds a component node, and the text appears only once the host renders it with that component registered.

```mdx
import Limits from "./_limits.mdx"

<Limits />
```

An embed is **resolved before anything renders**: at build time cudoc replaces the block with the real headings, paragraphs and tables from the source document, as ordinary document nodes.

````md
```cudoc-embed
sources: [reference.md#limits]
```
````

That single difference decides the rest:

|                               | Shared component                                                                                       | `cudoc-embed`                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Unit of reuse                 | a whole file; VitePress can also include lines or a region marked in the file                          | any section of a real page, by anchor, title or depth, with nothing marked |
| Where the fact lives          | a partial with no URL, no anchor, no place in the nav; a VitePress region is marked inside a page      | a published document readers can link to                                   |
| Authoring                     | `.mdx`, plus an import line on every page that uses it                                                 | plain `.md`, nothing to import or register                                 |
| Across hosts                  | each host spells it differently                                                                        | the same block on all seven                                                |
| Adapting a copy               | add props, or fork the partial                                                                         | `replace` rewords this copy; the source is untouched                       |
| Derived views                 | include only                                                                                           | `render: { type: table }` builds a summary of headings                     |
| Checking                      | a missing import fails the build, one at a time; a missing VitePress include or region passes silently | `cudoc check` reports every broken source and anchor in one pass           |
| What a non-host consumer gets | a component name it cannot render                                                                      | the text                                                                   |

### Reuse should not force you to fragment your documents

cudoc leaves the document whole: `reference.md` stays a page with a URL, `#limits` stays an anchor someone can link to, and the reuse is written where it happens. You do not predict the reuse boundary before you need it, and you do not restructure anything when it changes.

A partial makes the unit of reuse equal to the unit of file. To share one section, you cut it out into `_limits.mdx` and import it back into the page it came from; after a few rounds the canonical text lives in fragments no reader opens, and the real pages become assembly manifests.

### And the copy is real text

cudoc's resolved output is the actual content, so every destination receives the same complete document. A component node is opaque to anything that is not the host: HTML export, an AST dataset, a retriever reading your corpus. → [Document embedding](./docs/embedding.md)

---

## What you get

A site takes up the three features in this order: syntax extensions within the pages you have, document embedding between those pages, and export of the same documents to other formats.

### Markdown that does more, without components

Authors never import or register a React component; the page stays Markdown.

```md
## Requirements (#requirements) (@New)

> [!NOTE] Before you start
> Prepare your account and access token.

| Item   | What you need                                        |
| ------ | ---------------------------------------------------- |
| Access | - Account<br />-- Verified email<br />- Access token |
```

The extensions are explicit heading anchors, badges, callouts with real titles, nested lists inside table cells, merged cells, table notes, titled code blocks with highlighted lines, tabs, shared variables and shared link definitions. Each feature your host also spells its own way accepts cudoc syntax, your host's native syntax, or both, so you can adopt cudoc without rewriting a single existing page. A feature you do not use can be turned off, and its syntax stays the text it is written as. → [Markdown syntax](./docs/syntax.md)

### Embedding that selects, not just includes

An embed names a whole document, one section or a folder, and can summarize, outline or reword what it brings in.

| You want                               | You write                                             |
| -------------------------------------- | ----------------------------------------------------- |
| A whole document                       | `sources: [reference.md]`                             |
| One section and its children           | `sources: [reference.md#limits]`                      |
| A section without its children         | `includeChildren: false`                              |
| A summary table of headings            | `select: { depth: 2 }` with `render: { type: table }` |
| A folding tree of a folder's documents | `sources: [guides/]` with `render: { type: tree }`    |
| The same content, worded for this page | `replace: [{ find: "...", replace: "..." }]`          |

The source document never changes. → [Document embedding](./docs/embedding.md)

### Edit the source, and every copy follows while you write

`cudoc collect --watch` beside your dev server collects a saved document again in the time it takes to compile that one file. On Next.js, Docusaurus, Nextra and Starlight, `cudoc dev` runs it and the dev server as one command; on VitePress and Eleventy, `cudoc dev --restart` also restarts the server after each collection. Only the documents whose text changed are compiled, only the embeds that read one of them are resolved again, and everything else is reused.

```sh
cudoc collect --watch --config cudoc.config.mjs
```

On the MDX hosts the loader you registered tells the dev server that the pages embedding it changed, so the copy in the browser updates without a restart. A document that fails to compile is a message in the terminal while the last good result stays in place. VitePress and Eleventy load the library when their configuration is evaluated, so there the dev server is restarted after the change. → [Collection setup](./docs/embedding.md#set-up-collection), [Watching](./docs/api-reference/node.md#watching)

### One set of documents, three destinations

Your site, HTML to hand over and a machine-readable AST corpus all come from the same Markdown, resolved the same way.

| Output             | Command              | Use it for                                                              |
| ------------------ | -------------------- | ----------------------------------------------------------------------- |
| Your existing site | your normal build    | production docs, for people                                             |
| HTML export        | `cudoc-export build` | offline handoff, one-file attachments, review rounds, static deployment |
| AST dataset        | `cudoc dataset`      | RAG pipelines, search indexes, MCP servers, agent context               |

HTML export writes a site, single pages that carry their own styles and pictures, or pages that collect review notes. Hyperlinks follow one of three policies: links to local files, links to deployed URLs, or no links at all. So the same content works browsed from disk, attached to a message or published.

Complete samples are committed with the repository. A six-document API handbook is exported from [one configuration](./examples/export/showcase.config.mjs) into a site in two languages, per-document files and a bound volume with a cover and a contents page. It is exported from three more configurations into [single pages](./examples/export/standalone-output/getting-started.html), [a page to review](./examples/export/annotate-output/getting-started.html) and [a hosted review](./examples/export/review-output/). Open [the PDF](./examples/export/showcase-output/northlight-handbook.pdf) or [the Word file](./examples/export/showcase-output/northlight-handbook.docx) directly, browse [the site](./examples/export/showcase-output/index.html) on the documentation site or from a clone, and compare them with the [sources](./examples/export/showcase/) that produced them. → [Complete examples](./docs/export.md#complete-examples)

---

## Reference

Guides teach the workflow, and the reference is where signatures, defaults and contracts live.

| Looking for                                                    | Go to                                               |
| -------------------------------------------------------------- | --------------------------------------------------- |
| Syntax modes, callout types, native forms, column layouts      | [Markdown syntax](./docs/syntax.md)                 |
| Collection setup, selection, replacement, refresh rules        | [Document embedding](./docs/embedding.md)           |
| HTML modes, site structure, link policies, PDF and Word        | [Export](./docs/export.md)                          |
| Broken links, anchors, images and embeds across a document set | [Reference checking](./docs/check.md)               |
| Projection options, manifest format, consumer contract         | [AST datasets](./docs/dataset.md)                   |
| Imports, signatures, option defaults, AST metadata, internals  | [API reference](./docs/api-reference/README.md)     |
| Which package does what, and what each one exports             | [Packages](./docs/api-reference/README.md#packages) |
| A real site you can run                                        | [Runnable examples](./examples/README.md)           |

---

## Contributing

A clone builds and tests with three commands:

```sh
npm ci
npm run build
npm test
```

`npm test` runs four tiers: package unit tests, the shared fixtures compiled by each example's real compiler, assertions on built example sites, and the host demos in a browser. A tier whose prerequisite is missing skips with the command that satisfies it, and `CUDOC_STRICT=1` turns any skip into a failure. See [`tests/README.md`](./tests/README.md).

Host examples install separately with their own lockfiles. Update the affected guide and API reference in the same change as any API or workflow change. [CONTRIBUTING.md](./CONTRIBUTING.md) covers reporting a problem, making a change and writing a page.

## Release notes

What changed in each version is in the [release notes](./docs/release-notes.md).

## License

cudoc is released under the [MIT License](./LICENSE).
