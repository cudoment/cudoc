# Reference checking

**English** | [한국어](./check.ko.md) | [All guides](./README.md)

`cudoc check` reports every unresolved reference (link, anchor, image or embed) and every table that does not render as written, in one pass.

The build refuses a broken link one at a time: you fix one, rebuild, and learn about the next. The check walks the whole set, prints everything at once and writes no output.

```sh
cudoc check --config cudoc.config.mjs
```

It resolves through the same code the build uses, so a reference the check accepts is a reference the build can resolve. One exception is a link to a `.md` file on Next.js and Eleventy, which the check accepts as the document it names while those hosts leave it as written, Next.js unless the embed plugin's `localLinks` is on ([Next.js](./next.md#nextjs-specifics), [Eleventy](./eleventy.md#eleventy-specifics)).

## Add it to your build

Run the check between collection and the site build. It reads the library the last collection published and collects nothing, so its configuration only says where that library is and where the documents live: `outDir` (default `.cudoc/documents`), and `sourceRoot` or `roots`, which locate images and other files on disk. Without them a link that names neither a collected document nor a file is not reported either.

Every host guide collects with `cudoc collect`, so the check reads the configuration collection already reads. A site that collects with a script of its own gives the check a configuration naming the same directories:

```js
// cudoc.config.mjs, read by `cudoc check`; the site's own script collects
export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  check: { assetDirs: ["static"] },
}
```

```json
{
  "scripts": {
    "collect": "node collect.mjs",
    "check": "cudoc check --config cudoc.config.mjs",
    "build": "npm run collect && npm run check && docusaurus build"
  }
}
```

Errors exit `1`. Warnings do not, unless you pass `--strict`. Without a collected library the check fails and asks you to collect first, or to pass `--source`.

