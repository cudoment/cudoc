# AST datasets

**English** | [한국어](./dataset.ko.md) | [All guides](./README.md)

`cudoc dataset` writes a filtered copy of the compiled documents, as AST JSON with a manifest, for indexing or another downstream consumer.

Dataset generation reads AST JSON, not Markdown, and does not modify its input. It does not create a search engine or a link monitor.

## Collect first

Complete [document collection](./embedding.md#set-up-collection). The dataset input is `.cudoc/documents/documents`, which contains the AST files, rather than the library root with manifests and source snapshots.

Create `dataset.config.mjs`:

```js
export default {
  inputDir: ".cudoc/documents/documents",
  outDir: ".cudoc/dataset",
  excludeNodeTypes: ["code"],
  excludeComponents: ["InternalNote"],
  stripProperties: ["position"],
  projectionId: "search-v1",
}
```

Run:

```sh
npx cudoc dataset --config dataset.config.mjs
```

Read the filtered ASTs from `.cudoc/dataset/documents/` and the document list from `.cudoc/dataset/manifest.json` in your consumer. Use a dedicated output directory separate from the input.

## Choose content

The options in `dataset.config.mjs` choose the documents, remove nodes and name the projection:

| Option                                | Effect                                                                             |
| ------------------------------------- | ---------------------------------------------------------------------------------- |
| `documents: ["guide/start"]`          | Include exact relative document IDs without extensions                             |
| `library: ".cudoc/documents"`         | Read root bases and private documents from the library the ASTs were copied from   |
| `scopes: ["en", "ko"]`                | Include documents whose scope segment matches                                      |
| `excludeNodeTypes: ["code"]`          | Remove matching nodes and their subtrees recursively                               |
| `excludeComponents: ["InternalNote"]` | Remove MDX JSX nodes with those component names                                    |
| `stripProperties: ["position"]`       | Remove named properties recursively                                                |
| `projectionId: "search-v1"`           | Identify this consumer's projection policy                                         |
| `embeds: "expand"`                    | Splice every embed in as the host build does, where the default `"keep"` leaves it |

With the default `embeds: "keep"`, the ASTs are the documents as collected, and an embed is not expanded in them. It stays a `code` node with `lang: "cudoc-embed"` whose value names its sources, so a fact shared through embeds appears once, in the document that owns it. A consumer that wants a page as readers see it follows the block's `sources` to that section. `excludeNodeTypes: ["code"]` removes the block along with every other code block.

With `embeds: "expand"`, each page is the one readers see, every block spliced in from the library's `embeds.json`. So the dataset needs the library and its prepared embeds, which `cudoc collect` writes, and fails without either. A private document stays out, but a public page that copies it carries the copied text. → [Datasets](./api-reference/node.md#datasets)

By default the dataset leaves out the documents collected under a `private` pattern and nothing else, and naming one in `documents` is an error. If both `documents` and `scopes` are provided, both must match. A document's scope is the first segment after its root's base, so `docs/ko/guide` and `terms/ko/token` collected under bases `docs` and `terms` both belong to `ko`. Both rules read the library `inputDir` belongs to, or `library` when the ASTs were copied out of it. In a directory of ASTs without a library, the scope is the first path segment and nothing is private.

`type` and `children` cannot be stripped, and a component already normalized into Markdown nodes is no longer selected by its original JSX name.

Versioned input is required by default. Use `requireVersion: false` only when intentionally consuming an unversioned AST corpus; structural validation still applies.

For documents written with the `docs` host profile's table components, spread `docsDatasetProjection` from `@cudoment/cudoc/dataset` into your configuration. The preset excludes `Table` and its child components `TableHeader`, `TableBody`, `TableRow`, `TableHead` and `TableCell`. It also excludes `DocDataEmbed` and keeps ordinary Markdown tables.

The output directory's contents are replaced only after every file is written, so a failed run leaves the previously published dataset in place. Check that the command succeeded rather than that a manifest exists.

See [projection APIs and manifest](./api-reference/node.md#datasets) for programmatic use and [projectAst](./api-reference/document.md#projection) for an in-memory transform.

## Embeds in a chunked index

`embeds` decides whether a fact one document embeds from another appears once in the dataset or in both documents. Take `reference.md` with a `## Limits (#limits)` section and a `guide.md` that embeds it:

````md
# Guide

Before you start, know the limits.

```cudoc-embed
sources: [reference.md#limits]
```
````

With `"keep"`, `guide.json` ends with the block itself, and the sentence about limits is only in `reference.json`. The example below shows some children of the root in `guide.json`.

```json
[
  {
    "type": "heading",
    "depth": 1,
    "children": [{ "type": "text", "value": "Guide" }]
  },
  {
    "type": "paragraph",
    "children": [
      { "type": "text", "value": "Before you start, know the limits." }
    ]
  },
  {
    "type": "code",
    "lang": "cudoc-embed",
    "value": "sources: [reference.md#limits]"
  }
]
```

With `"expand"`, the copy takes the block's place, and each node spliced in at the top carries `data.cudoc.embedded`, whose `render` is `section`, `table` or `tree`:

```json
[
  {
    "type": "heading",
    "depth": 1,
    "children": [{ "type": "text", "value": "Guide" }]
  },
  {
    "type": "paragraph",
    "children": [
      { "type": "text", "value": "Before you start, know the limits." }
    ]
  },
  {
    "type": "heading",
    "depth": 2,
    "data": {
      "hProperties": { "id": "embed-1-1-limits" },
      "cudoc": {
        "kind": "heading",
        "explicitId": true,
        "embedded": { "render": "section" }
      }
    },
    "children": [{ "type": "text", "value": "Limits" }]
  },
  {
    "type": "paragraph",
    "data": { "cudoc": { "embedded": { "render": "section" } } },
    "children": [
      { "type": "text", "value": "Each key may send sixty requests a minute." }
    ]
  }
]
```

cudoc does not split documents into chunks; the consumer does, and the choices below are its own:

| Choice                    | What to do                                                                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| One chunk per fact        | Use `"keep"`, and resolve a block's `sources` to the owning section when a chunk should point at it                               |
| Pages as readers see them | Use `"expand"`, and drop or down-weight nodes with `data.cudoc.embedded` when a search should not return the same text twice      |
| Where a chunk ends        | Split at headings: a copied section starts with its own heading, so a split there keeps the copy whole                            |
| Derived tables and trees  | Nodes with `render` `table` or `tree` are built from other sections' headings and cells, not written text, and are often left out |

### Chunk the example

The [RAG example](../examples/rag/package.json) splits a dataset at headings in [`chunk.mjs`](../examples/rag/chunk.mjs), with Node and `@cudoment/cudoc` alone. It follows these rules:

| Case                           | Rule                                                                                                                                                                                                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Text before the first heading  | Forms the lead chunk with the text under a leading `#` title, at the top or in the `header` element Docusaurus wraps it in, and its ID is the document ID                                                                                                                |
| Nested headings                | A chunk ends at the next heading of any depth, so a parent section and its child share no sentence                                                                                                                                                                       |
| A heading in a quote or a list | Opens a chunk too, since collection makes a section of it and an embed can name it                                                                                                                                                                                       |
| A heading's anchor             | Reads the original heading's ID with `getHeadingAnchorId` from `@cudoment/cudoc/query`, including IDs stored in an `Anchor` component. If the API returns no ID, the chunker makes one from the heading text and adds a numeric suffix when it conflicts with another ID |
| An embed block under `"keep"`  | Adds no text and puts the selected source chunk IDs in `embeds`                                                                                                                                                                                                          |
| A copied node under `"expand"` | Is left out with its subtree, recognised by `data.cudoc.embedded`                                                                                                                                                                                                        |
| An ordinary code block         | Keeps its text and any retained language, fenced by more backticks than any run in it                                                                                                                                                                                    |

The AST before projection determines chunk boundaries, IDs and `embeds` in both modes. The chunker reads headings, anchors, embed blocks and copy markers from that AST. It uses the projected nodes only to write `text`. A removed subtree contributes no text, even if it contains a heading or all of a chunk's body.

With `"keep"`, the chunker uses the embed's sources and selection options to find sections in the collected source AST before `replace`. It includes child sections without anchors unless `includeChildren: false` excludes them. A table points to the sections that supply its rows, and a tree points to the lead chunks of the documents it lists.

With `"expand"`, the chunker splices in the prepared blocks with `expandPreparedEmbeds`, as a host build does, and skips each subtree whose copy marker shows a copy. In either mode it compares the dataset AST with a fresh projection.

Each embed block needs its prepared block, which the chunker finds in `embeds.json` by the block's original number and body. The file must match the library and the document's source snapshot, as `readPreparedEmbeds` checks. Collection writes it only when every source of every block resolves, so the block alone shows the resolution and the chunker reads no `provenance`. A missing or stale `embeds.json`, a missing block or a projection mismatch stops the chunker before it writes the output file, preserving any previous chunks. → [Prepared embeds](./api-reference/node.md#prepared-embeds)

A lead chunk's ID is the document ID, and a section's ID appends `#` and its anchor, as in `reference#limits`. Each ID in `embeds` follows the same rule. Collection refuses a document ID that holds `#`, so the first `#` in a chunk ID always separates the document from the anchor. → [Collection](./api-reference/node.md#collection)

`npm run build` in `examples/rag` collects, writes the dataset and runs `chunk.mjs`. The sentence about limits appears once, in `reference#limits`.

````json
[
  {
    "id": "guide",
    "text": "Guide\n\nBefore you start, know the limits.",
    "source": "docs/guide.md",
    "embeds": ["reference#limits", "reference#retry"]
  },
  {
    "id": "guide#first-request",
    "text": "First request\n\nSend one request and read the JSON it returns.",
    "source": "docs/guide.md"
  },
  {
    "id": "reference",
    "text": "Reference\n\nThe service answers every request with JSON.",
    "source": "docs/reference.md"
  },
  {
    "id": "reference#limits",
    "text": "Limits\n\nEach key may send sixty requests a minute.",
    "source": "docs/reference.md"
  },
  {
    "id": "reference#retry",
    "text": "Retry\n\nWait until the minute ends, then send the request again.\n\n```sh\ncurl --retry 3 https://api.example.com/v1/items\n```",
    "source": "docs/reference.md"
  },
  {
    "id": "reference#errors",
    "text": "Errors\n\nA failed request returns a status code and a message.",
    "source": "docs/reference.md"
  }
]
````

`npm run build:expand` writes `chunks.expand.json` from an `"expand"` dataset as well, and its chunks are the same without `embeds`. Three retrievers read `chunks.json` without linking cudoc. → [Retrieval tutorials](./rag.md)
