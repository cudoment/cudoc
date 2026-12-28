# Release notes

**English** | [한국어](./release-notes.ko.md) | [All guides](./README.md)

This page lists each version's changes, newest first. All nine packages share one version; [Supported versions](./README.md#supported-versions) says what each kind of release may change.

## 1.10.2

This version fixes defects, and adds no option or syntax.

- Fixed: a link in an embedded section reaches a document whose file name the address percent-encodes, one with a space, or on Eleventy one in Korean. It pointed at the file. → [Document embedding](./embedding.md)
- Fixed: `exclude: [index.md]` on a `navigation` folder leaves that page out. It was published as the folder's page. → [Export](./export.md)
- Fixed: on Docusaurus, a table row for a whole document takes the page's title, not its first section's.
- Fixed: in Word, the first of two definitions with one label is used, as in HTML.
- Fixed: the review report finds a quote with `_`, `[` or another markup character in code, and a table row with several cells. → [Annotations](./api-reference/adapters.md#annotations)
- Fixed: when several embeds fail, each says why, in the command and in the editor, for a replacement that does not compile, a regular expression or an extractor's source.
- Fixed: in a list inside a table cell, an item keeps what it opens with. `- > 100MB` lost its sign, and `- 2024. ` before code stopped the build. → [Lists inside table cells](./syntax.md#lists-inside-table-cells)
- Fixed: on VitePress and Eleventy, a table cell that escapes a pipe, such as `` - `a \| b` ``, makes its list. Everywhere, a list ending in `\|` keeps the pipe.
- Fixed: a footnote and a reference link work in a list inside a table cell. They stayed as written, and the footnote was lost.
- Fixed: a callout in a file with Windows line endings keeps its default title, such as NOTE, which was blank on every host but VitePress and Eleventy.
- Fixed: `(@scope/pkg)` in a `<code>`, `<kbd>` or `<a>` element is no longer a badge.
- Fixed: in MDX, a table cell whose list a `<br />` inside an element divides is left as written instead of stopping the build.
- Fixed: one note longer than 10,240 characters, or on a block with a very long id, no longer makes every stored note of a review page unreadable.
- Fixed: a PDF or a print page made from a Docusaurus library shows the page title, which Docusaurus wraps in a `<header>`. An authored `<header>` was hidden the same way, and stuck to the top of the site page.
- Fixed: `private` and `exclude` match a folder whose Korean or accented name macOS keeps decomposed. The documents in it were collected as public.
- Fixed: on Docusaurus, a page that has an embed and a `{#id}` heading, a `:::note Title` or a byte order mark builds. It failed as stale. A copy still shows `:::note Title` as text, and collection still refuses `{#id}` in `.mdx`. → [Docusaurus specifics](./docusaurus.md#docusaurus-specifics)
- Fixed: on Starlight, links and embeds name the address Astro serves, `/faq/` for `FAQ.md` and `/v12/` for `v1.2/`, and a heading such as `Styling :hover` keeps its id `styling-hover`.
- Fixed: on Eleventy, a page whose file name starts with a date, `2026-12-01-release.md`, shows its embeds.
- Fixed: an embed or a link finds a document whose Korean or accented file name macOS keeps decomposed.
- Fixed: a file that starts with a byte order mark reads `\(=name)` and `replace` as any other, and `find` over several lines works in a file with Windows line endings.
- Fixed: `cudoc check` no longer takes a link to `Dockerfile` for `dockerfile.md` in other letter case.
- Fixed: `cudoc dataset` includes the documents `meta.md` and `manifest.md`.
- Fixed: an exported VitePress block such as `ts:line-numbers` keeps its colours.
- Fixed: in the bound volume, a link to `guide-advanced.md` no longer lands on the heading "Advanced" of `guide.md`.
- Fixed: Word writes the caption of a table written as HTML in MDX, and an element alone on its line as text, not as a quote.
- Fixed: a page with an embed whose last code block is not closed no longer shows cudoc's own marker on Next.js.
- Fixed: a link to a document with `%` in its name is escaped.
- Fixed: a table header such as `constructor` takes no width from `tableColumnWidths`.
- Fixed: under an asynchronous compiler, a replacement that does not compile names its document.
- Fixed: `constructor.md` and other names every JavaScript object has are collected.
- Fixed: two tabs of one review page keep each other's notes and follow a deletion, and a page refuses a note past the 500 it can read back.
- Fixed: the review report puts a document or heading name that is not an id in a fence.
- Fixed: an inline SVG keeps its arrowheads and gradients in an embedded copy, a bound volume and its PDF.
- Fixed: on VitePress, a copy and an export of a section with a `<<<` snippet import hold the file's code. The block was empty. → [VitePress specifics](./vitepress.md#vitepress-specifics)
- Fixed: in VS Code, two cudoc sites in one workspace no longer start each other's checks without end.
- Fixed: `cudoc check` with a configuration that sets only `outDir` checks the library. It failed asking for `sourceRoot`.
- Fixed: `routes`, the `documents` and `scopes` of a dataset, and the editor's diagnostics and Open Translation find a document whose Korean or accented file name macOS keeps decomposed.
- Fixed: a file that starts with a byte order mark has its callouts checked, and its findings on the right line.
- Fixed: in a copy of a section in MDX, an HTML element keeps `aria-labelledby`, `htmlFor` and the like pointing inside the copy.
- Fixed: text such as `<draft>` in a PDF `header` or `footer` is printed. It vanished, though Word showed it.
- Fixed: on Eleventy, a document with its folder's name, `api/api.md`, has the route `/api/`, where Eleventy serves it.
- Fixed: a collection stopped in a container no longer blocks the next one when both have the same process id.
- Fixed: a JSON configuration may start with a byte order mark, and a missing configuration file is named without a stack. `cudoc-export build --help` prints the usage.
- The Eleventy example and demo are tested on Eleventy 3.2.0, which clears the published advisories in its dependencies. Eleventy 3.1 stays supported.
- Changed: the packages no longer carry source maps, which pointed at files they do not include.
- Changed: the Homepage link of each package on npm opens the documentation site, at the host's guide for a host package.

A `navigation` folder with an `exclude` that matches its `index.md`, `*.md` and `*` included, stops publishing that page, and the build fails when no document is left. Set the folder's `page` to `index.md` to keep it.

`Index.md` and `Volume.md` are refused, as `volume.md` is, since a disk that ignores case writes a generated file over them. Rename the document, or for the volume set `volume.fileName`.

In a cell with a list, a `>`, `#` or number that opens a line now shows. Remove one that was hidden and not meant.

## 1.10.1

This version fixes defects, and adds no option or syntax.

- Fixed: a note on a block or a selection longer than 2,048 characters no longer makes the page drop every stored note at the next load. The quote is cut to that length, and a notes file written earlier with a longer one loads again.
- Fixed: stored notes that cannot be read are reported and set aside, not written over. → [Annotations](./api-reference/adapters.md#annotations)
- Fixed: choosing a note after clearing the stored notes no longer stores them again.
- Fixed: the report finds a note above the first heading as `exact`, not `moved`.
- Fixed: on VitePress and Eleventy, a list whose items hold several paragraphs keeps them apart, as the host alone draws it.
- Fixed: a pipe written `\|` in code reads as `|` in a table cell's list too.
- Fixed: the `summary` column of a heading table leaves out the paragraph's raw HTML tags.
- Fixed: in Word, `<br>` and other raw HTML in a cell of a `.md` table no longer split its text into paragraphs, and `<sub>`, `<sup>` and `<u>` in MDX are no longer bold.
- Fixed: a `>>` cell beside a `^^` cell is reported as `UNEVEN_CELL_SPAN`. → [Merged table cells](./syntax.md#merged-table-cells)
- Fixed: the language server no longer starts one check after another without end, and checks once for each save. A check of a large site takes less time.
- Fixed: a folder opened through a symbolic link shows its issues and opens its translations in the editor.
- Fixed: a document that does not compile, or an embed whose source is gone, is an error on its line in the editor, and the command names the file and the line. On Eleventy a front matter error names the right line.
- Fixed: `cudoc dev` and the language server wait for each other instead of failing when both collect after one save.
- Fixed: `empty-anchor` points at each empty marker and passes over `(#)` in a link's text, `duplicate-anchor` reads `{#id}` only on a host that does, and a suggestion for a link keeps the way the author wrote its path.
- Fixed: a configuration without a default export, and a `cudoc-export` command that fails, say what is wrong without a stack. An option no `cudoc` command has is named on stderr.

VitePress and Eleventy sites with such lists get `<p>` in their items, so check a stylesheet that sets list spacing. The README is shorter, and the comparison of shared components moved to [Document embedding](./embedding.md).

## 1.10.0

An exported site says what its header and footer hold.

- Added: `footer` sets each page's `text` and `links` in place of the site title, or leaves the footer out with `false`. → [Home, header and contents](./export.md#home-header-and-contents)
- Added: `header.links` and `footer.links` take `doc`, the path of one of the site's documents, which every page links to in its own language. A document that is missing or not published stops the build. → [Header and footer](./api-reference/adapters.md#header-and-footer)
- Added: `lastUpdated`, a function, writes the date you give for a document in its footer, and `ui.lastUpdated` holds the words around it.
- Added: `header.slot` leaves an empty place in the header for a control your own script draws.
- Fixed: the theme menu works in the copy a reader saves from a review page.
- Fixed: `cudoc init` recognizes a VitePress site whose folder was typed as `./docs`, and names the scripts that differ when it does not recognize one.
- Fixed: on Eleventy, `cudoc init` also says to link `/cudoc.css` from the layout.
- Fixed: the Docusaurus guide and `cudoc init` pin `postcss-selector-parser` 7.1.8, which fixes [GHSA-67xj-gfww-g738](https://github.com/advisories/GHSA-67xj-gfww-g738). Raise the version in the `overrides` of a site you already set up.

The site options are additions: without them a page's HTML is what 1.9.0 wrote, and the built-in stylesheet gains rules for the new elements. Two exported types change. `UiStrings` has a `lastUpdated` key, so declare an object that sets some of the words as `Partial<UiStrings>`. A header link is a `SiteLink`, whose `url` is `undefined` when it has a `doc`.

## 1.9.0

Notes stay whole, checks read callouts the way hosts do and can fix what they find, and embeds take named presets.

- Changed: on the `docs` profile, one `<Footnote>` is one note whatever paragraphs, lists or `<br />` lines it holds, and each note is drawn through the profile's `Footnote` again. Consecutive notes form a `div.cudoc-notes` group wherever they stand, and a group right after a table also has `cudoc-table-note`. Move note styles to `.cudoc-notes` and `.cudoc-note`. → [Table notes](./syntax.md#table-notes)
- Changed: on every host with `tableNote: "cudoc"` or `"both"`, a table note renders as `div.cudoc-notes.cudoc-table-note > div.cudoc-note > p` where 1.8.0 rendered `div.cudoc-table-note > p`; the `docs` profile draws each note as its `Footnote`, a single paragraph unwrapped. A stored table-note group holds `note` blockquotes rather than paragraphs, every stored tree is rewritten by the first collection after the upgrade, and until then only the check reads a 1.8.0 library's table notes. Update styles that select `.cudoc-table-note > p`, and code that reads the stored tree, to go through `.cudoc-note`.
- Changed: an empty `Footnote` is dropped and reported as `EMPTY_NOTE`.
- Changed: the `docs` host draws headings of depth 2 to 5 with `<Anchor headerLevel id badge>`, the names normalization reads. Provide an `Anchor` component and remove code that moved the heading id into it.
- Changed: `allowedCallouts` reads host callouts inside quotes, list items and VitePress or Eleventy `::: type` containers, so more callouts may be reported. It accepts only a list or `{ exact: [...] }`; any other value fails the check.
- Changed: `forbidden-component` and MDX attribute-address diagnostics point at the opening tag's name and the attribute value, and `disallowed-callout` at the type word, `TIP`, rather than the whole `[!TIP]`. Docusaurus and Nextra report a repeated `(#id)` as `duplicate-anchor`.
- Changed: a rule finding whose position or fix range lies outside the file fails the check with an error naming the rule, rather than being reported.
- Changed: a rule's `visibleText` blanks inline HTML tags and JSX tags with their attributes too, where 1.8.0 blanked only HTML blocks. On VitePress and Eleventy it reads blocks as the host's markdown-it does, so Eleventy no longer takes indented lines for code. A rule that checked text in attribute values or inside tags reads `text` or `tree` instead. → [Your own rules](./check.md#your-own-rules)
- Added: a rule finding may carry `fix`. `cudoc check --fix` writes fixes only into the configured source files, never through a link, and the language server offers them as quick fixes. The one built-in fix respells a `[!type]` callout under `{ exact }`. → [Fixes](./check.md#fixes)
- Changed: set `check.cache: false` for a rule that reads files other than the document it is given. Content-rule findings are now cached in `<outDir>.check-cache.json` by default, so such a rule keeps old results. A rule closing over values outside the configuration file needs a `cacheKey` that changes with them. → [The cache](./check.md#the-cache)
- Added: `embedPresets` names `select`, `render`, `sources` and `replace` once, and a fence calls one with `preset: name`. → [Embedding](./embedding.md)
- Added: an extractor's `version` is optional; its identity hashes the `extract` source and the files in `sources`. Without `version`, a change to the function or to a `sources` file marks its embeds stale.
- Changed: `\(=name)` shows a variable marker as text, defined or not, in code spans, code blocks and raw HTML too: an odd run of backslashes before a marker loses one. In 1.8.0 a marker there was replaced with the backslash kept, `\value`. To keep a backslash before the value write `\\(=name)`, which code shows with both backslashes. → [Variables](./syntax.md#variables)
- Added: `@cudoment/cudoc/node/reader` reads a collected library without loading a compiler. The prepared-embeds errors carry codes, `planPreparedEmbeds` finds a page's blocks before splicing them, and `cudoc-remark/embed` takes `waitForPrepared` for development servers.
- Changed: a Nextra site installs `typescript@6` as a dev dependency, in step 1 of the Nextra guide, until Nextra builds with TypeScript 7 ([shuding/nextra#5046](https://github.com/shuding/nextra/issues/5046)). `cudoc init` prints that step as a note for a Nextra site whose `package.json` names no TypeScript. → [Nextra](./nextra.md#step-1--install)
- Changed: `cudoc-remark/loader` ties to the library only a page with a `cudoc-embed` fence and, given `localLinks: true`, a page with a relative document link or a reference-style link, so a recollection no longer recompiles the others. `libraryLoader` and `libraryFingerprint` take `localLinks`, false by default, and then hash only the routes of `pages.json`. Pass `libraryLoader(outDir, { localLinks: true })` where the embed plugin sets `localLinks`, as on Next.js; otherwise the embed plugin warns once, naming a page without the loader's marker.
- Added: `cudoc dev --restart` restarts the host after each collection that changed something. A restart that cannot confirm the host stopped starts nothing and ends `dev` with 1. `cudoc init` writes it for VitePress and Eleventy; existing sites change their `dev` script by hand.
- Added: `markdownFormat: "mdx"` reads `.md` as MDX on a Docusaurus site that keeps `format: "mdx"`. `createLayoutTable` splits cells at `break` nodes and lowered lists, keeps a split list's `id` on the first column only, and keeps an `ol` whose item sets `value` whole.
- Fixed: links in JSX blocks of MDX that fails to parse, text after unclosed braces, tags and raw blocks, `https:\\host` addresses and internationalized host names are checked.

## 1.8.0

You can set writing rules for your project. Source checks still run when MDX compilation fails.

- Use `check` to restrict link hosts, image paths, callout types and components. `mdxExpressions` reports MDX expressions in the body and skips JSX attributes and comments. → [Content rules](./check.md#content-rules)
- Register synchronous functions in `check.rules`. A `source` function checks each document and a `library` function checks the collection. A rule can identify a file missing from the collection by its path.
- `cudoc check --source` checks files without collecting them. When collection fails, `cudoc dev --check` and the language server also run the source checks. → [Without a collection](./check.md#without-a-collection)
- Both checks now reject unknown diagnostic codes in `check.ignore`. Earlier versions silently ignored them.

## 1.7.0

MDX pages and embedded sections keep named anchors without sending them to the site's link component.

- The optional `"mdx"` target of `normalizeDocument` preserves authored anchors without an `href`. The default storage format stays the same.
- When no cell refers to a note, the checker accepts a single marker as a note for the whole table. It reports unreferenced notes if it finds distinct markers below the table.

## 1.6.0

Translation groups keep separate document sets independent, and development can report reference checks after collection.

- `check.translationGroups` compares missing translations, anchors and visibility within each named group. The language server returns counterparts in that group. Names must be unique and patterns must not overlap; `check.translations` cannot be set alongside it. → [Translations](./check.md#translations)
- `cudoc dev --config cudoc.config.mjs --check -- <command>` schedules a check after each successful collection with its library, prepared embeds and `config.check`. The first completed check prints a full report; later checks summarize changes and detail new issues. Diagnostics and check errors do not stop the server; the check is opt-in. → [Check during development](./check.md#check-during-development)
- `rowExtractor` immediately rejects an argument with an empty `version` or a non-function `extract`.

## 1.5.0

An extractor can declare that a cell depends only on its row, so incremental collection reuses more prepared embeds.

- `rowExtractor` from `@cudoment/cudoc/node/resolve-embed` wraps an extractor that receives no `context.library`. A block whose extractors, nested ones included, all come from it resolves again only when its page, a document it reads, the document set or the configuration changes. → [Define the columns yourself](./embedding.md#define-the-columns-yourself)
- `TableExtractor` keeps its 1.4.0 type exactly, and only `rowExtractor` turns the optimisation on. An extractor with its own `scope` property behaves as before, and calls through `Library.extractors` compile unchanged. → [Embedding](./api-reference/node.md#embedding)

## 1.4.0

Table extractors can preserve inline formatting. Sites can also choose relative links for embeds.

- Return `nodes` alongside `text` to keep code, emphasis, links and line breaks in table cells. A whole-cell link uses the text alone.
- Set `embedLinks: "relative"` at collection time to write relative document links and generated column links from the final page. The default remains `"route"`. → [Embedding](./embedding.md)

## 1.3.0

Trying cudoc, setting a site up and running it take fewer steps, and the documentation shows each reader where to start. Two defects in embedding are fixed as well.

- A summary table copies a source cell's inline code, emphasis and inline links instead of its bare text, unless the column links the cell itself; a link in the cell is rewritten for the page as a copied section's is. A cell holding anything else stays plain text, so a table still copies no component. → [Define the columns yourself](./embedding.md#define-the-columns-yourself)
- `cudoc init` sets up the recorded starters of six hosts. It writes missing guide files, replaces exact starter script values and prints examples for custom scripts. → [CLI](./api-reference/node.md#cli)
- `cudoc dev --config cudoc.config.mjs -- <command>` collects, starts the command once the first collection succeeds and collects again on every change. The Next.js, Docusaurus, Nextra and Starlight guides start their development server with it. A first collection that fails starts nothing, and SIGINT and SIGTERM reach the command, whose exit code `cudoc dev` returns. → [CLI](./api-reference/node.md#cli)
- Publishing keeps the library directory and replaces its contents, so a development server on Linux now sees every recollection. 1.2.0 replaced the directory itself, which a file watcher following the directory loses, and Docusaurus on Rspack missed most recollections that landed while it compiled. A backup a killed 1.2 build left beside a missing output is removed, not restored. → [Storage](./api-reference/node.md#storage)
- Every host guide and host demo collects with `cudoc collect`, whose configuration holds the host's compiler, instead of a `collect.mjs` of its own. `cudoc dev` reads the same configuration, so on Next.js, Docusaurus, Nextra and Starlight a development run starts from what the build collected. A documents folder that does not exist now fails collection with its name instead of a stack. → [Collection setup](./embedding.md#set-up-collection)
- The documentation site has a Playground: two documents to edit in the browser, run through the collector, embed resolver and renderer cudoc ships, beside the rendered page, the AST and the diagnostics. `starters/next` is a runnable Next.js site with the collection and Markdown settings from init and an example at `/guide`. → [Next.js starter](../starters/next/README.md)
- `cudoc check --format github` writes GitHub Actions annotations, one per issue on its file and line, and `--only <glob>` narrows the output and the exit code to the chosen files while every reference still resolves against the whole library. The check page has a workflow to copy. → [In GitHub Actions](./check.md#in-github-actions)
- `cudoc init` puts new examples in `cudoc-example/` under the collection root. The same placement conditions govern examples and `--agents` instructions, with manual instructions and no example URL when those conditions fail. → [CLI](./api-reference/node.md#cli)
- The VS Code extension's install steps name the VSIX each `vscode-v<version>` release carries, which installs in Cursor too. → [In VS Code](./check.md#in-vs-code)
- Without a `compiler`, the VS Code extension now starts when `host` is `markdown`, `html` or `next`, so the Next.js guide's `cudoc.config.mjs` starts it. A file that names neither `host` nor `compiler` still starts nothing, and its notification says to add `host: "markdown"` or the site's compiler. → [In VS Code](./check.md#in-vs-code)
- The runnable RAG example chunks collected documents from six hosts and shows a pasted copy tying with its source in LangChain. The tutorials use the resulting IDs in offline LangChain, LlamaIndex and MCP searches. → [Retrieval tutorials](./rag.md)
- The README opens with the readers cudoc serves, each with its problem and where to start: a team building a retrieval index, one whose docs a coding agent edits, and one that hands over Word and PDF files. Two ways in follow, the browser and `cudoc init`, and new sections describe the coding agent and the deliverable. → [One source, a site and a deliverable](../README.md#one-source-a-site-and-a-deliverable)
- Each host guide's export step adds the bound PDF and Word file to the HTML, and the export page shows the one command that writes them beside an existing site. → [Export alongside an existing site](./export.md#export-alongside-an-existing-site)
- `separator` sets the text between a document's title and the site's in the exported page and print titles, and between the author and the time in a review note. `cudoc-export annotations --separator` sets it in the report, and a tree embed's `render.separator` between a line's values. Each keeps U+00B7 with a space on each side unless set. → [Export options](./api-reference/adapters.md#export), [Tree options](./embedding.md#options)
- A glob pattern of one segment that starts with `./` or `/` now matches only at the top, as `./index.md` names the top `index.md` and no other. This holds for every pattern option alike: `exclude`, `private`, `unusedAssets`, embed policies, `--only` and a navigation folder's `exclude`, where `--only` takes the `./` form, since it refuses an absolute path. A `private` or `exclude` pattern written `./name.md` that hid that name in every folder has to become `name.md` or `**/name.md` before upgrading, or the deeper files are published. → [Collection](./api-reference/node.md#collection)
- A document ID that holds `#` now fails collection, naming the file, where 1.2.0 collected it when `routes` gave it a route and otherwise failed on its default route. No embed could copy from such a document, since an embed source reads its first `#` as the start of an anchor, and keys written `<document>#<anchor>` could name two sections. Rename the file or its folder, or leave it out with `exclude`, before upgrading. → [Collection](./api-reference/node.md#collection)
- On the `docs` host, an MDX site, `unportable-embed-component` says the site renders a copied component and only standalone export cannot, as it does on the other MDX hosts.

## 1.2.0

Starlight joins the hosts, and the export takes an existing Markdown folder as it is: a link or an image whose target is missing no longer stops the build.

- `cudoc-starlight`, a new package, sets up cudoc in a Starlight site on Astro 7 through Astro's `unified()` processor: the syntax extensions, embedding, reference checking and export, with Starlight's asides and code frames kept. A recollection re-renders every page, and the development server restarts. → [Starlight](./starlight.md)
- `createStarlightCompiler` takes the `remarkPlugins`, `gfm` and `smartypants` the site gives `unified()`, so collection reads a page as the site does. The integration reads its paths from Astro's root, wherever Astro runs. → [Starlight adapter](./api-reference/adapters.md#starlight)
- The host `starlight` reads Starlight's asides, code titles and tabs as cudoc's under host syntax. → [Starlight adapter](./api-reference/adapters.md#starlight)
- On Starlight, a relative link to a collected `.md` or `.mdx` file opens that page, and a text directive nothing handles, such as the `:30` of `12:00:30`, stays text in the collected tree as it does on the site. → [Starlight](./starlight.md#starlight-specifics)
- The Starlight demo is the official Starlight starter set up as its guide says, with the handbook and the feature tour; its old address leads to the tour. → [Host demos](./README.md#host-demos)

- The cudoc extension for VS Code, `cudoment.cudoc`, runs `cudoc lsp` from the `@cudoment/cudoc` your project installs, one server per workspace folder with `cudoc.config.mjs` (`cudoc.configPath`). It starts only in a trusted workspace and when the configuration names a `compiler`, shows the check's diagnostics and quick fixes, and opens a document's translation beside it. → [In VS Code](./check.md#in-vs-code)
- `cudoc lsp` also checks again when a file changes on disk, as a checkout changes it, in an editor that watches files for it.
- Every host guide keeps the collector's whole configuration, compiler included, in `cudoc.config.mjs`, which `collect.mjs`, `cudoc check`, `cudoc lsp` and the extension read. A site set up from an earlier guide moves its collector's configuration into that file's default export, the compiler with it, and has `collect.mjs` pass it to `collectDocuments`. The Docusaurus and Nextra sites also import `documentOptions` from it. → [Docusaurus](./docusaurus.md#step-5--add-the-collector), [Nextra](./nextra.md#step-5--add-the-collector), [VitePress](./vitepress.md#step-4--add-the-collector), [Eleventy](./eleventy.md#step-5--add-the-collector)
- `@cudoment/cudoc/styles.css` keeps a code title joined to its code block on VitePress, where the theme's own margins had set the block 16px below the title and, on a phone, wider than it. A code block inside a tab no longer runs past the tab's border at a phone's width.
- On VitePress, a callout whose title stands on a line of its own no longer shows an empty paragraph after the title, on the page or in the collected tree.
- On VitePress and Eleventy, `callout: "cudoc"` and `"off"` leave `:::` containers to the host: an untitled `::: info` keeps VitePress's INFO title, `::: danger` stays DANGER and `::: details` keeps its box, which it also keeps under `host` and `both`. The VitePress guide now recommends `callout: "cudoc"`. → [VitePress](./vitepress.md#step-2--keep-the-markdown-options-in-a-shared-module)
- A development server that watches the collected library sees a recollection: publishing touches the library's files after it swaps the directory in, which Docusaurus, Nextra and Starlight now pick up within a second.
- On Docusaurus, cudoc no longer registers a second `remark-directive`, so text such as `16:9[link](…)` stays text, as it does in Docusaurus alone.
- `cudoc-docusaurus` exports `cudocParseFrontMatter`, a `markdown.parseFrontMatter` hook that removes cudoc's heading markers from the page title and description Docusaurus reads from the file. Links and inline code in a heading stay as written. A site set up from an earlier guide adds it in `docusaurus.config.mjs`. → [Docusaurus](./docusaurus.md#step-2--register-the-remark-plugins)
- The embed plugin's `localLinks` option points relative `.md` links at the collected routes and relative images at imports the bundler serves, for `@next/mdx`. The library loader also watches `pages.json`, so a route change reaches cached pages. → [Next.js](./next.md#step-7--optionally-point-md-links-and-images-at-what-the-site-serves)
- The export quickstart starts from an empty directory or from the Markdown folder of MkDocs, Hugo or another tool, and ends with HTML, PDF and Word. Its commands are checked in a new project, PDF and Word included. → [Export quickstart](./export-quickstart.md)
- A link or an image whose local target is not found keeps its text, or its alternative text, in every format and is reported as `missing-target`, where it used to stop the build, a raw HTML `<img>` in Word included. `missingTargets: "error"` (CLI `--missing-targets error`) keeps the old behavior. → [Export links and assets](./api-reference/adapters.md#export-links-and-assets)
- The Docusaurus demo is now the official classic starter set up as its guide says. It shows the Northlight handbook and a feature tour that gives each feature's Markdown above its result, and its old address leads to the tour. → [Host demos](./README.md#host-demos)
- The Nextra demo is the official docs starter set up the same way, with its Pagefind search kept. The Nextra guide says what a site made from that starter changes. → [Nextra](./nextra.md#nextra-specifics)
- The Next.js demo is the `create-next-app` starter set up the same way, its Markdown styled by `@tailwindcss/typography` and its code by `rehype-pretty-code`, which marks the lines a fence's `{…}` names. The Next.js guide says what a site made from that starter changes and how to add the highlighter. → [Next.js](./next.md#nextjs-specifics)
- The Northlight handbook of the export showcase uses tabs, code titles with highlighted lines, variables, merged cells, a table note and a shared link reference. Its HTML, PDF and Word samples are rebuilt. → [Export](./export.md#complete-examples)
- The Next.js example and its tested release move to Next.js 16.4.6, and Nextra to Next.js 15.5.29: both fix advisories `npm audit` reports for 16.4.2 and 15.5.28, among them response injection in self-hosted applications ([GHSA-pc58-hwjq-p385](https://github.com/advisories/GHSA-pc58-hwjq-p385)). → [Supported versions](./README.md#supported-versions)
- An anchored embed source scopes `select`: `reference.md#limits` with `depth: 5` copies the `#####` sections under Limits, where it used to fail. A selection without `anchors`, `titles` or `depth`, or one naming the anchored heading, copies what it did; `select.anchors` beside an anchored source now chooses inside it rather than being ignored, and an entry outside it fails. → [Choose sections inside a section](./embedding.md#choose-sections-inside-a-section)
- `readExpandedDocument(outDir, id)` returns a stored document with its prepared embeds spliced in and checked against the collected source, private documents included, and `generateDataset` does the same with `embeds: "expand"`. Every spliced top-level node carries `data.cudoc.embedded` with its block's `render`. → [Prepared embeds](./api-reference/node.md#prepared-embeds)
- The check takes `severity` to raise or lower a code, which the CLI, `--strict` and the language server see. Four embed policies are new: `private-embed-source`, `embedSources` rules (`excluded-embed-source`), `embedTabs: "single"` (`embed-crosses-tabs`) and `embedComponents` (`disallowed-embed-component`). They judge the page the build makes, after `replace` and through nested embeds, and a rule without `from` forbids its sources whatever another rule allows. → [Embed policies](./check.md#embed-policies)
- `embeds.json` moves to schema 3 and records what each block took while the site's own compiler built it, which the embed policies read, so a library prepared by an earlier version asks to be collected again. `checkReferences` takes that preparation as a third argument, and a block it has no record of is an error under each policy set. → [Reference checking](./api-reference/node.md#reference-checking)
- A block whose `replace` rules break an embed nested in what it copies is reported at its fence, under the code its failure maps to, such as `missing-embed-source`, with or without a policy set. → [Reference checking](./api-reference/node.md#reference-checking)
- `imported-embed-component` also reports a component an embed nested in a copy brings along, when its source or a document it passed through imports it and the page does not. It stands at the page's fence. → [The imported-component error](./check.md#the-imported-component-error)
- The `docs` host draws every callout with the site's `Infobox`, its type, written title and body as props and children, where it drew cudoc's `aside`, so the site supplies `Infobox` through its MDX components. A copied callout gets the same component. `calloutElement` names another component, and `false` keeps the `aside`. → [Callouts](./syntax.md#callouts)
- A copy into another directory moves the addresses its components hold as strings, such as `<Button href="../setup.md">`, as it moves a Markdown link, where it left them as written. `href`, `src`, `poster` and `xlink:href` move when the value looks like an address, `data` when it is a path or a URL, `componentUrlAttributes` names more, and `cudoc check` checks them all. → [Document options](./api-reference/document.md#document-options)
- A component address that is only a query, such as `<Link href="?tab=2">`, points at the source document in a copy, as a Markdown link does, and `cudoc check` checks it. → [Document options](./api-reference/document.md#document-options)
- Every host adapter accepts `componentUrlAttributes`, VitePress and Eleventy included, so the site and its collector share one options object. → [markdown-it](./api-reference/adapters.md#markdown-it)
- A component's string `id`, such as `<Panel id="demo" />`, is an anchor the check finds, and a fragment naming it in a copy keeps pointing at it, since the copy keeps that id as written. → [Embedding](./embedding.md#resolve-problems)
- `cudoc check` reads those component addresses on every page, not only in copies, so an existing page can get new `missing-document`, `missing-anchor` or `missing-asset` reports. → [What it reports](./check.md#what-it-reports)
- A copy's heading ids are numbered past every component's string `id` on the page, in this copy and in every other copy any fence on the page makes, so none repeats one. → [Embedding](./api-reference/node.md#embedding)
- `duplicate-embed-section` warns when a page holds one section twice, its own and a copy or two copies, nested embeds included, since a copy keeps its components' ids. → [The duplicate-section warning](./check.md#the-duplicate-section-warning)
- An MDX comment, `{/* … */}`, is no component: the check no longer reports it in a copy, and the HTML and Word export draw nothing for it where they used to fail. A line comment ends at CR, U+2028 and U+2029 as well as LF, so a value after it is never taken for a comment.

## 1.1.0

The export turns grey, the HTML export takes scripts of your own and lays a site out for a phone, and a tree embed is easier to tap on a host site.

- `scripts` names local JavaScript files an exported page loads after cudoc's own: a site copies them under `cudoc-js/` and loads each with `<script defer>` at the end of `<body>`, and a single page carries their text. Such a page gets the same Content-Security-Policy as `themeSwitch` and names its document in `data-cudoc-document`; the default output stays script-free. `connect` names where those scripts may send requests, which they otherwise cannot. → [Scripts of your own](./export.md#look), [Consumer scripts](./api-reference/adapters.md#consumer-scripts)
- A standalone or single review page carries consumer scripts in UTF-8 Base64 `data:` URLs, deferred in their given order. Raw templates, regular expressions and HTML delimiters keep their JavaScript meaning. → [Consumer scripts](./api-reference/adapters.md#consumer-scripts)
- On a screen 768px wide or narrower an exported site opens the sidebar as a panel over the page from a round button at the bottom left, or from the menu bars before the header's title. The two buttons, a backdrop and the panel's close line are labels for one checkbox, so the panel opens and closes without a script. On a touch screen a folding line and a group's summary are at least 2.75rem tall, and a checkbox in a list takes 2.75rem of its line. → [Look](./export.md#look)
- A site page with a sidebar starts its header with those menu bars, hidden beside a wide page, so a `css` rule on `header > :first-child` reaches them rather than the title; select the title as `header > :is(a, span):first-of-type`.
- The built-in palette is achromatic: greys on white, and in dark greys on pure black, with a black or white accent where it was blue. Only the warning, danger and code colours other than comments keep a hue, in the site, the PDF and Word alike. → [Look](./export.md#look)
- Prose links are underlined, since colour no longer sets them apart; navigation lists and the printed contents stay without. A site that wants a colour back redefines `--accent` and `--accent-soft`, or passes `tokens` for every format.
- A marked code line also shows a bar in the accent at its left edge in the site and the PDF, and bold text in Word. In Word the shading behind a coloured code token on such a line is now the line's own, where 1.0.0 left a patch of the plain code grey. → [Word template](./api-reference/adapters.md#word-template)
- The theme menu's summary shows the sun or moon alone; the theme's word stays its accessible name. → [Theme switch](./api-reference/adapters.md#theme-switch)
- `locales` takes a `menu` word in `ui`, the name of that button: `Menu` in English and `메뉴` in Korean. The panel's own title is still the `documents` word. → [Site structure](./api-reference/adapters.md#site-structure)
- While the panel is open a wheel or a swipe scrolls the panel, not the page behind it, in a browser with `:has()`. The panel replaces the sidebar that 1.0.0 drew above the text, a scroll box that could not scroll, so a swipe that started on it moved nothing. A word too long for the panel wraps rather than scrolling it sideways.
- `@cudoment/cudoc/styles.css` gives a tree embed's folding lines the same touch height on a touch screen, and wraps a long line instead of letting it overflow.
- An authored `data-*` attribute inside a list item reaches the exported page as written, and a test now holds the export to it, so a consumer's hooks cannot be dropped in silence.
- Beside the text, a wheel or a swipe that starts on an exported site's sidebar or contents column scrolls the page when that column is short or already scrolled to its end. Both columns kept such a gesture from passing on, so it moved nothing.

## 1.0.0

The first stable release. The public imports, options, syntax, commands, diagnostic codes and stored formats the [API reference](./api-reference/README.md) documents now change only in a major release; a minor release adds to them and a patch release fixes defects ([Supported versions](./README.md#supported-versions)).

- Tabs: fences labelled `tab="…"` and `> [!TAB] Label` blockquotes that follow each other form one group, and with `syntax.tabs` taking host syntax so do Docusaurus's `Tabs`/`TabItem`, Nextra's `Tabs`/`Tabs.Tab`, the `docs` profile's `Tabs`/`TabsContent` and VitePress's `::: code-group`. A page shows them as tabs with no script; the `docs` host draws them with its own `Tabs` and `TabsContent`, `tabElements` names other components, and print, PDF and Word write every tab under its label. → [Tabs](./syntax.md#tabs)
- Code blocks take a title and highlighted lines, `title="retry.js" {2,4-5}`: Docusaurus, Nextra's `.mdx` pages and the `docs` profile are handed their own title attribute, and every other renderer frames the block under the title. The export marks the lines in HTML, PDF and Word, and `syntax.codeMeta` reads each host's own form too. → [Code block titles](./syntax.md#code-block-titles-and-highlighted-lines)
- `variables` replaces `(=name)` everywhere an author writes it, from one table of values, and `linkReferences` defines link labels once for every document. → [Variables](./syntax.md#variables), [Shared link references](./syntax.md#shared-link-references)
- A table cell holding only `^^` or `>>` joins the cell above it or on its left, and `syntax.tableNote` gathers the marked paragraphs after a table into its note, as the `docs` profile's `Footnote` does. The `docs` host draws the note with its `Footnote` again. → [Merged table cells](./syntax.md#merged-table-cells), [Table notes](./syntax.md#table-notes)
- `cudoc check` reads tables from the source (`table-column-count`, `table-unclosed-code`), links that only a case-insensitive disk resolves (`path-case-mismatch`), variables, shared references, table notes and absolute links to your own site once `siteOrigins` lists it. It names the closest real target under `did you mean`, its text report orders each document's issues by position, and on request it reads translations, anchor format, titles, alternative text and unused files. → [Reference checking](./check.md)
- `cudoc lsp` runs that check as a language server in an editor: on every save, with the suggested corrections as quick fixes and `cudoc/counterpart` for a document's translations. → [In your editor](./check.md#in-your-editor)
- Collection writes `pages.json`, each page's title and description, and with `imageSizes` `images.json`, the size of each local image a page shows. An exported site page carries a `<meta name="description">`, and with `siteUrl` (`--site-url`) a canonical address, its translations under `hreflang` and a `sitemap.xml`. → [Library files](./api-reference/node.md#library-files), [Share or deploy](./export.md#share-or-deploy)
- Every `syntax` feature takes `off`, which leaves its syntax as the text it is written as and normalizes no host form of it, so a site turns off what it does not use, such as lists in table cells. → [Choose syntax per feature](./syntax.md#choose-syntax-per-feature)
- A pipeline that draws headings with its own components (`headingMetadata`, `badge` or `tableCellList` in `cudoc-remark`) may now give `syntax` for every other feature, which its Markdown pages take; only the same feature named both ways is refused. → [cudoc-remark](./api-reference/adapters.md#remark)
- `@cudoment/cudoc/present` holds what a page draws for the screen and nothing stored keeps, and `@cudoment/cudoc/node/image-size` and `@cudoment/cudoc/node/lsp` are new entry points. `documentTitle`, `documentDescription` and `frontmatterOf` join `@cudoment/cudoc/query` and `decodeCharacterReferences`, `referencedCharacter`, `readableText`, `normalizeLabel`, `parseCodeMeta`, `resolveVariables`, `replaceVariables` and `resolveLinkReferences` `@cudoment/cudoc/document`, `visibleHeadingText` takes an optional reader, and `RenderOptions.highlight` receives the code node.
- The documentation site publishes every host example as its own host builds it, under `demos/`: the same two Markdown files rendered by Next.js, Docusaurus, Nextra, VitePress and Eleventy. Each page names the host release and links the Markdown it was built from, its guide and its code, and the guides and the package READMEs link their host's demo. → [Host demos](./README.md#host-demos)
- Supported versions also gives what a new project installed on the date shown was checked with, and names what stays outside support whatever the declared ranges allow: Nextra 4.6.1 beside zod 4.4 or later, Nextra under Turbopack, and markdown-it 15. The Nextra guide says which Nextra release to stay on and how to build on Next.js 16, and the Next.js and Eleventy guides that a link to a `.md` file stays as written there. → [Supported versions](./README.md#supported-versions)
- An exported page wraps a long inline code span inside its column, where it ran under the contents beside it and widened a phone's page.
- On VitePress a character reference such as `&copy;` or `&nbsp;` shows the character again, as VitePress alone draws it, in prose and in a callout's title, where it showed as written before.
- On VitePress a brace written as a reference, `&#123;`, stays one, so Vue does not read `{{` as an interpolation, in a list inside a table cell too. A page title, a description, the export's contents and Word body text read it as the brace. A string cudoc writes into a page, such as a `[[toc]]` label, an embed table's title or a tab label, keeps the reference as VitePress's own `[[toc]]` does, and shows it spelled out.
- A Word file made from a VitePress library leaves out each heading's permalink, which it wrote as an empty link with a `dropped-html` warning, or as code under `rawHtml: "text"`.
- A heading records the badge it shows in `data.cudoc.badge` whether a `(@…)` marker, an `Anchor`'s `badge`, a `Badge` component or a VitePress `<Badge>` wrote it, so `getHeadingBadge` reads every form.
- `cudoc dataset` reads the library its `inputDir` belongs to when no `library` is given, so a dataset made straight from a collection leaves out private documents and takes the root bases for scopes. → [AST datasets](./dataset.md#choose-content)
- `invalid-anchor-format` is placed on the heading rather than on a code example that spells the same marker earlier, and an empty `exclude`, `private` or `unusedAssets` pattern names its option.
- An exported page's contents link within the page under every link policy that keeps links. Under `host` they named the deployed page, so a single page sent offline sent its reader to the site.
- A PDF links a sibling file relatively, as `reference/limits.pdf`. The browser wrote each such link as an absolute `file:` URL into the staging directory of the machine that printed it, so the link broke once the output was published and showed that machine's path.

To act on when upgrading:

- cudoc needs Node.js 22 or later. Node.js 20 reached its end of life on 2026-04-30, and continuous integration now runs on Node.js 22, 24 and 26.
- Merged cells, code titles and tabs are on by default. A table cell that is only `^^` or `>>` merges, so write it as `\^\^` or in code to keep it as text. A fence's `title="…"` now draws a title, so a site that reads that meta itself sets `syntax.codeMeta: "host"`, and a blockquote opening with `[!TAB]`, reported as an unknown callout before, is a tab.
- The check reports more. `table-column-count`, `table-unclosed-code`, `path-case-mismatch` and, once `variables` is set, `undefined-variable` are errors, so a build that runs `cudoc check` can fail on a table or a link that rendered wrongly but quietly before. A reference-style link or image is now checked through its definition on every host, as only the markdown-it hosts checked it before.
- An issue's `reference`, and so `cudoc check --format json`, gives a link as the source spells it, `./guide.md` where a host stored `guide`, rather than the form the host stored. A tool that matches issues by that text reads the source's spelling now.
- A site stylesheet that restyles cudoc's classes may want to cover `cudoc-code`, `cudoc-code-title`, `cudoc-table-note` and the `cudoc-tab*` classes, which `@cudoment/cudoc/styles.css` and the export style. A Word file gains the paragraph styles `CudocCodeTitle`, `CudocCodeHighlighted`, `CudocTabLabel` and `CudocTableNote`, which a restyled template may want to cover too.
- Front matter stays in the tree for the remark plugins after cudoc's. A Nextra page lost it before, so Nextra titled the page from its first heading and ignored settings such as `sidebarTitle`, and remark-mdx-frontmatter placed after cudoc found none.
- The Docusaurus and Nextra libraries stored no front matter before, so an export's titles and descriptions read the page as if it had none. Every library collected before is collected again in full, since the cudoc version is part of its configuration.
- Custom `transforms` now meet the page's `yaml` node, and an exported AST (`@cudoment/cudoc/embed`) drops `yaml` and `toml` nodes by default (`DEFAULT_DROPPED_NODE_TYPES`).
- Nextra is supported on the releases that build, 4.6.0 and, with zod pinned below 4.4, 4.6.1, rather than on every later 4.x. A Nextra site stays on 4.6.0, or on 4.6.1 adds `"zod": "4.3.6"` to its `overrides`, and on Next.js 16 runs `next dev --webpack` and `next build --webpack`.
- On a Docusaurus or Nextra page cudoc normalizes, `promoteAnchorIds` no longer gives a heading the id of an `<Anchor>` written in it. Normalization reads that id while `headingAnchor` takes host syntax, as it did before.
- An exported page, its navigation entry and the running header take the title `documentTitle` reads. That is a front matter `title` that is not empty, else the first `#` heading wherever the host put it, else the first heading of any depth. 0.9.0 took `title` even when it was empty, and otherwise the first heading at the top level of any depth.
- `cudoc-export/print` exports `writePrintOutputs`, `printStylesheet`, `fillVolumePageNumbers`, `resolveVolumeOptions`, `volumeId`, `printFileName`, its constants and its types. The steps the print HTML runs on a page, such as `namespaceIds`, `localizeAssets` and `urlPath`, are internal now.
- The compile diagnostic `duplicate-heading-id` is `DUPLICATE_HEADING_ID`, written as the other compile diagnostics are, so an `ignoreDiagnostics` list naming it names the new code.
- A Word file keeps a `file:` link as its text, reported as `unsafe-link`, as it does a `javascript:` link, since it would open a file on the reader's machine or network.
- `cudoc lsp` collects nothing when the library in `outDir` was collected with another compiler or for another host than its configuration names, and logs an error naming both, rather than replace the library a site's build reads.
- `cudoc-export` no longer exports the internal `LinkTarget`, `StagingContext` and `InternalOptions`, nor the `buildSite` signature that took them. `buildSite` takes `SiteOptions` and returns `SiteResult`, and refuses `afterStaging` and `printOutputs` as unknown options.
- On a host site a `caution` callout, which `danger` and `error` are read as, is red as it is in the export. `@cudoment/cudoc/styles.css` drew it amber like a warning.
- A dataset made from a library's `documents` directory with root bases now scopes after the base. Copy the ASTs elsewhere for first-segment scopes.
- `buildExport` refuses an unknown key in `page`, `page.margin`, `pdf`, `docx`, `volume.cover`, `volume.contents` and `tokens`, a `page.orientation` other than `portrait` or `landscape`, and a caller's `afterStaging` or `printOutputs`. It ignored each of them before.
- A per-language `header.links` title needs `locales` and may name only its codes, as a navigation title does.
- A Docusaurus site that follows the guide raises its `serialize-javascript` override to 7.1.3, the release that fixes [GHSA-m5mm-p8h7-m29v](https://github.com/advisories/GHSA-m5mm-p8h7-m29v).
- Nextra 4.6.0 and Nextra 4.6.1 with zod pinned both run a zod older than 4.6.6, which fixes [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), and Nextra 4.6.1 does not build with zod 4.6.6. `npm audit` reports the advisory for the zod 4.3.6 pin only, not for the zod 4.0 beta that Nextra 4.6.0 ships. The guide recommends 4.6.0, the release cudoc is tested with, which builds without an override.

## 0.9.0

Eleventy front matter is read without `gray-matter`, an exported home page lists its contents, the language and theme menus are drop-downs, and the examples are tested on Next.js 16.4.2, Nextra 4.6.0 and Eleventy 3.1.7.

- `cudoc-eleventy` no longer depends on `gray-matter`. It splits front matter by the same rules Eleventy's gray-matter does, so collection still renders the text Eleventy renders, and reads YAML front matter with the YAML parser the other hosts use and `---json` front matter as JSON. → [markdown-it internals](./api-reference/adapters.md#markdown-it)
- A `MarkdownItHost`'s `frontmatter` hook receives the collected document's `id` and `filePath` as a second argument.
- The Docusaurus guide pins `postcss-selector-parser` 7.1.6 and `tinypool` 2.2.0 beside its other `overrides`.
- The examples are tested on Next.js 16.4.2, Nextra 4.6.0 on Next.js 15.5.28 and Eleventy 3.1.7, whose dependencies carry none of the advisories `npm audit` reports for Eleventy 3.1.6. → [Supported versions](./README.md#supported-versions)
- An exported site's home document lists its contents on the right like every other page. A page with no heading to list leaves that column out instead of drawing it empty, and a generated landing page uses the whole width instead of the sidebar's narrow column. → [Home, header and contents](./export.md#home-header-and-contents)
- The language menu is a drop-down that shows the page's language and opens the others, and the theme menu is the same drop-down instead of the browser's own select. Both are drawn in the site's colours, and a press elsewhere closes them without a script; with `themeSwitch`, Escape does too.

To act on when upgrading:

- An Eleventy page whose front matter is JavaScript (`---js`) fails collection, naming the file, instead of having its front matter evaluated. Write it as YAML.
- An Eleventy page's front matter is read as YAML 1.2, as on the other hosts. A date is collected as the text it was written as rather than as a date, `<<` is an ordinary key rather than a merge, and front matter that is not a mapping fails collection, naming the file.
- A Docusaurus site that follows the guide adds the two new `overrides` and installs again.
- Next.js is supported from 16.4, the release the example is now tested on; a site on Next.js 16.3 upgrades to stay supported.
- A `css` file that restyled the language links (`.languages ul`, `.languages a`) or the theme select (`.theme-switch select`) restyles `.menu > summary` and the `.menu-list` items instead.

## 0.8.0

HTML export gains three modes (`site`, `standalone` and `annotate`), a hosted review, a `navigation` file, `locales`, a `css` list and a theme menu with Light and Dark, and cudoc's documentation becomes a website built by `cudoc-export`.

- HTML export has three modes. `mode: "site"`, the default, writes the site; `mode: "standalone"` writes each document as one HTML file that carries its styles, pictures and theme menu, to send as an attachment and open from any folder; `mode: "annotate"` writes pages that collect review notes.
- `documents` (`--document`) picks the pages a single-page run writes, a single-page run lists what each page needs from outside in `dependencies` and on standard error, and `strict` (`--strict`) fails a page that needs anything. → [Three kinds of HTML](./export.md#three-kinds-of-html)
- A review can be hosted: `annotate.target: "hosted"` writes a site with the review-note runtime beside its pages, its notes kept apart by a required `reviewId`. `annotate.inbox.github` adds _Compose on GitHub_, which opens a repository's issue form with the notes filled in, and a saved copy of a single page opens with its styles and notes from any folder. → [Collect feedback](./export.md#collect-feedback-on-the-exported-site)
- `navigation` is a YAML file or a list: a file entry is that document, a folder entry everything in it, shaped with `exclude`, `order`, `page`, `depth` and `collapsed`, plus groups and links out. `hidden` publishes a document without listing it. What the navigation lists, and the home page, is what every format publishes, and the result's `omitted` names each document left out and why. → [The navigation](./export.md#the-navigation)
- `locales` adds languages found by file suffix, `guide.ko.md` for the Korean `guide.md`; each language draws its own navigation, home and language menu, and `ui` gives the page's words for a language cudoc does not carry. `home`, `header.links` and `toc` shape the rest of the shell, and `sourceLinks` and `mounts` send links to files that are not documents to the repository or to folders copied into the site.
- `css` takes a list. A site links each file under `cudoc-css/` and copies what it loads beside it; a single page carries the text inline.
- The theme switch is a menu with Light and Dark instead of a button that cycled through System, Light and Dark. Until the reader chooses, the page follows the system setting and the menu shows which one it is; its words follow the page's language, and `ui` no longer has a `system` word.
- The floating note button goes away when the reader clicks elsewhere, presses Escape or clears the selection, and Tab reaches it from a keyboard selection.
- The bound volume holds the default language's documents in navigation order, then the `hidden` ones, and `volume.order` moves the documents it names to the front; a translation is written as its own PDF and Word file.
- cudoc's documentation is now a [website](https://cudoment.github.io/cudoc/index.html) built by `cudoc-export` from the README and `docs/`, with the export samples beside the guides. The publish workflow deploys it once every package of a release is on npm from that commit and tagged there, and refuses to put an older version over a newer one unless a manual run asks for a rollback.
- The annotation report prints the library path relative to the working directory, and a saved review page may be up to 32 MiB.
- `@cudoment/cudoc/node/library` exports `globToRegExp` and `globMatcher`, and `@cudoment/cudoc/node/resolve-embed` exports `compareNames`, `documentName` and `nfc`.

To act on when upgrading:

- `annotations: true` and `--annotations` are gone. `mode: "annotate"` (`--mode annotate`) replaces them and writes single pages by default; `annotate.target: "hosted"` with a `reviewId` gives the site-wide runtime the option used to add.
- A navigation entry names a document with its extension, `guide.md`; a name without one is a folder. Documents the navigation leaves out are no longer appended after it: list them, name them in `hidden`, or leave `navigation` out to list every document. A link to a document the site does not publish is an error under `relative` links.
- `buildSite` and `buildExport` refuse an option they do not know, naming it.
- `css` files are linked after `cudoc.css` as files of their own rather than appended to it.
- A home page has no contents column, and the site title in the header links to the language's home rather than the first document in the navigation.
- The documentation site replaces the export showcase at the root of GitHub Pages; the showcase is at `showcase/`.

## 0.7.0

A `render: { type: tree }` embed draws a folder's documents as a folding tree, `resolveTree` returns its lines as data, `cudoc check` warns when a tree's `order` matches nothing, and a copy inside a copy rebases each link once.

- A [`render: { type: tree }` embed](./embedding.md#draw-a-tree-of-documents) lists documents the way their folders nest them, `X.md` above the folder `X/` or a folder's own `index.md` above the rest, with a document's sections under it when `headings` asks. Each takes one line, the title linked and the summary beside it, and levels fold in `details` that open without a script on every host and in standalone HTML. The print HTML, the PDF and Word write them out as a nested list down to `print` levels.
- `resolveTree` returns those lines as data, the same for the same library and spec, for a program that writes the tree in a form of its own; `buildEmbedTree` renders lines it was given.
- In a tree, an extractor also receives the line it computes as `node`, with the lines below it already complete, so a column can total what the levels below hold.
- `cudoc check` warns with `unmatched-tree-order` when a tree's `order` names nothing on its first level, and reports a tree's missing folder or document as for any embed.
- `@cudoment/cudoc/styles.css` and the exported site draw a tree as an outline, without the box a host gives an authored `details`.
- A copy inside a copy rebases each link once. When `routes` gives one document another document's path, a link in a nested copy, summary table or tree keeps the route it was given instead of turning into the other document's route. A relative path that climbs out of the collection keeps naming the same file.

## 0.6.0

Supported versions are written down, `cudoc-docusaurus` and `cudoc-eleventy` declare the host releases they support, and every host guide is followed in a new project before a release. Collection, `cudoc check`, embedding, the export and Word gain the fixes below, including the calls that change from 0.5.

- [Supported versions](./README.md#supported-versions) lists the host releases every change is tested against, and what a minor or a patch release keeps compatible before 1.0.0.
- `cudoc-docusaurus` declares `@docusaurus/core` `^3.10.0` and `cudoc-eleventy` declares `@11ty/eleventy` `^3.1.0`, the releases each supports, so npm installs either only beside a supported host: it raises the host where the site's own range allows, and otherwise refuses with `ERESOLVE`.
- Each host guide shows every file it asks for and installs every package those files import, and is followed step by step in a new project before a release. The VitePress and Eleventy install lines no longer name `cudoc-markdown-it`, which their adapters bring.
- The Docusaurus and Nextra guides pin the fixed releases of host dependencies that `npm audit` reports advisories for, as the examples do, and the guide check fails when a site built from a guide reports an advisory its example does not. The Next.js example and guide are tested with Next.js 16.3.8, which fixes a critical advisory in `next/og`.
- Recovery after a killed build moves or removes only a directory that carries cudoc's exact ownership marker under a name cudoc gave it, so a directory someone else put beside the output is left alone. A leftover that cannot be removed fails the publication without keeping the lock.
- A root nested in another owns its files: each is collected once, under the inner root's base, a root reached through a symbolic link is matched by its real path, and one directory listed twice that way is refused.
- A Word table keeps a header cell's `min-width` on the column the cell stands in when a cell above it spans rows.
- The README and the dataset guide describe the dataset as it is: documents as collected, each embed kept as the block that names its source, and no deduplication.
- An `index.md` takes its directory's route when `routeSuffix` is `""` or `"/"`, `/docs/` rather than `/docs/index`, so a `guide.md` beside `guide/index.md` now fails with `duplicate document route` there. A link to a directory, `..` included, reaches that directory's index document in `cudoc check`, in embedded content and in the export, and `guide/` does so even beside a `guide.md`.
- A Markdown image that Docusaurus turns into its own image element is recorded when the page is collected, so an embed, `cudoc check` and the export all treat it as an image. It is checked as an asset, copied and drawn in Word, and a page in another directory that embeds it requires the image's file by a path from its own directory, as it does a linked local file.
- The Docusaurus collector the guide shows looks for root-relative images in `static`, as the site build does, and records an image written as `@site/static/…` at the address the site serves it from, through the new `aliases` option of `createCompilerCapture`.
- Raw HTML in an embedded section has its `poster`, `data`, `srcset` and `xlink:href` paths moved to the page that embeds it, as its `href` and `src` already were, so the export finds every resource it loads.
- The export writes each copied file's path as a URL, so a file name with a space, a comma, `%`, `#` or `?` loads from `src` and from `srcset` alike. A link to such a file reaches it from the site, the print HTML and Word.
- Under `links: "host"` a link to a `private` document names its deployed address in the bound print HTML, PDF and Word as well, as each document's own file does, instead of an anchor or bookmark the volume does not hold.
- A resource that reaches a `private` document's file, through its root, an `assetDirs` directory or a symbolic link, stops the export under every policy instead of copying the document's source into the output.
- A relative path in an embedded section that climbs out of the collection keeps pointing at the same file from the page that embeds it, instead of being clamped at the root to another file.
- On VitePress and Eleventy an image's alt text is its label as plain text, code and entities included, as on the remark hosts; Eleventy had written it empty.
- The configuration hash includes the `@cudoment/cudoc` version, so the first collection after an upgrade, `cudoc collect --watch` included, compiles every document again instead of reusing trees the previous release produced. Collect again after upgrading: a library the previous release wrote is read as it is.
- For an embed, `cudoc check` offers heading ids only as `available`, since an id raw HTML declares starts no section, and it names the document once in `no sections matched`.
- `cudoc check` finds an embed's fence by parsing the source as Markdown (MDX for `.mdx`) and matching each fence to its block by text. So a `cudoc-embed` fence shown inside a longer fence or an indented code example no longer takes the line of the embed after it, and an embed inside a quote, a callout or a list item keeps its own line. The column then counts from the start of the line, and a block the host reads differently from Markdown gets no position rather than the line of a block with other text.
- `cudoc-eleventy` handed to `eleventyConfig.addPlugin` says to pass `createMarkdownRenderer` to `setLibrary` instead of failing inside markdown-it.
- `cudoc check` reads the library `collect` wrote and writes nothing, so checking no longer rebuilds or removes `embeds.json`; run it after collecting.
- The library and its prepared embeds are published together, so a collection or watch pass that fails leaves the last good pair in place. A second writer is refused naming the process that holds the output, and a lock left by a crashed run is recovered.
- `cudoc collect` names every embed it cannot prepare, with its file and block number, in one message, and prints cudoc's own errors without a stack trace.
- `cudoc check` reports an embed that includes itself (`cyclic-embed`), counts ids declared in raw HTML as anchors, and reports a link with a malformed `%` instead of stopping. It resolves embed sources exactly as the build does, applies `select` beside a section named in the source as the build does, and reads an embed's copy after its `replace` rules have rewritten it. So it inspects what is copied and fails where the build fails.
- On VitePress and Eleventy, a diagnostic `cudoc collect` reports for a document with front matter names the line in the file rather than the line in the body.
- On VitePress and Eleventy a document saved with `\r\n` line endings is collected, embedded and rewritten as one saved with `\n`. Its positions and section ranges point into the file's own text rather than into the text markdown-it reads, where collection had stopped with `cannot map processed Markdown back to source`, and a page rendered against the library is matched to it. An Eleventy site no longer refuses every such page as rewritten by another template engine, and `cudoc-markdown-it` exports `markdownItText`, the source as markdown-it reads it with a map of its offsets back to the source.
- Two headings with the same id each keep their own section when embedded, while the duplicate is still reported, and a `replace` rule on such an id is refused instead of rewriting the first section twice.
- A `replace` rule on a section whose heading sits inside another block rewrites the section's text as it reads on its own. A list item's marker and indentation are taken off, so a section in a list item is rewritten into the structure that was collected on every host.
- Where something of the block would stay in the text, the rule is refused, matching or not, with a message that says which. The part that would stay is a quote's or callout's `>`, a footnote's indentation, or the closing line of a component or `:::` container after its last section. `cudoc check` reports that case as `unreplaceable-embed-section`, and the section still embeds without rules.
- A link inside embedded content that names only an anchor or a query points at the document it came from.
- `cudoc collect --watch` also collects again when a directory is renamed or removed, and hands a watcher error to `onError` instead of ending the process.
- On VitePress and Eleventy, whatever cudoc does not change is rendered by the host itself: code highlighting, `<script setup>` and `<style>` blocks, emoji, `[[toc]]`, code groups and the site's own containers, whose content cudoc still reads. A heading whose text slugs to an id written on another heading is numbered past it, and `[[toc]]` links to the ids cudoc settles. VitePress `rewrites` work, a page that combines `<!--@include-->` with an embed fails with a clear message, and diagnostics are printed or passed to `onDiagnostic`.
- Docusaurus keeps the heading ids cudoc settles, so `(#v1.2)` stays `v1.2` there; Nextra still slugs every id, and ids of lowercase letters, digits and hyphens are the same on every host.
- The adapters refuse options that are theirs to set (`host`, `headingIds` and `toc` on Docusaurus and Nextra, `components` on markdown-it) instead of ignoring them.
- Upgrading from 0.5 changes these calls. `createHostPlugins(options, adapter, host)` takes the host, `"docusaurus"` or `"nextra"`, as a required third argument. Paths below `/transforms/table-cell-list` and `/transforms/table-column-layout`, such as `/transforms/table-cell-list/index`, no longer resolve, and `tokensToAst` without `render` throws on a container that is not a callout rather than reading it as one.
- Upgrading from 0.5 also changes these results: `readPreparedEmbeds` returns one cached object shared between calls, so copy a block before changing it. The print pipeline marks an asset with `data.cudocAssets`, a list of `AssetMark`, rather than `data.cudocAsset`. A document's anchor in a bound volume is `cudoc-` followed by `idToken(id)`, so a link into the volume's print HTML for an id holding a `/` changes: `#cudoc-guide%2Fstart` becomes `#cudoc-guide_2f_start`.
- `@cudoment/cudoc/transforms/table-cell-list` and `/transforms/table-column-layout` are explicit entries, and `cudoc-remark` no longer installs `remark-gfm`, `remark-mdx` or `remark-parse`. The type packages the declarations need are dependencies, apart from `@types/markdown-it`, an optional peer of the markdown-it adapters. Every package exports `./package.json`, and `snapshotSource` is no longer exported from `@cudoment/cudoc/node/library`.
- A paper or margin length in `pt`, or a bare number read as millimetres, prints at the same size in PDF as in Word, and heading ids outside ASCII link inside a bound volume. A link to another bound document prints its deployed address under `linkUrls` without upsetting the contents page numbers, and `srcset`, `poster`, `<object>` and SVG image assets are copied. `srcset` is read as browsers read it, so a data URL keeps its comma and an empty candidate is skipped, and a Word link decodes a percent-encoded anchor so it reaches the heading's bookmark.
- Word carries row spans of HTML tables in MDX, within their row group as browsers draw them and `rowspan="0"` included, the start number of a top-level ordered list, task checkboxes and line breaks in cells. It reports a table it drops from a footnote and drops `javascript:` link targets.
- A `CAUTION` callout is drawn in the danger colour in HTML and PDF, as it already was in Word, and the PDF running header and footer take their font, size and colour from the design tokens.
- An authored page break next to a wide table that gets a landscape page, an HTML comment between them or not, no longer leaves a blank page in PDF or Word. A page break that opens a document is dropped in both, so the document's start bookmark and its first block's portrait page survive.
- Review notes accept ISO 8601 dates only and store them in UTC; a damaged saved copy, a malformed share link or a file over the size limit shows a message instead of stopping the panel.
- `CUDOC_SKIP_BROWSER_DOWNLOAD=0` or `false` installs the browser rather than skipping it; like Playwright's own variable, it is compared exactly, so `FALSE` skips.

## 0.5.0

PDF and Word output join the HTML site, with a bound volume, one `page` setting, review notes and a theme switch. Embedded sections are spliced into MDX pages as they compile, a table embed defines its own columns, `roots` collects several directories into one library, `cudoc collect --watch` collects again on every change, and `cudoc-html` becomes `cudoc-export`.

- PDF and Word output beside the HTML site, from one call and one set of design tokens.
- A `cudoc-pagebreak` fence forces a page break in the paginated formats and renders nothing on a site.
- Every document set also exports as one bound file, with cross-document links resolved inside it, opening with a cover and a contents page in both PDF and Word.
- One `page` setting gives PDF and Word the same paper, running header and footer, page breaks before headings, landscape pages for wide tables and printed link addresses.
- `annotations: true` ships a review-note runtime with the HTML site: whoever receives the files can select text or a block, leave notes and hand them back as a file or a share token. `cudoc-export annotations` maps them to Markdown source lines in a facts-only report.
- `themeSwitch: true` adds a System / Light / Dark button to the HTML site's header, remembered per browser; without it the stylesheet keeps following the system setting with no script.
- On an MDX host an embedded section is spliced into the page as it compiles, so the components it contains render through the host's own component mapping and its code blocks reach the host's highlighter. The embed plugin no longer renders an HTML string, `cudoc-remark/runtime` is gone, and `cudoc-remark/loader` keeps a recollection visible to the dev server and the build cache. `cudoc check` reports a copied component whose import stays behind in its source file.
- A table embed can define its own columns: where each cell's text comes from, what it links to and how wide it must stay. A cell's text can come from the section title, its first paragraph, the heading above it, a cell of a table inside it, or a function registered in the collection config. `cudoc check` reports every cell a defined column leaves empty.
- `roots: [{ dir, base }]` collects several directories into one library, each under its own URL prefix, so `/docs/…` and `/terms/…` links, embed sources and exports all mean the same document. `exclude` leaves non-documents out, `private` keeps in-house documents collected and checked but out of exports and datasets, and `externalPaths` tells the checker and the exporter which paths on your domain belong to another application.
- `tableColumnWidths` gives a table column a minimum width by its header text, per section or everywhere, so authored tables need no `<div style>` in their cells; the HTML site, the paginated formats and Word all honour it.
- `ignoreDiagnostics` silences a diagnostic code a project has decided to live with, and `loadLibrary(…, { cache: true })` lets a server reuse the loaded library between requests until the collection changes. What a consumer of the stored trees may rely on under `cudocAstVersion: 1` is now written down.
- `cudoc collect --watch` collects again whenever a document changes, compiling only the documents whose text changed and resolving only the embeds that read them. A `previous` library or preparation gives any collector the same saving, and a document that fails to compile is a message rather than a broken library.
- `cudoc-html` is now `cudoc-export`, which is what it builds.

## 0.4.0

`cudoc check` arrives, embed problems and duplicate heading ids become diagnostics, and the guides are reorganized around choosing a host.

- `cudoc check` finds every broken link, anchor, image and embed across a document set in one pass, from the CLI or as a function.
- Embed problems are reported instead of passing silently, each naming the document and the line: an unrenderable component, a `replace` rule that matches nothing, an unknown key, a block that does not parse.
- A duplicate heading ID is a diagnostic rather than a stop.
- Guides reorganized around choosing a host.

## 0.3.0

Eleventy support arrives, and the standalone HTML and the host stylesheet are rebuilt on redefinable tokens with dark themes.

- Eleventy support, on a markdown-it layer now shared with VitePress.
- Standalone HTML and the host stylesheet rebuilt on redefinable tokens, with dark themes.

## 0.2.0

Shared document normalization, section embedding, AST datasets, VitePress support and standalone HTML export arrive.

- Shared document normalization, section embedding and AST datasets.
- VitePress support, and standalone HTML export alongside any host.

## 0.1.0

The shared AST core moves into `@cudoment/cudoc`.

- The shared AST core moved into `@cudoment/cudoc`, with browser-safe APIs beside the Node entry points.
