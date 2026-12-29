import { withPlaces, type FailurePlace } from "./failures.js"
import fs from "node:fs"
import path from "node:path"
import type { Root } from "mdast"
import type { DocumentNode } from "../document.js"
import type { Library } from "./library.js"
import { causeOf } from "./report.js"
import { hash, safePath } from "./storage.js"
import { snapshotText } from "./snapshot-text.js"
import { embedTraces, type EmbedProvenance } from "./embed-trace.js"

/** The text of every `cudoc-embed` block, in the order they are numbered. */
const embedValues = (node: DocumentNode): string[] => [
  ...(node.type === "code" && node.lang === "cudoc-embed"
    ? [node.value ?? ""]
    : []),
  ...(node.children ?? []).flatMap(embedValues),
]

/** The `embeds.json` layout this version writes and reads. */
export const PREPARED_EMBEDS_SCHEMA_VERSION = 3

export type PreparedEmbeds = {
  schemaVersion: typeof PREPARED_EMBEDS_SCHEMA_VERSION
  configuration: string
  sourceHashes: Record<string, string>
  blocks: Record<string, Root>
  /**
   * The documents each block read, by block key: the sources named in its
   * fence and in every embed nested in them. `["*"]` marks a block where it
   * or an embed nested in it ran an extractor that may read the whole
   * library; a block whose extractors were all made by `rowExtractor` lists
   * only the documents it read.
   */
  dependencies: Record<string, string[]>
  /**
   * What each block took, by block key, resolved with the library's own
   * compiler: every fence that ran, nested ones as the copy held them after
   * `replace`, and every document, section, rule match, tab and component
   * that lands on the page. `checkReferences` judges the embed policies by
   * it.
   */
  provenance: Record<string, EmbedProvenance>
}
export const embedKey = (documentId: string, value: string, index: number) =>
  `${documentId}:${index}:${hash(value)}`

export type PrepareEmbedsOptions = {
  /**
   * The result of an earlier preparation. A block is taken from it unresolved
   * when the configuration, the set of documents, the embedding document and
   * every document the block depends on are unchanged.
   */
  previous?: PreparedEmbeds
}

/**
 * Whether blocks may be taken from a previous preparation at all: the same
 * configuration and the same set of documents. A document added or removed
 * changes what links inside any block resolve to, so nothing is reused then.
 */
const reusableBlocks = (
  library: Library,
  previous: PreparedEmbeds | undefined,
): PreparedEmbeds | undefined => {
  if (
    !previous ||
    previous.schemaVersion !== PREPARED_EMBEDS_SCHEMA_VERSION ||
    previous.configuration !== library.configuration ||
    typeof previous.dependencies !== "object" ||
    typeof previous.provenance !== "object"
  )
    return undefined
  const ids = library.documents.map((document) => document.id).sort()
  const known = Object.keys(previous.sourceHashes).sort()
  if (ids.length !== known.length || ids.some((id, i) => id !== known[i]))
    return undefined
  return previous
}

/**
 * Run after collection and before the host build. No asynchronous compiler is
 * needed at render time.
 *
 * Every block is resolved before anything is written, so one pass names every
 * embed that cannot be prepared, each with its document and block number: a
 * single failure as an error whose `cause` is the resolver's, and several as
 * one `AggregateError` whose message lists them. Nothing is written when any
 * block fails.
 */
