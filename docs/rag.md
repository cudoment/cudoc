# Retrieval tutorials

**English** | [한국어](./rag.ko.md) | [All guides](./README.md)

LangChain, LlamaIndex and an MCP server read one `chunks.json` and answer with the ID of the section that owns the fact.

None of the three links cudoc, calls a model or needs a key. Each installs on its own from its lockfile and reads only the chunks file, so it runs with no network once installed.

## Build the chunks

The tutorials read the `chunks.json` that the [RAG example](../examples/rag/package.json) writes from its two documents. The example links the repository's packages, so the first two commands install and build them from the repository root. Each block on this page starts from the repository root. → [Embeds in a chunked index](./dataset.md#embeds-in-a-chunked-index)

```sh
npm ci
npm run build
cd examples/rag
npm ci
npm run build
```

`guide.md` embeds the limits section of `reference.md`, and the sentence stays in one chunk only. A question about limits should therefore return `reference#limits` first, the section that owns the sentence.

## LangChain

The [LangChain tutorial](../examples/rag/langchain/query.mjs) loads each chunk as a `Document` into a `MemoryVectorStore`. The embedding is word hashing, defined in the file.

```sh
cd examples/rag/langchain
npm ci
npm start
```

It prints the three closest sections for two questions, a limits question first:

```text
How many requests can a key send in a minute?
  1. reference#limits (docs/reference.md)
  2. guide#first-request (docs/guide.md)
  3. reference#retry (docs/reference.md)
What does a failed request return?
  1. reference#errors (docs/reference.md)
  2. guide#first-request (docs/guide.md)
  3. reference (docs/reference.md)
```

A real embedding model replaces `WordHashEmbeddings` with that model's LangChain `Embeddings` class, and the store and the chunks stay as they are.

## Copies against embeds

Pasted copies put the same sentence in several chunks, and a copy can tie with the section that owns it, or come before it. The `copied/` folder holds the same two documents with the limits section pasted into the guide instead of embedded. `npm run build:copied` chunks it into `chunks.copied.json`:

```sh
cd examples/rag
npm run build:copied
cd langchain
node query.mjs --chunks ../chunks.copied.json
```

The pasted copy, `guide#limits`, holds the same text as `reference#limits`, so the two tie. In this order the copy comes first, and either way one sentence takes two of the three places:

```text
How many requests can a key send in a minute?
  1. guide#limits (copied/guide.md)
  2. reference#limits (copied/reference.md)
  3. guide#first-request (copied/guide.md)
What does a failed request return?
  1. reference#errors (copied/reference.md)
  2. guide#first-request (copied/guide.md)
  3. reference (copied/reference.md)
```

| Corpus                    | Chunks | Chunks holding "sixty requests a minute" |
| ------------------------- | ------ | ---------------------------------------- |
| `docs/`, embedded         | 6      | `reference#limits`                       |
| `copied/`, pasted by hand | 8      | `guide#limits`, `reference#limits`       |

The example shows embedded sections only. A sentence that someone retyped elsewhere stays a second copy, which `cudoc check` does not find.

## LlamaIndex

The [LlamaIndex tutorial](../examples/rag/llamaindex/query.py) passes each chunk to `BM25Retriever` as one `TextNode`, so nothing is split again. It needs [uv](https://docs.astral.sh/uv/), and `uv.lock` pins every Python package.

```sh
cd examples/rag/llamaindex
uv sync --locked
uv run query.py
```

It prints the three best BM25 matches for the same two questions:

```text
How many requests can a key send in a minute?
  1. reference#limits (docs/reference.md)
  2. reference#retry (docs/reference.md)
  3. guide#first-request (docs/guide.md)
What does a failed request return?
  1. reference#errors (docs/reference.md)
  2. guide#first-request (docs/guide.md)
  3. reference (docs/reference.md)
```

To rank by meaning, build a `VectorStoreIndex` over the same nodes with an embedding model in place of the BM25 retriever.

## MCP server

The [MCP server](../examples/rag/mcp/server.mjs) serves the chunks over stdio with two read-only tools. `search_sections(query)` ranks sections by the words they share with the query, and `get_section(id)` returns one section. Its stdout carries protocol messages only.

```sh
cd examples/rag/mcp
npm ci
npm start
```

`npm start` runs [`client.mjs`](../examples/rag/mcp/client.mjs), which starts the server as a child process, searches and reads the first result:

```text
tools: search_sections, get_section
search_sections: reference#limits (docs/reference.md)
get_section:
Limits

Each key may send sixty requests a minute.
```

An MCP client registers the server as the command `node server.mjs <chunks.json>`, with absolute paths. To search by meaning, `search_sections` scores sections by an embedding model's vectors in place of shared words.

## Chunk your own documents

`chunk.mjs` imports only `@cudoment/cudoc`, so it chunks a site's collected library without this repository, on each of the six hosts. Copy it into the site, beside the `cudoc.config.mjs` that `cudoc init` or a host guide wrote, and add a dataset configuration:

```js
// dataset.config.mjs
export default {
  inputDir: ".cudoc/documents/documents",
  outDir: ".cudoc/dataset",
}
```

Then collect, write the dataset and chunk it. The `chunks.json` it writes is what the three tutorials read:

```sh
npx cudoc collect --config cudoc.config.mjs
npx cudoc dataset --config dataset.config.mjs
node chunk.mjs
```

`chunk.mjs` reads the roots from `cudoc.config.mjs` and the source paths from the library manifest to name each chunk's source file. Use `--collection` to name another collection configuration.

Keep the collected ASTs and library manifest in both modes. For documents with embeds, also keep `embeds.json` and their source snapshots under `sources/`, since the chunker requires each embed's prepared block from an `embeds.json` that matches them. In `"keep"`, the chunker reads each embed's selected chunk IDs from the source AST. It uses the projected AST only for `text`. → [Chunk the example](./dataset.md#chunk-the-example)
