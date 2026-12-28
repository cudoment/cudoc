# cudoc

[![CI](https://img.shields.io/github/actions/workflow/status/cudoment/cudoc/ci.yml?branch=main&label=CI&logo=githubactions&logoColor=white)](https://github.com/cudoment/cudoc/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@cudoment/cudoc?logo=npm)](https://www.npmjs.com/package/@cudoment/cudoc)
[![npm downloads](https://img.shields.io/npm/dm/@cudoment/cudoc)](https://www.npmjs.com/package/@cudoment/cudoc)
[![Node.js](https://img.shields.io/node/v/@cudoment/cudoc?logo=nodedotjs&logoColor=white)](./docs/README.md#supported-versions)
[![License](https://img.shields.io/npm/l/@cudoment/cudoc)](./LICENSE)
[![Hosts](https://img.shields.io/badge/hosts-Next.js%2C%20Docusaurus%2C%20Nextra%2C%20VitePress%2C%20Eleventy%2C%20Starlight-blue)](#pick-your-site-generator)
[![Export](https://img.shields.io/badge/export-HTML%2C%20PDF%2C%20Word-blue)](./docs/export.md)

**English** | [한국어](./README.ko.md)

**Write a section once in Markdown, reuse it on every page that needs it, and let the build catch what breaks.**

cudoc works inside the site generator you already use. An embed names a section of another document, and the build puts that section's real text in its place:

````md
```cudoc-embed
sources: [reference.md#limits]
```
````

- **Reuse without copies.** Correct `reference.md` and every page that embeds `#limits` follows.
- **Nothing to import.** Authors write plain `.md`; there is no component to register.
- **Breakage is reported.** Rename a heading, and `cudoc check` lists each link and embed that pointed at it, with its file and line.

## Try it

The [Playground](https://cudoment.github.io/cudoc/playground/) runs in your browser: edit an embed or a merged cell and watch the page change.

To add cudoc to a site, run this in its folder:

```sh
npx @cudoment/cudoc init
```

`init` detects the site generator, writes the missing setup files and prints the rest for you to do, starting with the install command. Add `--dry-run` to see the changes first. → [CLI](./docs/api-reference/node.md#cli)

## Pick your site generator

Each guide goes from installation to a first build with files you can copy, and each demo is a site that generator built.

| Your site      | Supported     | Guide                                            | Demo                                                       | Packages                                        |
| -------------- | ------------- | ------------------------------------------------ | ---------------------------------------------------------- | ----------------------------------------------- |
| **Next.js**    | 16.4+         | [Set up Next.js](./docs/next.md)                 | [Demo](https://cudoment.github.io/cudoc/demos/next/)       | `@cudoment/cudoc cudoc-remark`                  |
| **Docusaurus** | 3.10+         | [Set up Docusaurus](./docs/docusaurus.md)        | [Demo](https://cudoment.github.io/cudoc/demos/docusaurus/) | `@cudoment/cudoc cudoc-remark cudoc-docusaurus` |
| **Nextra**     | 4.6.0         | [Set up Nextra](./docs/nextra.md)                | [Demo](https://cudoment.github.io/cudoc/demos/nextra/)     | `@cudoment/cudoc cudoc-remark cudoc-nextra`     |
| **VitePress**  | 1.6.4+, not 2 | [Set up VitePress](./docs/vitepress.md)          | [Demo](https://cudoment.github.io/cudoc/demos/vitepress/)  | `@cudoment/cudoc cudoc-vitepress`               |
| **Eleventy**   | 3.1+          | [Set up Eleventy](./docs/eleventy.md)            | [Demo](https://cudoment.github.io/cudoc/demos/eleventy/)   | `@cudoment/cudoc cudoc-eleventy`                |
| **Starlight**  | 0.43, Astro 7 | [Set up Starlight](./docs/starlight.md)          | [Demo](https://cudoment.github.io/cudoc/demos/starlight/)  | `@cudoment/cudoc cudoc-starlight`               |
| **None yet**   | Node.js 22+   | [Export quickstart](./docs/export-quickstart.md) | [This README](https://cudoment.github.io/cudoc/index.html) | `@cudoment/cudoc cudoc-export`                  |

VitePress 2 is still an alpha and is not supported yet; `npm install vitepress` installs version 1. Nextra builds with webpack. Every package is ESM and needs Node.js 22 or later. → [Supported versions](./docs/README.md#supported-versions)

## What you get

cudoc has three features, and you can start with any one of them.

### Embeds that select

An embed takes a whole document, one section or a folder, and can summarize or reword what it brings in.

| You want                      | You write                                             |
| ----------------------------- | ----------------------------------------------------- |
| One section and its children  | `sources: [reference.md#limits]`                      |
| A summary table of headings   | `select: { depth: 2 }` with `render: { type: table }` |
| A folding tree of a folder    | `sources: [guides/]` with `render: { type: tree }`    |
| Other words on this page only | `replace: [{ find: "...", replace: "..." }]`          |

The source document never changes, and the result is ordinary document content rather than a component. → [Document embedding](./docs/embedding.md), [Embed or shared component](./docs/embedding.md#embed-or-shared-component)

### More from Markdown

The syntax adds heading anchors, badges, titled callouts, lists and merged cells in tables, table notes, titled code blocks, tabs and variables:

```md
## Requirements (#requirements) (@New)

> [!NOTE] Before you start
> Prepare your account and access token.
```

Existing pages stay as they are: each feature can also read your generator's own syntax, or be turned off. → [Markdown syntax](./docs/syntax.md)

### One source, a site and a deliverable

`cudoc-export` turns the same documents into HTML, a bound PDF and an editable Word file. The PDF and Word files carry a cover, contents and page numbers.

One sample handbook is committed in each format: [site](./examples/export/showcase-output/index.html), [PDF](./examples/export/showcase-output/northlight-handbook.pdf) and [Word](./examples/export/showcase-output/northlight-handbook.docx). → [Export](./docs/export.md)

## For search and coding agents

Tools that read your documents get the same single source.

- **Search and RAG.** `cudoc dataset` writes the compiled documents as JSON, and an example splits them into one chunk per section. An embed stays a pointer to its source, so a shared section is indexed once. → [Retrieval tutorials](./docs/rag.md)
- **Coding agents.** `cudoc check --format json` reports every broken reference in one run, and `init --agents` writes the steps into `AGENTS.md`. → [For coding agents](./docs/check.md#for-coding-agents)
- **VS Code.** The cudoc extension shows the same problems when you save and offers fixes. → [In VS Code](./docs/check.md#in-vs-code)

## Documentation

If your site already runs cudoc and you only write its pages, two guides are enough: [Markdown syntax](./docs/syntax.md) and [Document embedding](./docs/embedding.md).

This README and the guides are also a [website](https://cudoment.github.io/cudoc/index.html), exported by cudoc itself.

| Looking for                                  | Go to                                           |
| -------------------------------------------- | ----------------------------------------------- |
| Every guide, by task                         | [Guides](./docs/README.md)                      |
| Links, anchors, images and embeds that break | [Reference checking](./docs/check.md)           |
| Signatures, defaults and packages            | [API reference](./docs/api-reference/README.md) |
| Sites you can run                            | [Examples](./examples/README.md)                |
| What changed in each version                 | [Release notes](./docs/release-notes.md)        |

## Contributing

Bug reports and changes are welcome; [CONTRIBUTING.md](./CONTRIBUTING.md) explains how to report a problem, build the repository and run its tests.

## License

cudoc is released under the [MIT License](./LICENSE).