An embed that cannot resolve stops `cudoc collect` before the check sees it. Collection resolves every embed before it publishes anything, so a missing source or section, a block that does not parse or a cycle stops it. It names each of them with its file and block number in one message and publishes nothing, and the check then reads the last library that did publish. The embed errors below are what the check reports for a library collected without its embeds, as `buildDocuments` publishes it, and for a library handed to [`checkReferences`](#programmatic-use).

## Check during development

Add `--check` before `--` to check each successful collection while the development server runs:

```sh
cudoc dev --config cudoc.config.mjs --check -- next dev
```

The check uses `config.check`, the library and prepared embeds from the successful collection. If another collection finishes before a pending check runs, only the latest is checked. Diagnostics and check errors do not stop the server. Without `--check`, development runs as before.

When a collection fails, the rules that read source text still run over the files on disk, and the report starts with `collection failed; source rules only`. A document MDX cannot compile does not hide them. The next successful collection runs the whole check again and counts what changed.

The first completed check prints the full text report, even when there are no issues. Each later check prints counts of new and resolved issues and the current error and warning totals. It prints details only for new issues, and prints the summary even when nothing changed.

## What it reports

Every issue carries one of these codes and a severity:

| Code                          | Severity | Meaning                                                                                                               |
| ----------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------- |
| `missing-document`            | error    | A local link names no collected document and no file                                                                  |
| `missing-anchor`              | error    | The document exists; that anchor does not                                                                             |
| `missing-asset`               | error    | An image has no file under any collection root or asset directory                                                     |
| `missing-embed-source`        | error    | An embed names a document that was not collected, or a tree a folder with no document it can list                     |
| `missing-embed-anchor`        | error    | The embed source exists; that section, or any selected, does not                                                      |
| `duplicate-anchor`            | error    | Two headings in one document claim the same anchor, even where the host renames the second                            |
| `empty-anchor`                | error    | An anchor marker with no id, left in the heading text                                                                 |
| `invalid-embed-spec`          | error    | An embed block does not parse, or names a key that does not exist                                                     |
| `cyclic-embed`                | error    | An embed copies content that embeds it again, so it never ends                                                        |
| `unmatched-embed-replacement` | warning  | A `replace` rule found nothing to change                                                                              |
| `unreplaceable-embed-section` | error    | A `replace` rule targets a section inside another block whose text, read on its own, is not that section              |
| `empty-embed-cell`            | warning  | A defined table column found nothing in one of its rows                                                               |
| `imported-embed-component`    | error    | An embed copies a component its source file imports for itself                                                        |
| `private-embed-source`        | warning  | A published page copies, tabulates or lists a private document                                                        |
| `excluded-embed-source`       | error    | With `embedSources`, an embed takes content from a document its rules keep off that page                              |
| `embed-crosses-tabs`          | error    | With `embedTabs: "single"`, one copy holds a group of tabs or headings from more than one tab                         |
| `duplicate-embed-section`     | warning  | A page holds one section twice, its own and a copy or two copies                                                      |
| `disallowed-embed-component`  | error    | With `embedComponents`, a copy carries a component the list does not name                                             |
| `unstable-anchor-link`        | warning  | A link depends on a generated anchor that document order can move                                                     |
| `unportable-embed-component`  | warning  | An embed copies a component that HTML export cannot render                                                            |
| `unmatched-tree-order`        | warning  | A tree's `order` names no line of its first level                                                                     |
| `table-column-count`          | error    | A table row has more or fewer cells than its delimiter row, or a header that disagrees makes it no table              |
| `table-unclosed-code`         | error    | A code span in a table cell never closes, usually because a `\|` inside it split the cell                             |
| `path-case-mismatch`          | error    | A link or image names a document or file in other letter case, which only a case-insensitive disk finds               |
| `missing-translation`         | warning  | With translation settings, a document has no counterpart in another language                                          |
| `translation-anchor-mismatch` | warning  | With translation settings, a document lacks an explicit anchor its translation has                                    |
| `translation-visibility`      | warning  | With translation settings, a published document's translation is private                                              |
| `invalid-anchor-format`       | warning  | With `anchorPattern`, an explicit anchor does not match the pattern                                                   |
| `missing-title`               | warning  | With `requireTitle`, a document has neither a `#` heading with text nor a front matter `title`                        |
| `empty-alt`                   | warning  | With `requireAlt`, an image has no alternative text                                                                   |
| `unused-asset`                | warning  | With `unusedAssets`, a file that no document links to or shows                                                        |
| `undefined-variable`          | error    | With `variables`, a `(=name)` marker names no variable the collection defines, so it shows as written                 |
| `undefined-link-reference`    | warning  | With `linkReferences`, a full or collapsed reference names a label no one defines, so it shows as text                |
| `unmatched-table-note`        | warning  | A cell marker has no note, or a note has no reference. Unmarked tables may use one kind of marker for a general note. |
| `forbidden-host`              | error    | With `forbiddenHosts`, a link, image or definition address is on a listed host                                        |
| `forbidden-asset-prefix`      | error    | With `forbiddenAssetPrefixes`, a local address resolves under a listed path                                           |
| `missing-asset-prefix`        | error    | With `requiredAssetPrefix`, an image written as an absolute path is outside the prefix                                |
| `disallowed-callout`          | error    | With `allowedCallouts`, a callout has a type the list leaves out                                                      |
| `forbidden-component`         | error    | With `forbiddenComponents`, a document uses a listed MDX component or raw HTML tag                                    |
| `mdx-expression`              | warning  | With `mdxExpressions`, a document holds a bare MDX expression                                                         |
| `custom-rule`                 | error    | A rule in `rules` reported a finding; the rule sets the severity                                                      |

External URLs are out of scope. Whether `https://example.com` is reachable is a network job with different failure modes, and it belongs in a separate tool.

A link to your own site written as an absolute URL is not external: list the site's origin in `siteOrigins`, and `https://docs.example.com/guide#setup` is checked as `/guide#setup`, document, anchor and file alike.

A path on your own domain that another application serves, such as `/sdk/js/start` beside a documentation site, is out of scope once you list its prefix in `externalPaths`. Without that it is reported as a missing document, because the checker has no other way to know the page exists.

A component's address written as a string, such as `<Button href="../setup.md">`, is checked like a link. `href`, `src`, `poster` and `xlink:href` count when the value looks like an address, such as `guide/help`, `setup.md` or `?tab=2`. `data` counts only as a path or a URL, so `<Chart data="sales" />` and `<Chart data="metrics.cpu" />` are left alone; the attributes [`componentUrlAttributes`](./api-reference/document.md#document-options) names always count. An address written as an expression is not read.

A component's string `id`, such as `<Panel id="demo" />`, is an anchor a link can land on, as a heading's is.

An anchor is a heading's id or an `id` written on an element in raw HTML, such as `<a id="legacy"></a>`. A fragment written percent-encoded, as hosts write a fragment that is not ASCII, matches the same anchor as the decoded one.

A relative link resolves in library coordinates, not on disk. With a single `sourceRoot` the two are the same; with several [roots](./api-reference/node.md#collection) a link like `../../terms/token.md` crosses from one root into another exactly when the bases mirror the directory names. A root-relative link such as `/terms/token.md` names the document under its base directly and always works.

## Reading the output

The report groups issues by document, each with its position, severity, code and the reference as written, followed by an explanation and the checker's suggestions:

```
guide.md
  3:14  error   missing-anchor       reference.md#limit
        reference has no anchor #limit
        available: #reference, #limits, #authentication, #retry
        did you mean: reference.md#limits
  3:46  error   path-case-mismatch   Reference.md#retry
        Reference.md#retry names reference in different letter case. It resolves on a case-insensitive disk such as macOS's and fails on a case-sensitive one, as most servers are.
        did you mean: reference.md#retry
   7:1  error   table-column-count   | `id|key` | string |
        this row has 3 cells where the table has 2, so the last one is dropped. Remove the extra cells, add the column to every row, or escape a | that belongs to the text as \|.
   7:3  error   table-unclosed-code  `id
        a | inside this code span splits the cell, as it does anywhere in a table row, so the span never closes and its backticks show. Write the pipe as \|.

4 errors in 1 of 2 documents
```

`available` lists every anchor the target document really has. `did you mean` adds what the reference most likely meant, written the way you wrote the link, but only when something is spelled close enough. A typo or a change of case has an answer, while a renamed heading usually does not, and then the full list is what you read. A missing document or image gets the same suggestion from the documents and image files that exist. A file name with a space is suggested escaped, as `start%20here.md`, so the suggestion works as a link destination as it stands.

Each document's issues are listed in the order they appear in the file, with coordinates from the original Markdown. Collection strips positions from the stored tree on purpose, because a persisted AST should not carry coordinates that go stale the moment the file is edited, so the checker finds the reference in the source snapshot instead. A reference repeated in one document reports the first occurrence outside code.

## Tables

A table that is wrong never fails a build. The parser keeps as many cells as the delimiter row has, fills a short row with empty cells, and turns a table whose header disagrees with the delimiter row into a paragraph. The checker parses the source with the host's own Markdown parser, micromark or the site's markdown-it. It therefore reads a table in a quote, a list item or a container as the page does, and sees what the page has already absorbed. → [How tables are read](./api-reference/node.md#reference-checking)

Every host splits a row on every `|` that is not escaped as `\|`, inside a code span as much as outside it, so `` `a|b` `` in a cell is two cells, each with a backtick that never closes:

```md
| Field | Type |
| ----- | ---- |
| `id   | key` | string |
```

That row is reported twice, as a row with three cells and as a code span the pipe split, which is one mistake: write `` `id\|key` ``. Text inside a fenced code block and in front matter is not a table.

## Letter case

`Guide.md` and `guide.md` are the same file on macOS and Windows and different files on the servers most sites run on. A link that differs from its target only in letter case therefore works while you write and breaks once deployed. `path-case-mismatch` reports such a link to a document, an image or a file on every disk, with the target's own spelling as the suggestion.

## Translations

List the languages your documents are written in, each by the library path prefix or the id suffix its documents carry, and the checker compares the documents that are the same once those are taken away:

```js
export default {
  sourceRoot: "docs",
  check: {
    translations: [
      { code: "ko", prefix: "ko/" },
      { code: "en", prefix: "en/" },
    ],
  },
}
```

For `guide.md` beside `guide.ko.md`, write `[{ code: "en" }, { code: "ko", suffix: ".ko" }]`: at most one language may have neither, and it takes every document the others do not.

Use named groups when different document sets have their own language paths:

```js
export default {
  sourceRoot: "docs",
  check: {
    translationGroups: [
      {
        name: "guides",
        languages: [
          { code: "ko", prefix: "guides/ko/" },
          { code: "en", prefix: "guides/en/" },
        ],
      },
      {
        name: "terms",
        languages: [
          { code: "ko", prefix: "terms/ko/" },
          { code: "en", prefix: "terms/en/" },
        ],
      },
    ],
  },
}
```

Groups must have unique nonempty names and nonoverlapping language patterns. Language codes may be reused across groups. Set either `translations` or `translationGroups`, not both.

Missing documents, anchors and visibility are compared only within each group, as are the counterparts returned by `cudoc/counterpart`.

The comparison reports three things. A document without a counterpart is `missing-translation`. An explicit anchor one has and its counterpart lacks is `translation-anchor-mismatch`, reported on the one that lacks it, since a link or a language switch that carries `#setup` across lands at the top of a page without it. A published document whose counterpart is private is `translation-visibility`.

A translation in progress is normal, so all three are warnings, and `--strict` or `ignore` decides how much of it a build tolerates.

## The unstable-anchor warning

When two headings share a title, the second one's generated anchor gets a suffix:

```md
## Overview → #overview

## Overview → #overview-1
```

**A link to `#overview-1` does not break when another `## Overview` is inserted above it. It silently points at a different section,** because the suffixes shift. Every host does this, and no checker can catch it afterwards, because the link is still valid.

The warning fires at the only moment the problem can be caught, when the link is written, and only when the unsuffixed anchor is there too: `## Version 2` makes `#version-2` from its own text, and nothing can shift it. An explicit anchor on the target heading removes the problem:

```md
## Overview (#deployment-overview)
```

Silence it for a project that accepts the risk:

```js
export default {
  sourceRoot: "docs",
  check: { ignore: ["unstable-anchor-link"] },
}
```

## The unmatched-replacement warning

A `replace` rule whose `find` matches nothing fails nothing: `replace` adapts an embedded copy for the page it lands on, and the embed quietly shows the source's own wording in a place written to expect something else. Usually the source was reworded and the adaptation was left behind:

```
guide.md
  6:12  warning unmatched-embed-replacement was reworded away
        replacement 1 found no "was reworded away" in what this embed copies from reference, so nothing was changed. The source may have been reworded; literal rules are case-sensitive.
```

Only a rule matching **none** of the selected sections is reported. A rule list applies to every selected section, so a rule aimed at one section of a `depth: 2` selection finds nothing in the others by design. Rules are tested in order, each against what the previous one produced, exactly as the resolver applies them. When a `replace` rewrites an embed nested in the copy, that embed's rules are reported on the page that copies it. → [Find and replace](./embedding.md#find-and-replace)

## The empty-cell warning

A table embed with [defined columns](./embedding.md#define-the-columns-yourself) states what every row must have: a table at a coordinate, a first paragraph, a heading above. When a section lacks it, the resolver renders an empty cell and nothing fails, so the checker says which column, which row and why:

```
guide.md
  4:11  warning empty-embed-cell     /docs/rest-api.md
        column 2 "Method" is empty for the row from docs/rest-api#charge: expected table 0 in docs/rest-api#charge, found 0 tables after skipping those headed "Requirements"
```

Only columns written as mappings are reported. The shorthand `summary` of a section that opens with a table is legitimately blank. A column naming an extractor the configuration does not register is an `invalid-embed-spec` error instead.

A `select` that matches no section of a source is one `missing-embed-anchor` for that source, not an empty cell for each row it would have had. The table has no rows to judge, and the selection is what to fix.

## The unmatched-order warning

A [tree](./embedding.md#draw-a-tree-of-documents)'s `order` puts the names it lists first. An entry that names no line of the first level moves nothing, and the tree silently stays in title order, so the checker names the entry and the titles it could have meant:

```
guides/index.md
  9:11  warning unmatched-tree-order Overveiw
        order names "Overveiw", which is not on the tree's first level, so it moves nothing. An entry matches a document's file name or a line's title.
        available: "Install", "Overview"
```

An entry matches a document's file name without the extension, or a line's title, compared in Unicode NFC. `...` is never reported.

## Malformed embed blocks

An embed block is YAML. One that does not parse, or that names a key cudoc does not have, is reported with the line inside your file rather than inside the block:

```
guide.md
  3:1  error   invalid-embed-spec   embed block 1
       replace[0]: unknown key "regexp". Known keys: find, replace, regex, flags
```

Unknown keys are rejected at all three levels, the block, `select` and each `replace` rule, because an ignored key fails quietly: `regexp` for `regex` would turn a pattern into a literal that matches nothing.

## The cyclic-embed error

An embed whose copied section embeds something that copies the first section back never ends. The checker follows the embeds inside every copied section, as the resolver expands them and after the embed's `replace` rules have rewritten it, and reports the chain at each fence that takes part. Here `guide.md` embeds `reference.md#limits`, which embeds all of `guide.md`:

```
guide.md
  3:1  error   cyclic-embed         embed block 1
       embed block 1 never finishes: reference#limits -> guide#* -> reference#limits. Each embed copies content that embeds the next, back to the first.

reference.md
  5:1  error   cyclic-embed         embed block 1
       embed block 1 never finishes: guide#* -> reference#limits -> guide#*. Each embed copies content that embeds the next, back to the first.

2 errors in 2 of 2 documents
```

`#*` is a whole document. Break the chain by embedding a narrower section, or by moving the shared text into a document that neither embeds.

## The imported-component error

A component the source file `import`s for itself cannot render where the copy lands: the import stays in that file, and the embedding document has no binding for the name, so the page fails to render. A component the host knows by name is fine in an embedded section, because an MDX host renders the copy through its own component mapping. The error is reported beside the portability warning the same copy raises:

```
guide.md
  4:11  warning unportable-embed-component widget.mdx#live
        this embed copies <Chart> out of widget. Neither this host nor standalone HTML export can render them. Keep embedded sections to Markdown, or pass a renderer for each name.
  4:11  error   imported-embed-component widget.mdx#live
        this embed copies <Chart> out of widget, which imports it in its own file. guide has no such import, so the spliced copy cannot render it. Provide the component through the host's shared components, import it in guide as well, or move it out of the embedded section.
```

Provide the component through the host's shared components (`mdx-components.tsx`, an `MDXProvider`, a theme), import it in the embedding document as well, or move it out of the embedded section. The error is not reported when the embedding document imports the same name. A component an embed nested in the copy brings along counts too, imported by its source or by a document it passed through, and the error stands at the page's fence.

## The unportable-component warning

An embed carries a component into a document where HTML export has to render a name it was never given. The component is fine in the document that owns it, because the host that registers it renders it there.

`widget.mdx` holds a component. `guide.md` embeds that section:

````md
```cudoc-embed
sources: [widget.mdx#live]
```
````

Your site renders it, because your site registers `Chart`. `cudoc-export` has no such registry, so it refuses:

```
cudoc: no portable renderer for Chart at line ?
```

The warning moves that failure from export time to check time, and names the component:

```
guide.md
  4:11  warning unportable-embed-component widget.mdx#live
        this embed copies <Chart> out of widget. Neither this host nor standalone HTML export can render them. Keep embedded sections to Markdown, or pass a renderer for each name.
```

It inspects what the embed would actually copy, not the whole source document. A `select` or `includeChildren: false` that leaves the component out keeps the warning quiet, so does a `replace` rule that rewrites the component into prose, and a `render: { type: table }` embed is skipped entirely, because a table copies text and formatting alone. The check reads the copy that collection built with your site's own compiler, so a Docusaurus document with an HTML comment is judged as the site renders it.

An MDX comment, `{/* … */}`, is no component, and every renderer draws nothing for it.

There are two ways out. Keep embedded sections to Markdown, which is what makes a fact reusable in the first place. Or, if both HTML export and the component matter, give the exporter a renderer for each name:

```js
renderDocument(tree, { components: { Chart: (node) => "<figure>…</figure>" } })
```

Silence it for a project that never exports HTML:

```js
export default {
  sourceRoot: "docs",
  check: { ignore: ["unportable-embed-component"] },
}
```

## The duplicate-section warning

A page that holds one section twice gets `duplicate-embed-section` at the copy that repeats it. The section may be the page's own, an earlier copy's, or one an embed nested in a copy brings along. A copy renames its heading ids, but not the `id` a component carries, so the page would repeat that id. Embed the section once, or embed a narrower one. A section a `replace` rule removes from a copy is not on the page and does not count, and a table embed copies no section.

## Embed policies

Four checks state what an embed may take, and a project turns on the ones it wants. They read what collection recorded in `embeds.json` while your site's own compiler built each block: the sections it copies after `replace`, and what embeds nested in a copy bring along. So an anchored source with `select` is judged by the headings it really takes. → [Choosing sections](./embedding.md#choose-sections-inside-a-section)

An `embeds.json` from an earlier version stops `cudoc check` until you collect again. A block with no record cannot be judged, and with a policy set it is an error at its fence under that policy's code. That happens when `checkReferences` gets a library collected with an asynchronous compiler but no preparation. It also happens when a block stops resolving and no error saying why, such as `missing-embed-source`, stands at error. → [Programmatic use](#programmatic-use)

### Private sources

A published page that copies a section from a private document, takes table rows from one or names one in a tree's `sources` gets `private-embed-source`. Content an embed nested in a copy brings along counts too. Preparation still copies it: a private document stays embeddable, and the check is where a project decides. A site whose published pages must pass it raises the code to an error with `severity`.

```js
export default {
  sourceRoot: "docs",
  private: ["internal/**"],
  check: { severity: { "private-embed-source": "error" } },
}
```

### Source rules

`embedSources` says which documents may take content from which, in the glob dialect of `private`, matched against each document's library path, such as `drafts/a.md`. A document a rule's `sources` match may land only on a page its `from` matches, and on no page when `from` is absent or empty. Where several rules match one source, one without `from` forbids it whatever the others allow; otherwise any of them allows it.

```js
check: {
  embedSources: [
    { sources: ["drafts/**"], from: ["drafts/**"] },
    { sources: ["archive/**"] },
  ],
}
```

Here a draft may be embedded only into another draft, and an archived page into nothing. The rules hold for a copy, a table's rows and a tree's lines alike. They hold for every page the content lands on: when a page embeds a section that embeds a draft in turn, the draft lands on that page too and is judged there. Each breach is an `excluded-embed-source` error naming the source, the page and the rules.

### One tab per copy

`embedTabs: "single"` keeps one copy to the content of one tab. A copy whose section holds a whole group of tabs is reported, and so is one whose selected headings stand in different tabs, or some in a tab and some outside every tab. Several anchors or several `sources` in one block count together, so split such a copy into one embed per tab. A group a `replace` rule makes, or one a nested embed brings along, counts as well. The default, `any`, reports nothing.

### Allowed components

`embedComponents` lists the components a copied section may carry, by name, such as `["Infobox", "Chart"]`. When it is given, a copy carrying any other component is a `disallowed-embed-component` error naming each one. The names are those `unportable-embed-component` reports, which that warning still reports beside it. Components an embed nested in the copy brings along count too. A table embed copies no component and is not checked.

## Content rules

Content rules check what documents contain against your site's policy: hosts, asset paths, callouts, components, MDX expressions and rules you write. Each reads the source text, so a collected library and the files on disk give the same issues.

| Option                   | Code                     | Reports                                   |
| ------------------------ | ------------------------ | ----------------------------------------- |
| `forbiddenHosts`         | `forbidden-host`         | An address on a listed host               |
| `forbiddenAssetPrefixes` | `forbidden-asset-prefix` | A local address under a listed path       |
| `requiredAssetPrefix`    | `missing-asset-prefix`   | An absolute image path outside the prefix |
| `allowedCallouts`        | `disallowed-callout`     | A callout type the list leaves out        |
| `forbiddenComponents`    | `forbidden-component`    | A listed MDX component or raw HTML tag    |
| `mdxExpressions`         | `mdx-expression`         | A bare MDX expression, when set to `true` |
| `rules`                  | `custom-rule`            | A finding of a rule you write             |

Only syntax matches. A code block, a code span, an HTML comment and an MDX comment never do, and an MDX file that does not parse is read as Markdown, so its addresses and tags are still found.

One mistake does not hide the rest of a page. A link inside a JSX block of an MDX file that does not parse is still read, and so is the text after a `{` or a tag that never closes. A `<pre>`, `<script>`, `<style>` or `<textarea>` that never closes ends at the next blank line.

### Hosts and asset paths

`forbiddenHosts: ["example.com"]` reports an address on that host or any subdomain of it, and `"*.example.com"` only the subdomains. A port or a `//` address without a scheme makes no difference, and nor do a browser's readings of `https:\\example.com` and `https:example.com`. A name such as `예시.kr` matches whether an address writes it so or in punycode. Links, images, definitions, raw HTML `href` and `src`, and the address attributes of an MDX component are read.

The check resolves character references and surrounding whitespace in HTML addresses. Its report shows the value as written. → [Content rules](api-reference/node.md#content-rules)

`forbiddenAssetPrefixes` lists paths that start with `/`, such as `/internal/`. A relative target counts as the site path it resolves to, so `../internal/a.png` in `guide/a.md` is `/internal/a.png`.

`requiredAssetPrefix: "/public/"` holds every image written as an absolute path to that prefix, whether it is a Markdown image, a raw HTML `<img>` or an MDX `<img src>`. A relative path and a URL are left alone. It takes a list of prefixes too, and any one of them satisfies it.

### Callouts and components

`allowedCallouts: ["note", "warning"]` reads callouts as collection reads them, so `info` is `note` and `danger` is `caution`. `{ exact: ["NOTE", "CAUTION"] }` compares the spelling as written instead, so `[!NOTE]` passes and `[!note]` and `[!INFO]` do not. An editor can offer a quick fix for a similar type, and `--fix` writes `[!note]` as `[!NOTE]`. A host's own directive, container or component knows its names in one case, so neither `--fix` nor the editor offers it another case. Any other shape of the option, `{}` or a misspelt key included, fails the check rather than refuse every callout.

The forms read follow `syntax.callout`, wherever they stand, in a quote or a list item too:

| `syntax.callout` | Forms read                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cudoc`          | `> [!TYPE]` alone                                                                                                                                |
| `host`           | The host's own: `:::type` on Docusaurus and Starlight, `::: type` on VitePress and Eleventy, `> [!TYPE]` on VitePress, and the callout component |
| `both`           | Both rows above                                                                                                                                  |
| `off`            | None, so nothing is read                                                                                                                         |

A callout component without a type uses `note`. An editor offers a type replacement only where it can edit the quoted type value. → [Content rules](api-reference/node.md#content-rules)

`forbiddenComponents: ["Legacy", "iframe"]` names MDX components and raw HTML tags. Each use is reported once at its opening tag's name.

### MDX expressions

`mdxExpressions: true` reports each bare `{...}` in the text or on a line of its own, since a host that reads Markdown shows it as written. The rule skips JSX attribute values, spreads and expressions that contain only comments. It reports code between comments, as in `{/* a */ x /* b */}`. In an MDX file that does not parse, an expression that never closes is reported too.

### Your own rules

`rules` takes synchronous functions, so it needs an `.mjs` configuration. Each rule has a `name` and exactly one function, `source` or `library`.

```js
export default {
  // ...
  check: {
    rules: [
      {
        name: "no-todo",
        source: ({ text, visibleText }) => {
          const at = visibleText.indexOf("TODO")
          if (at < 0) return []
          const lines = text.slice(0, at).split("\n")
          const column = lines.at(-1).length + 1
          const line = lines.length
          return [
            {
              message: "Finish the TODO before publishing",
              reference: "TODO",
              position: {
                start: { line, column },
                end: { line, column: column + 4 },
              },
            },
          ]
        },
      },
      {
        name: "korean-page",
        library: ({ documents }) =>
          documents.flatMap((doc) =>
            doc.id.startsWith("en/") &&
            !documents.some((other) => other.id === `ko/${doc.id.slice(3)}`)
              ? [
                  {
                    sourcePath: `docs/ko/${doc.id.slice(3)}.md`,
                    message: `Write the Korean page of ${doc.id}`,
                  },
                ]
              : [],
          ),
      },
    ],
  },
}
```

`source(file)` reads one document's `id`, `sourcePath`, `format`, `private`, `text`, `visibleText` and `tree`, and also runs when collection fails. `visibleText` is the text with code, raw HTML, JSX tags, `import`, `export` and expressions blanked, offsets kept, and `tree` is absent when the file does not parse at all. `library(library)` reads the collected library and names each finding's document with `documentId`, or a file no document stands for with `sourcePath` from the working directory.

A finding has a `message`, and optionally a `position`, a `reference`, `suggestions`, a `severity` and a `fix`. A `reference` with `suggestions` becomes a quick fix in the editor, and a `position` outside the file fails the check. The rule's own `severity` applies without one, `error` by default, and `severity: { "custom-rule": ... }` overrides every rule. A rule that returns a promise or throws fails the check with its name.

### Fixes

A finding whose right text is known carries a `fix`, `{ text, range? }`: the text that replaces the range, or the finding's `position` without one. A fix with neither fails the check. `cudoc check --fix` writes every fix into its file and reports what it changed, and the editor offers each as a quick fix. A rule of yours gives one this way:

```js
{
  name: "color",
  source: ({ visibleText }) => {
    const at = visibleText.indexOf("colour")
    if (at < 0) return []
    const lines = visibleText.slice(0, at).split("\n")
    const start = { line: lines.length, column: lines.at(-1).length + 1 }
    const end = { line: start.line, column: start.column + 6 }
    return [{ message: "Spell it color", position: { start, end }, fix: { text: "color" } }]
  },
}
```

`--fix` finds every finding again, without the cache, and edits the text the check read. After `cudoc collect` a file edited since is left alone until the next collection, and under `--source` a file edited while the check ran is left alone. Of two fixes that change the same text only the first is made; run the check again for the rest. With `--format json` the result lists the fixes made in `fixed` and each one left, with its reason, in `notFixed`. → [CLI](api-reference/node.md#cli)

A fix written after `cudoc collect` leaves the library behind its file, so collect again before building. Until then an embed of the fixed section shows the old text, and a page with a `cudoc-embed` fence fails the build as stale. The text report ends by saying so, and the JSON result sets `recollect: true`. With `--format github` the fix summary goes to stderr, beside the annotations.

### The cache

The commands keep what the content rules found in `<outDir>.check-cache.json`, beside the library, so a document that has not changed is read but not parsed or checked again. A change to a document, an option, a rule's function text or the configuration file checks it anew, and a document with a finding that carries a fix is always checked anew. A rule that reads another file than the document it is given can keep a stale finding there, so set `cache: false` in `check` for such a rule. → [Content rules](api-reference/node.md#content-rules)

A rule enters the cache by its function text, which does not show the values it closes over. The commands add the configuration file's text, so a constant there counts, but a value from a module it imports does not. A rule made by a factory, or `checkReferences` and `checkSources` called directly, needs a `cacheKey` in `check` that changes with those values, or `cache: false`.

The cache file sits beside `outDir`, not inside it: the default `.cudoc/documents` puts it at `.cudoc/documents.check-cache.json`, which an ignored `.cudoc/` covers. With an `outDir` outside `.cudoc/`, add `<outDir>.check-cache.json` to `.gitignore`, or point `cache` at an ignored file.

### Without a collection

`cudoc check --config cudoc.config.mjs --source` checks the files on disk without a collected library, so it works while a document does not compile. It runs the content rules and the `source` rules, and leaves out every check that needs the library. The language server does the same when a pass fails: it keeps the earlier diagnostics of the other codes and publishes these.

`--source` checks nothing unless `check` sets a content rule or a `source` rule, and its report then says so. Links, anchors and embeds need the library, so check them with `cudoc collect` and then `cudoc check`.

## Options

`check` in your collection configuration takes these options:

| Option                   | Effect                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `ignore`                 | Diagnostic codes to omit. Both source and full checks reject unknown codes                                                     |
| `severity`               | A severity per code in place of its own, such as `{ "unmatched-embed-replacement": "error" }`; an unknown code fails the check |
| `embedSources`           | Rules `{ sources, from? }` naming which documents may be embedded into which, as [above](#source-rules)                        |
| `embedTabs`              | `"single"` keeps one copy to one tab's content, as [above](#one-tab-per-copy); default `"any"`                                 |
| `embedComponents`        | The components a copied section may carry, as [above](#allowed-components)                                                     |
| `assetDirs`              | Extra roots for images, matching your host's `public` or `static`                                                              |
| `externalPaths`          | Root-relative prefixes another app serves on your domain, such as `/sdk`; links into them are not checked                      |
| `siteOrigins`            | Origins your site is served from, such as `https://docs.example.com`; absolute URLs on them are checked                        |
| `translations`           | Languages as `{ code, prefix?, suffix? }`; translations are compared, as [above](#translations)                                |
| `translationGroups`      | Named independent language sets, as [above](#translations)                                                                     |
| `anchorPattern`          | A regular expression every explicit anchor must match whole, such as `[a-z0-9]+(?:-[a-z0-9]+)*`                                |
| `requireTitle`           | Reports a document with neither a `#` heading with text nor a front matter `title`                                             |
| `requireAlt`             | Reports an image without alternative text                                                                                      |
| `unusedAssets`           | Glob patterns from the working directory, such as `public/img/**`; files nothing references are reported                       |
| `forbiddenHosts`         | Hosts no address may point at, as [above](#hosts-and-asset-paths)                                                              |
| `forbiddenAssetPrefixes` | Site paths no local address may start with, as [above](#hosts-and-asset-paths)                                                 |
| `requiredAssetPrefix`    | The prefix every absolute image path must start with, as [above](#hosts-and-asset-paths)                                       |
| `allowedCallouts`        | The callout types a document may use, as [above](#callouts-and-components)                                                     |
| `forbiddenComponents`    | MDX components and raw HTML tags no document may use, as [above](#callouts-and-components)                                     |
| `mdxExpressions`         | `true` reports bare MDX expressions, as [above](#mdx-expressions)                                                              |
| `rules`                  | Your own synchronous rules, as [above](#your-own-rules)                                                                        |
| `cache`                  | A file for the content rules' findings, or `false` to read every document each time, as [above](#the-cache)                    |
| `cacheKey`               | A string the cache keeps findings under, changed with what your rules close over, as [above](#the-cache)                       |
| `withoutBase`            | A function removing your deployment base from a root-relative path, so only an `.mjs` configuration gives it                   |
| `sourceRoot`             | Overrides the library's own root; `roots` does the same for several directories                                                |

A severity set in `severity` is the one the command line, `--strict` and the language server see.

The command line adds six flags:

| Flag              | Effect                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `--format json`   | Prints the full result for CI or an editor                                               |
| `--strict`        | Warnings exit `1` as well                                                                |
| `--format github` | Writes GitHub Actions annotations; → [In GitHub Actions](#in-github-actions)             |
| `--only <glob>`   | Reports only the documents whose file matches; → [In GitHub Actions](#in-github-actions) |
| `--source`        | Checks the files without a collection; → [Without a collection](#without-a-collection)   |
| `--fix`           | Writes the fixes the check found into the files; → [Fixes](#fixes)                       |

## In GitHub Actions

`--format github` writes each issue as a GitHub Actions annotation, so a pull request shows it on the line it is about. Collect first, then check, in one job:

```yaml
# .github/workflows/docs.yml
name: docs
on: [pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: npx cudoc collect --config cudoc.config.mjs
      - run: npx cudoc check --config cudoc.config.mjs --format github
```

Each annotation names the file from the repository root, `GITHUB_WORKSPACE`, and the line and columns of the reference. A guide with two broken links prints this, then the usual last line:

```
::error file=docs/guide.md,line=3,col=14,endLine=3,endColumn=32,title=cudoc missing-anchor::reference has no anchor #limit. Did you mean: reference.md#limits
::error file=docs/guide.md,line=3,col=46,endLine=3,endColumn=54,title=cudoc missing-document::no document or file for setup.md
2 errors in 1 of 2 documents
```

An issue without a position annotates the whole file, and `unused-asset` annotates the unused file itself. The exit code is the same as with the other formats.

`--only <glob>` narrows the report to the documents whose file or folder matches, from the working directory, as `exclude` matches, so `--only drafts` chooses what `drafts` holds. Give it more than once for several patterns. Every reference is still resolved against the whole library, so a chosen page that links to another one is checked as usual. The output and the exit code count only the chosen documents' issues, `unused-asset` is left out, and the summary's document and reference counts stay the whole library's.

A step that checks only what a pull request changed passes each changed file as one `--only`, a file at the top as `./name.md`, since `name.md` alone matches that name in every folder. A pattern cannot climb out of the working directory and a document outside it is never chosen, so run the check from a folder that holds every root to choose a document in a root such as `../shared`.

## For coding agents

A coding agent fixes references reliably when it collects before every check. The check reads the library the last collection published, so checking again without collecting reports the old state. `--format json` prints the full result, and each issue carries:

| Field                    | Meaning                                                                        |
| ------------------------ | ------------------------------------------------------------------------------ |
| `code`, `severity`       | What is wrong, and whether it fails the run                                    |
| `sourcePath`, `position` | The document's library path, and the line and column range of the reference    |
| `reference`              | The reference as written in the source                                         |
| `message`                | The explanation the text format prints                                         |
| `suggestions`            | Replacements for `reference` that fix the issue, nearest first, when any exist |
| `available`              | The anchors or names the target really has                                     |

`cudoc init --agents` adds reference-checking instructions to the site root's `AGENTS.md` when automatic setup is available. Name a different Markdown file with `--agents CLAUDE.md`.

Add the printed instructions by hand when init sends them to manual setup. A kept setup file with different contents also sends the instructions to manual setup. → [Automatic setup conditions](./api-reference/node.md#cli)

To add the instructions by hand, copy the block below into a Markdown file outside the folders your site collects, publishes or replaces. Check that those folders have no symbolic links that lead to the file. Use your package manager and your site's script names in place of the `npm` commands as needed.

```md
## Checking documentation references

- After editing documents, run `npm run collect`, then `npm run --silent check -- --format json`, whose output is the JSON alone.
- When collection fails, fix the error it names first. A missing embed source or section stops it, and a check then reads the previous library.
- Always collect again before checking again; the check reads the last collection.
- `sourcePath` is the document's path in the library. Under `roots` in `cudoc.config.mjs`, drop the `base` of the root it starts with and join the rest to that root's `dir`; under `sourceRoot`, join it to that folder, and `check.roots` or `check.sourceRoot` take their place when set. An `unused-asset` issue names its file from the working directory.
- For each issue with a `position`, open that file there and fix `reference`. `suggestions` and `available` name targets that exist, not the one the author meant: open the target, compare each candidate's heading and text with the sentence around `reference`, and ask the author when it stays unclear.
- An `unused-asset` issue has no `position`: link the file it names from a document, or delete the file.
- Repeat until a check of every document, without `--only`, exits 0. Do not silence a code in `check.ignore` to make it pass.
```

### One pass, from a broken anchor to exit 0

This record follows the block on a site of two documents, run as written. `docs/api/guide.md` links the retry limit with `../limits.md#limit`, an anchor that does not exist, and `docs/limits.md` has the sections `#limits` (requests per second) and `#limit-retries` (retries after a 429). `npm run --silent check -- --format json` prints this and exits 1:

```json
{
  "issues": [
    {
      "code": "missing-anchor",
      "severity": "error",
      "message": "limits has no anchor #limit",
      "reference": "../limits.md#limit",
      "available": ["top", "limits", "limit-retries"],
      "suggestions": ["../limits.md#limits"],
      "documentId": "api/guide",
      "sourcePath": "api/guide.md",
      "position": {
        "start": {
          "line": 3,
          "column": 63,
          "offset": 80
        },
        "end": {
          "line": 3,
          "column": 81,
          "offset": 98
        }
      }
    }
  ],
  "documentCount": 2,
  "checkedReferences": 1
}
```

The first suggestion, `#limits`, is the nearest id by spelling, and it is the request limit. The agent opens `docs/limits.md`, which the root and `sourcePath` give, and finds that the heading "Retries after a 429" matches the sentence about retrying. It writes `../limits.md#limit-retries`, runs `npm run collect` again, and the check prints `"issues": []` and exits 0.

## Programmatic use

`checkReferences` runs the same check on a library you pass it, and `formatCheckResult` writes the result as the command line prints it. Pass the library's preparation as well, as `collectDocuments` returns it, so the embed policies read what the host build splices:

```js
import { collectDocuments } from "@cudoment/cudoc/node/watch"
import { checkReferences } from "@cudoment/cudoc/node/check"
import { formatCheckResult } from "@cudoment/cudoc/node/report"

const { library, prepared } = await collectDocuments(config)
const result = checkReferences(
  library,
  { ignore: ["unstable-anchor-link"] },
  prepared,
)
if (result.issues.length) console.log(formatCheckResult(result))
```

It is useful beside a watcher: [`watchDocuments`](./api-reference/node.md#watching), which `cudoc collect --watch` runs, reports every pass through `onPass`, and a site can check the pass's library there. → [Node API reference](./api-reference/node.md#reference-checking)

## In your editor

`cudoc lsp` is the same check as a language server over stdin and stdout, for any editor that runs one:

```sh
cudoc lsp --config cudoc.config.mjs
```

When the editor connects, and after every save, it collects the library incrementally from the configuration `cudoc collect` reads, as `cudoc collect --watch` does, and checks it with the configuration's `check` options. Each issue appears on its line in its file, and a correction the check suggests, a near document name, variable or letter case, is offered as a quick fix that replaces just the reference. An issue's own [fix](#fixes) comes first, while the file is saved as checked.

With `translations` or `translationGroups` configured, the request `cudoc/counterpart` returns the other languages' versions of a document, for a command that opens the translation beside it.

An editor that watches files for the server, as VS Code does, also starts a pass when a file changes on disk, as a checkout changes it. A file the server writes itself, in `outDir`, starts none, and neither does a build folder such as `.next` or `_site`, or the library of another site open in the same workspace.

A document that does not compile, or an embed whose source is gone, stops the collection. The editor then shows the reason as an error on that line, and the other documents keep the issues of the last check.

Give it the configuration the site collects with, compiler included. Every host guide's `cudoc.config.mjs` is that configuration: its default export is the collector's whole configuration, with the `check` options beside it. It names `compiler` and `compilerId` on every host but Next.js, whose `host: "next"` collects without them.

The server writes the library to `outDir` as collection always does, so a site's build reads what the editor last checked. Given a check-only file, whose compiler differs from the one the library was collected with, it collects nothing and logs an error naming both, rather than replace the library the site reads. The refusal needs that library in `outDir`: in a fresh clone, or after `.cudoc` is deleted, the server collects with the file it is given, so build the site once first.

### In VS Code

The cudoc extension, `cudoment.cudoc`, runs this server for you; it has no server of its own. Its package, `cudoc-<version>.vsix`, is attached to each `vscode-v<version>` [release](https://github.com/cudoment/cudoc/releases). Install it with **Extensions: Install from VSIX…** or `code --install-extension cudoc-1.10.2.vsix`.

It starts one server for each workspace folder that holds the configuration file, from that file's folder, with the `@cudoment/cudoc` the project installs. That package has to be 1.2.0 or later, and Node.js 22 or later runs it. Two settings say where to look:

| Setting            | Default            | Meaning                                                    |
| ------------------ | ------------------ | ---------------------------------------------------------- |
| `cudoc.configPath` | `cudoc.config.mjs` | The configuration module, relative to the workspace folder |
| `cudoc.nodePath`   | `node`             | The Node.js executable that runs the server                |

The extension stays off in Restricted Mode, because the configuration imports and runs the site's compiler; trust the workspace to start it. A folder without the file is left alone, and any other reason is written to the **cudoc** output channel and shown once as a notification.

Without a `compiler` in the configuration's default export, the extension starts only when `host` is `markdown`, `html` or `next`. Nothing in a file that names neither tells a plain Markdown site's configuration from a check-only file like the one in [Add it to your build](#add-it-to-your-build), so it starts nothing. Add `host: "markdown"` on a plain Markdown site. On any other site, give the file the `compiler` and `compilerId` the site collects with, as the host guides do.

The Command Palette has three cudoc commands:

- **cudoc: Restart Language Server** starts every server again, after the configuration or the installed package changes.
- **cudoc: Open Translation** opens the active document's translation beside it, through `cudoc/counterpart`.
- **cudoc: Show Output** shows the servers' log and the reasons a folder has none.

## What it does not do

Three things stay outside the check:

- **External link reachability.** Out of scope, as above.
- **Checking unsaved text.** The check reads files from disk, so it runs on save, in the editor as well as in `cudoc check`. For a check after every change outside an editor, call `checkReferences` from `onPass`.
- **Guessing a fix.** `--fix` writes only a fix whose text is known. A likely correction, a near name for instance, stays a quick fix the author picks.