export async function prepareEmbeds(
  library: Library,
  outDir = ".cudoc/documents",
  options: PrepareEmbedsOptions = {},
): Promise<PreparedEmbeds> {
  const { resolveEmbedAsync, parseEmbedBlock } =
    await import("./resolve-embed.js")
  const prepared: PreparedEmbeds = {
    schemaVersion: PREPARED_EMBEDS_SCHEMA_VERSION,
    configuration: library.configuration,
    sourceHashes: {},
    blocks: {},
    dependencies: {},
    provenance: {},
  }
  const previous = reusableBlocks(library, options.previous)
  const hashes = new Map(
    library.documents.map((document) => [document.id, document.source.hash]),
  )
  const unchanged = (id: string) =>
    previous !== undefined && previous.sourceHashes[id] === hashes.get(id)
  const failures: {
    block: string
    sourcePath: string
    embed: NonNullable<FailurePlace["embed"]>
    error: unknown
  }[] = []
  for (const document of library.documents) {
    prepared.sourceHashes[document.id] = document.source.hash
    let index = 0
    const collect = async (node: DocumentNode): Promise<void> => {
      if (node.type === "code" && node.lang === "cudoc-embed") {
        const number = ++index
        const key = embedKey(document.id, node.value!, number)
        const stored = previous?.blocks[key]
        const dependencies = previous?.dependencies[key]
        const provenance = previous?.provenance[key]
        if (
          stored &&
          dependencies &&
          provenance &&
          unchanged(document.id) &&
          !dependencies.includes("*") &&
          dependencies.every(unchanged)
        ) {
          prepared.blocks[key] = stored
          prepared.dependencies[key] = dependencies
          prepared.provenance[key] = provenance
          return
        }
        let result: Root
        const context = { documentId: document.id, prefix: `embed-${number}` }
        const trace: EmbedProvenance = { fences: [], takes: [] }
        embedTraces.set(context, trace)
        try {
          result = await resolveEmbedAsync(
            library,
            parseEmbedBlock(
              node.value!,
              document.id,
              number,
              library.embedPresets,
            ),
            context,
          )
        } catch (error) {
          failures.push({
            block: `${document.sourcePath}, embed ${number}`,
            sourcePath: document.sourcePath,
            embed: {
              number,
              values: embedValues(document.tree as unknown as DocumentNode),
              text: document.source.text,
              mdx: document.source.format === "mdx",
            },
            error,
          })
          return
        }
        prepared.blocks[key] = result
        prepared.provenance[key] = trace
        prepared.dependencies[key] = Array.isArray(
          result.data?.cudocDependencies,
        )
          ? (result.data.cudocDependencies as string[])
          : ["*"]
      }
      for (const child of node.children ?? []) await collect(child)
    }
    await collect(document.tree as unknown as DocumentNode)
  }
  // The resolver names what is missing; the block that asked for it is named
  // here, where the document and the block number are known.
  const reason = (error: unknown) =>
    (error instanceof Error ? error.message : String(error)).replace(
      /^cudoc: /,
      "",
    )
  // An editor shows the message alone, and a list of failures has room for one
  // cause each, so both say why themselves. A single failure keeps its cause
  // on the error, which the command prints after it.
  const why = (error: unknown) => {
    const text = reason(error)
    const cause = causeOf(error)
    return cause && !text.includes(cause) ? `${text}: ${cause}` : text
  }
  const failed = failures.map(({ sourcePath, embed, error }) => ({
    sourcePath,
    embed,
    message: why(error),
  }))
  if (failures.length === 1) {
    const [{ block, error }] = failures as [(typeof failures)[number]]
    throw withPlaces(
      new Error(`cudoc: ${block}: ${reason(error)}`, { cause: error }),
      failed,
    )
  }
  if (failures.length > 1)
    throw withPlaces(
      new AggregateError(
        failures.map((failure) => failure.error),
        `cudoc: ${failures.length} embeds could not be prepared:\n${failures
          .map(({ block, error }) => `  ${block}: ${why(error)}`)
          .join("\n")}`,
      ),
      failed,
    )
  const temporary = path.join(outDir, `embeds.${process.pid}.tmp`)
  try {
    fs.writeFileSync(temporary, JSON.stringify(prepared))
    fs.renameSync(temporary, path.join(outDir, "embeds.json"))
  } finally {
    fs.rmSync(temporary, { force: true })
  }
  return prepared
}

type PreparedFiles = {
  stamp: string
  prepared: PreparedEmbeds
  manifest: { configuration: string; documents: { id: string; hash: string }[] }
}
const readFiles = new Map<string, PreparedFiles>()

/**
 * The `code` of an error that says the prepared embeds are not usable yet or
 * any more: `CUDOC_EMBEDS_MISSING` when `embeds.json` does not exist,
 * `CUDOC_EMBED_STALE` when it was prepared from other sources or another
 * configuration, and `CUDOC_EMBED_BLOCK_MISSING` when it has no block for a
 * fence. A development server that compiles a page before the collector
 * publishes waits on these; a build fails on them.
 */
export type PreparedEmbedsErrorCode =
  "CUDOC_EMBEDS_MISSING" | "CUDOC_EMBED_STALE" | "CUDOC_EMBED_BLOCK_MISSING"

const preparedError = (
  code: PreparedEmbedsErrorCode,
  message: string,
): Error & { code: PreparedEmbedsErrorCode } =>
  Object.assign(new Error(message), { code })

/** Whether an error is one of the prepared-embeds errors, by its `code`. */
export const isPreparedEmbedsError = (
  error: unknown,
): error is Error & { code: PreparedEmbedsErrorCode } =>
  error instanceof Error &&
  [
    "CUDOC_EMBEDS_MISSING",
    "CUDOC_EMBED_STALE",
    "CUDOC_EMBED_BLOCK_MISSING",
  ].includes((error as { code?: string }).code ?? "")

/** What identifies a file's content without reading it: its inode, size and time. */
const stampOf = (file: string) => {
  const stat = fs.statSync(file)
  return `${stat.ino}:${stat.size}:${stat.mtimeMs}`
}

/**
 * Reads the prepared embeds a host compiles a page with, checked against the
 * page's own source and against the library they were prepared from.
 *
 * A host asks once per page, or once per block, so the two files are parsed
 * once and kept while neither changes on disk; publishing replaces both, so a
 * new collection is read on the next call. The result is shared between
 * calls: a caller copies a block before putting it in its own tree.
 */
