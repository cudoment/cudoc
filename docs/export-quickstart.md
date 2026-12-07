# Export quickstart

**English** | [한국어](./export-quickstart.ko.md) | [All guides](./README.md)

Turn a folder of Markdown, new or from MkDocs, Hugo or any other tool, into an HTML site, PDF and Word with one command.

You need Node.js 22 or later and npm: no site generator, no framework and no config file. The first section starts from an empty directory; the last runs the same command on a folder you already have.

## Start from an empty directory

Two commands and two documents give you a complete site. Install the two packages:

```sh
npm install @cudoment/cudoc cudoc-export
```

Write two documents. `docs/reference.md` holds the facts:

```md
# Reference

## Limits (#limits)

The limit is 100 requests per minute.

## Authentication (#authentication)

Send an access token with each request.
```

`docs/index.md` reuses them instead of repeating them:

````md
# Product guide

> [!NOTE] About this guide
> The table below is generated from the reference document.

```cudoc-embed
sources: [reference.md]
select: { depth: 2 }
render: { type: table }
```
````

Build:

```sh
npx cudoc-export build docs --out-dir site
```

`site/index.html` is a styled site with navigation, a heading table of contents and a summary table whose rows link into `reference.html`. The builder collected the documents, resolved the embed and wrote HTML, styles and local assets. Edit a document, run the command again, and every page that references it updates with it.

Share the whole `site/` directory or deploy it to any static host: nothing in the output needs a server, a bundler or a CDN, so it opens from `file://` as readily as from a URL.

## Add PDF and Word

PDF is printed by a headless browser, which cudoc-export installs once:

```sh
npx cudoc-export install-browser
npx cudoc-export build docs --out-dir site --format html --format pdf --format docx
```

`site/` now holds `index.pdf` and `index.docx` beside each page, from the same documents and design tokens as the site. npm 12 and later skip a dependency's install scripts, which is why the browser is installed by its own command. → [PDF and Word](./export.md#pdf-and-word)

## Export the folder you already have

Point the same command at the folder your current tool reads, `docs/` for MkDocs or `content/` for Hugo:

```sh
npx cudoc-export build docs --out-dir site --format html --format pdf --format docx
```

Standard Markdown renders as written: headings, lists, tables, code, images and links between the files. cudoc reads its own extensions on top, so a page can take a callout or an embed the moment you add one.

A link or an image whose target is not in the folder keeps its text, or its alternative text, and the command lists each one on standard error. Add `--missing-targets error` to stop at the first one instead. → [Export links and assets](./api-reference/adapters.md#export-links-and-assets)

A tool's own syntax that is not Markdown stays on the page as text. On 2026-12-03 each tool's own documentation exported in full, with these left as text:

| Folder                            | Exported                                                                                  | Left as text                                                        |
| --------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| MkDocs Material, `docs/`          | HTML, PDF and Word; 6 images outside `docs/` kept as their alternative text               | `!!!` and `???` admonitions on 35 pages, `=== "…"` tabs on 39 pages |
| Hugo documentation, `content/en/` | HTML; 1,173 links a Hugo render hook resolves, such as glossary links `(g)`, kept as text | shortcodes such as `{{% include %}}` on 478 pages                   |

Rewrite those as cudoc's callouts, tabs and embeds where you want them drawn. → [Markdown syntax](./syntax.md)

Without a navigation file the site lists every document by folder. A `navigation` list orders and titles them. → [The navigation](./export.md#the-navigation)

## Next

Continue with the export guide for the rest of what one build writes:

- [Three kinds of HTML](./export.md#three-kinds-of-html): a site, single self-contained pages, review pages
- [Complete examples](./export.md#complete-examples): a handbook exported four ways, with its PDF and Word
- [Configure the site](./export.md#configure-the-site): navigation, languages, look