export function readPreparedEmbeds(
  outDir: string,
  documentId: string,
  source: string,
): PreparedEmbeds {
  const file = path.join(outDir, "embeds.json")
  if (!fs.existsSync(file))
    throw preparedError(
      "CUDOC_EMBEDS_MISSING",
      "cudoc: prepared embeds not found; collect documents and run prepareEmbeds before building the host",
    )
  const manifestFile = path.join(outDir, "manifest.json")
  const key = path.resolve(outDir)
  const stamp = `${stampOf(file)}|${stampOf(manifestFile)}`
  let files = readFiles.get(key)
  if (!files || files.stamp !== stamp) {
    files = {
      stamp,
      prepared: JSON.parse(fs.readFileSync(file, "utf8")),
      manifest: JSON.parse(fs.readFileSync(manifestFile, "utf8")),
    }
    readFiles.set(key, files)
  }
  const { prepared: result, manifest } = files
  if (
    result.schemaVersion !== PREPARED_EMBEDS_SCHEMA_VERSION ||
    result.configuration !== manifest.configuration ||
    result.sourceHashes[documentId] !== hash(source) ||
    manifest.documents.some((doc) => result.sourceHashes[doc.id] !== doc.hash)
  )
    throw preparedError(
      "CUDOC_EMBED_STALE",
      `cudoc: stale prepared embeds for ${documentId}; recollect documents`,
    )
  return result
}

/** The embedding document a host is compiling, as `expandPreparedEmbeds` needs it. */
export type PreparedTarget = {
  /** Where the library and its `embeds.json` were published. */
  outDir: string
  documentId: string
  /** The document's source as collected, which the preparation must match. */
  source: string
}

/**
 * Replaces every `cudoc-embed` fence in `tree` with its prepared block, in
 * document order, the way a host build does. The tree is modified in place
 * and returned. `target` is read when the first fence is met, so a document
 * with no embeds needs no library at all; a function defers the work of
 * finding it until then. `onBlock` sees each block's copy before it is
 * spliced in.
 */
export function expandPreparedEmbeds(
  tree: Root,
  target: PreparedTarget | (() => PreparedTarget),
  onBlock?: (block: Root, documentId: string) => void,
): Root {
  planPreparedEmbeds(tree, target, onBlock).apply()
  return tree
}

/**
 * Finds every fence's prepared block, as `expandPreparedEmbeds` does,
 * without changing `tree`, and returns how to splice them: `apply()` does
 * it, once. A block that is missing or stale throws here, leaving the tree
 * as it was, so a caller that waits for a preparation can plan again.
 */
export function planPreparedEmbeds(
  tree: Root,
  target: PreparedTarget | (() => PreparedTarget),
  onBlock?: (block: Root, documentId: string) => void,
): { apply(): void } {
  let resolved: PreparedTarget | undefined
  let prepared: PreparedEmbeds | undefined
  let index = 0
  // Every block is found before the first fence is replaced, so a block that
  // is missing leaves the tree as it was and the call can be made again.
  const blocks = new Map<DocumentNode, DocumentNode[]>()
  const find = (node: DocumentNode) => {
    for (const child of node.children ?? []) {
      if (child.type !== "code" || child.lang !== "cudoc-embed") {
        find(child)
        continue
      }
      resolved ??= typeof target === "function" ? target() : target
      prepared ??= readPreparedEmbeds(
        resolved.outDir,
        resolved.documentId,
        resolved.source,
      )
      const block =
        prepared.blocks[embedKey(resolved.documentId, child.value!, ++index)]
      if (!block)
        throw preparedError(
          "CUDOC_EMBED_BLOCK_MISSING",
          `cudoc: prepared embed missing in ${resolved.documentId}; recollect documents`,
        )
      const copy = structuredClone(block)
      onBlock?.(copy, resolved.documentId)
      blocks.set(child, copy.children as unknown as DocumentNode[])
    }
  }
  const splice = (node: DocumentNode) => {
    if (!node.children) return
    node.children = node.children.flatMap((child) => {
      const replacement = blocks.get(child)
      if (replacement) return replacement
      splice(child)
      return [child]
    })
  }
  find(tree as unknown as DocumentNode)
  return { apply: () => splice(tree as unknown as DocumentNode) }
}

/**
 * A stored document with its prepared embeds spliced in, as a host build
 * renders it: every `cudoc-embed` fence replaced by its block, each block's
 * top-level nodes marked with `data.cudoc.embedded`.
 *
 * Reads `documents/<id>.json` and `sources/<id>.json` from the library in
 * `outDir`, and `embeds.json` only when the document embeds something. The
 * preparation is checked against the collected source snapshot the way
 * `expandPreparedEmbeds` checks a host's page, so a stale `embeds.json`
 * fails rather than splicing old content. A private document is read like
 * any other; leaving it out is the caller's decision. Returns a new tree.
 */
export function readExpandedDocument(outDir: string, documentId: string): Root {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(outDir, "manifest.json"), "utf8"),
  ) as { documents?: { id: string }[] }
  if (!manifest.documents?.some((document) => document.id === documentId))
    throw new Error(`cudoc: missing document ${documentId} in ${outDir}`)
  const tree = JSON.parse(
    fs.readFileSync(safePath(outDir, `documents/${documentId}.json`), "utf8"),
  ) as Root
  return expandPreparedEmbeds(tree, () => ({
    outDir,
    documentId,
    source: snapshotText(outDir, documentId),
  }))
}
