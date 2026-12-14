/**
 * Splits the documents of a `cudoc dataset` into one chunk per section and
 * writes them to `chunks.json` as `{ id, text, source, embeds? }`.
 *
 *   node chunk.mjs [--config dataset.config.mjs] [--collection cudoc.config.mjs] [--out chunks.json]
 *
 * The rules use the AST before projection. Projection supplies only `text`.
 *
 * - A heading opens a chunk whose id is `<document>#<anchor>`, one inside
 *   a quote or a list too, since collection makes a section of each. The anchor is
 *   the heading's id in the collected tree, read by `getHeadingAnchorId`.
 *   A heading without an id gets a slug made from its text.
 * - Text before the first heading, and the text under a `#` title that comes
 *   first, form the lead chunk, whose id is the document id alone.
 *   Collection refuses a document id that holds `#`, so the first `#` in a
 *   chunk id always ends the document.
 *   An embed of the title records the lead chunk's id. An embed records the chunks
 *   of every section it selects in the source before `replace`, including
 *   subsections unless `includeChildren` excludes them.
 * - A chunk holds the text from its heading up to the next heading of any
 *   depth, so a parent section and its child sections share no sentence.
 * - Every embed block needs its prepared block in the library's current
 *   `embeds.json`, found by its original number and body. Collection writes
 *   that file only when every source of every block resolved, so the
 *   prepared block is the proof that the embed resolved.
 * - With `embeds: "keep"`, a `cudoc-embed` block adds no text, wherever it
 *   sits, a quote or a list included. The ids of the sections it copies go
 *   into the chunk's `embeds`.
 * - With `embeds: "expand"`, the prepared blocks are spliced in as a host
 *   build splices them. A node carrying `data.cudoc.embedded` is a copy
 *   from another document and is left out, with its subtree. A copied
 *   heading opens no chunk, so the text after the copy stays in the chunk
 *   the embed block sits in.
 * - A code block keeps its text, fenced with its language.
 * - A section with no body text or embeds before projection yields no chunk.
 */

import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { isDeepStrictEqual, parseArgs } from "node:util"
import { projectAst } from "@cudoment/cudoc/dataset"
import {
  embedKey,
  expandPreparedEmbeds,
  readPreparedEmbeds,
} from "@cudoment/cudoc/node/prepare-embeds"
import {
  parseEmbedBlock,
  resolveDocumentReference,
  resolveTree,
} from "@cudoment/cudoc/node/resolve-embed"
import { resolveRoots, sourceFileOf } from "@cudoment/cudoc/node/roots"
import {
  collectSections,
  findSectionEnd,
  getHeadingAnchorId,
  getNodeText,
} from "@cudoment/cudoc/query"

const { values: args } = parseArgs({
  options: {
    config: { type: "string", default: "dataset.config.mjs" },
    out: { type: "string", default: "chunks.json" },
    collection: { type: "string", default: "cudoc.config.mjs" },
  },
})

const load = async (file) =>
  (await import(pathToFileURL(path.resolve(file)).href)).default
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"))

const dataset = await load(args.config)
const collection = await load(args.collection)
const library = dataset.library ?? path.dirname(dataset.inputDir)
const manifest = readJson(path.join(dataset.outDir, "manifest.json"))
const { embeds, projection } = manifest
if (embeds !== "keep" && embeds !== "expand")
  throw new Error("Rebuild the dataset: missing or invalid embeds mode")
if (!projection || typeof projection !== "object" || Array.isArray(projection))
  throw new Error("Rebuild the dataset: missing or invalid projection options")

const roots = resolveRoots(collection)
const libraryManifest = readJson(path.join(library, "manifest.json"))
const sourcePaths = new Map(
  libraryManifest.documents.map((doc) => [doc.id, doc.sourcePath]),
)
const sourceTrees = new Map()
/** The source text collection took a snapshot of, with its hash. */
const snapshotOf = (id) => readJson(path.join(library, "sources", `${id}.json`))
// Tree embeds can list documents outside the dataset. Read their collected
// ASTs on demand, and let section lookups reuse the same nodes as the chunker.
const sourceLibrary = {
  configuration: libraryManifest.configuration,
  options: libraryManifest.options,
  documents: libraryManifest.documents.map((doc) => ({
    ...doc,
    get tree() {
      if (!sourceTrees.has(doc.id))
        sourceTrees.set(
          doc.id,
          readJson(path.join(library, "documents", `${doc.id}.json`)),
        )
      return sourceTrees.get(doc.id)
    },
    get source() {
      return snapshotOf(doc.id)
    },
  })),
}

const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")

/** The first # separates the document from the optional anchor. */
const chunkIdOf = (documentId, anchor = null) =>
  anchor === null ? documentId : `${documentId}#${anchor}`

const isCopy = (node) => Boolean(node.data?.cudoc?.embedded)
const isEmbed = (node) => node.type === "code" && node.lang === "cudoc-embed"

/** The library and source text a document's preparation must match. */
const preparedTarget = (documentId) => ({
  outDir: library,
  documentId,
  source: snapshotOf(documentId).text,
})

const preparedBlocks = new Map()
/**
 * The embed a fence states, once its prepared block is found. This is the
 * check a host build makes before it splices a block in: `readPreparedEmbeds`
 * throws unless `embeds.json` belongs to this library and this document's
 * source, and the key names the fence by its number and body. The block's
 * records are not read; the chunker takes its sections from the source ASTs.
 */
const preparedSpec = (documentId, value, index) => {
  if (!preparedBlocks.has(documentId)) {
    const { outDir, source } = preparedTarget(documentId)
    preparedBlocks.set(
      documentId,
      readPreparedEmbeds(outDir, documentId, source).blocks,
    )
  }
  if (!preparedBlocks.get(documentId)[embedKey(documentId, value, index)])
    throw new Error(
      `Recollect the documents: no prepared block for ${documentId} embed ${index}`,
    )
  return parseEmbedBlock(value, documentId, index)
}

const originalTree = (id, hash) => {
  const stored = fs.readFileSync(
    path.join(dataset.inputDir, `${id}.json`),
    "utf8",
  )
  if (crypto.createHash("sha256").update(stored).digest("hex") !== hash)
    throw new Error(`Rebuild the dataset: ${id} has changed since projection`)

  const tree = JSON.parse(stored)
  if (embeds === "keep") {
    sourceTrees.set(id, tree)
    return tree
  }

  return expandPreparedEmbeds(tree, () => preparedTarget(id))
}

/** Map original nodes to their projected text inputs. */
const projectedNodesOf = (id, original, projected) => {
  const mismatch = `Rebuild the dataset: projected AST for ${id} does not match its source`
  if (!isDeepStrictEqual(projectAst(original, projection), projected))
    throw new Error(mismatch)

  const retained = (node) =>
    !projection.excludeNodeTypes?.includes(node.type) &&
    !(
      node.type?.startsWith("mdxJsx") &&
      node.name &&
      projection.excludeComponents?.includes(node.name)
    )
  const projectedNodes = new Map()
  const pair = (node, result) => {
    const children = (node.children ?? []).filter(retained)
    if (
      node.type !== result?.type ||
      children.length !== (result.children?.length ?? 0)
    )
      throw new Error(mismatch)
    projectedNodes.set(node, result)
    children.forEach((child, index) => pair(child, result.children[index]))
  }
  pair(original, projected)
  return projectedNodes
}

/** Collection numbers every embed fence in document order. */
const embedNumbersOf = (tree) => {
  const numbers = new Map()
  const visit = (node) => {
    if (isEmbed(node)) numbers.set(node, numbers.size + 1)
    for (const child of node.children ?? []) visit(child)
  }
  visit(tree)
  return numbers
}

/** Source anchors take priority over fallback slugs, even on later headings. */
const originalAnchorsOf = (tree) => {
  const anchors = new Map()
  const visit = (node) => {
    if (isCopy(node)) return
    if (node.type === "heading") {
      const anchor = getHeadingAnchorId(node)
      if (anchor !== undefined) anchors.set(node, anchor)
      return
    }
    for (const child of node.children ?? []) visit(child)
  }
  visit(tree)
  return anchors
}

/** Code needs its own fence or embed handling, and copies supply no text. */
const needsBlockText = (node) =>
  node.type === "code" ||
  isCopy(node) ||
  (node.children ?? []).some(needsBlockText)

const fencedCode = (node) => {
  let longest = 2
  for (const [run] of node.value.matchAll(/`+/g))
    longest = Math.max(longest, run.length)
  const fence = "`".repeat(longest + 1)
  return `${fence}${node.lang ?? ""}\n${node.value}\n${fence}`
}

const chunks = []
const pendingEmbeds = []
// The ids of chunks with no text of their own, kept only for their embeds.
const bare = new Set()
/** Each document's original headings and their chunk anchors (null for the lead). */
const headingsOf = new Map()
for (const { id: documentId, hash } of manifest.documents) {
  const tree = originalTree(documentId, hash)
  const projected = readJson(
    path.join(dataset.outDir, "documents", `${documentId}.json`),
  )
  // The file the document was collected from, from the working directory,
  // found through the roots as collection finds it, `roots` or `sourceRoot`.
  const sourcePath = sourcePaths.get(documentId)
  if (!sourcePath || typeof sourcePath !== "string")
    throw new Error(
      `Recollect the documents: missing or invalid sourcePath for ${documentId}`,
    )
  const sourceFile = sourceFileOf(roots, sourcePath)
  if (!sourceFile)
    throw new Error(
      `Check the collection roots: no source file for ${sourcePath}`,
    )
  const source = path
    .relative(process.cwd(), sourceFile)
    .split(path.sep)
    .join("/")
  const anchors = originalAnchorsOf(tree)
  const reserved = new Set(anchors.values())
  const used = new Set()
  const projectedNodes = projectedNodesOf(documentId, tree, projected)
  const embedNumbers = embeds === "keep" ? embedNumbersOf(tree) : null
  const headings = new Map()
  headingsOf.set(documentId, headings)
  let current = {
    anchor: null,
    title: "",
    parts: [],
    embeds: [],
    hasBody: false,
  }
  const sections = [current]

  /** Read projected text while recording the original block's contribution. */
  const blockText = (node) => {
    if (isCopy(node)) return ""
    if (isEmbed(node)) {
      if (embedNumbers)
        current.embeds.push(
          preparedSpec(documentId, node.value, embedNumbers.get(node)),
        )
      return ""
    }
    const textNode = projectedNodes.get(node)
    if (node.type === "code") {
      current.hasBody ||= node.value !== undefined
      return textNode?.value === undefined ? "" : fencedCode(textNode)
    }
    if (needsBlockText(node))
      return node.children.map(blockText).filter(Boolean).join("\n")
    current.hasBody ||= Boolean(getNodeText([node]).trim())
    return textNode ? getNodeText([textNode]).trim() : ""
  }

  /** Whether a subtree includes a heading of the document itself. */
  const hasHeading = (node) =>
    !isCopy(node) &&
    (node.type === "heading" || (node.children ?? []).some(hasHeading))
  // Collection makes a section of every heading, one inside a quote or a
  // list too, so each opens a chunk; the text around it in that block goes
  // to the chunk it falls in.
  const walk = (node, ancestors) => {
    if (isCopy(node)) return
    if (node.type !== "heading") {
      if (node.children?.some(hasHeading)) {
        const parents = [...ancestors, node]
        node.children.forEach((child) => walk(child, parents))
        return
      }
      const text = blockText(node)
      if (text) current.parts.push(text)
      return
    }
    const anchor = anchors.get(node)
    const titleNode = projectedNodes.get(node)
    const title = titleNode ? getNodeText([titleNode]).trim() : ""
    const parent = ancestors.at(-1)
    // The leading `#` title sits at the top, or in the `header` element a
    // host such as Docusaurus wraps it in.
    const top =
      parent === tree ||
      (ancestors.length === 2 && parent.data?.hName === "header")
    if (!headings.size && top && node.depth === 1) {
      current.title = title
    } else {
      const base = anchor ?? slug(getNodeText([node]).trim())
      let unique = base
      for (
        let n = 1;
        used.has(unique) || (unique !== anchor && reserved.has(unique));
        n++
      )
        unique = `${base}-${n}`
      used.add(unique)
      current = {
        anchor: unique,
        title,
        parts: [],
        embeds: [],
        hasBody: false,
      }
      sections.push(current)
    }
    headings.set(node, current.anchor)
  }
  tree.children.forEach((child) => walk(child, [tree]))

  for (const section of sections) {
    if (!section.hasBody && !section.embeds.length) continue
    const id = chunkIdOf(documentId, section.anchor)
    if (!section.hasBody) bare.add(id)
    const chunk = {
      id,
      text: [section.title, ...section.parts].filter(Boolean).join("\n\n"),
      source,
    }
    chunks.push(chunk)
    if (section.embeds.length)
      pendingEmbeds.push({ chunk, documentId, specs: section.embeds })
  }
}

function* headingsIn(nodes) {
  for (const node of nodes) {
    if (node.type === "heading") yield node
    else if (node.children) yield* headingsIn(node.children)
  }
}

const sectionQueries = new Map()
/** Carry each source heading's chunk anchor through the slices collectSections clones. */
const sectionQueryFor = (document, headings) => {
  if (!sectionQueries.has(document.id)) {
    const parents = new Map()
    const tag = (node, parent) => {
      if (headings.has(node)) {
        const heading = { ...node, chunkAnchor: headings.get(node) }
        parents.set(heading, parent)
        return heading
      }
      if (!node.children) return node
      const branch = { ...node }
      branch.children = node.children.map((child) => tag(child, branch))
      return branch
    }
    sectionQueries.set(document.id, { tree: tag(document.tree), parents })
  }
  return sectionQueries.get(document.id)
}

const selectedSections = ({ tree, parents }, anchor, select) => {
  if (!anchor) return collectSections(tree, select)
  if (
    ["anchors", "titles", "depth"].every((key) => select?.[key] === undefined)
  )
    return collectSections(tree, { ...select, anchors: [anchor] })

  // Filters apply within the anchored sibling range, before adding any
  // referenced definitions that may live elsewhere in the source document.
  const scope = new Set()
  for (const { heading } of collectSections(tree, { anchors: [anchor] })) {
    const parent = parents.get(heading)
    const start = parent.children.indexOf(heading)
    const end = findSectionEnd(parent, start, heading.depth)
    for (const nested of headingsIn(parent.children.slice(start, end)))
      scope.add(nested)
  }
  return collectSections(tree, select).filter(({ heading }) =>
    scope.has(heading),
  )
}

function* listedDocuments(nodes) {
  for (const node of nodes) {
    yield node.documentId
    yield* listedDocuments(node.children)
  }
}

const sourceChunkIds = (documentId, spec) => {
  const { sources, select, render } = spec
  if (render?.type === "tree") {
    // Only the lines' document IDs matter. Titles need no custom extractors.
    return [
      ...listedDocuments(
        resolveTree(
          sourceLibrary,
          { ...spec, render: { ...render, columns: ["title"] } },
          { documentId },
        ),
      ),
    ].map((id) => chunkIdOf(id))
  }

  const table = render?.type === "table"
  return sources.flatMap((source) => {
    const { document, anchor } = resolveDocumentReference(
      sourceLibrary,
      source,
      documentId,
    )
    const headings = headingsOf.get(document.id)
    if (!headings) return []
    const toId = (chunkAnchor) => chunkIdOf(document.id, chunkAnchor)
    if (!anchor && !select) {
      const anchors = table ? [null] : [null, ...headings.values()]
      return anchors.map(toId)
    }
    const query = sectionQueryFor(document, headings)
    return selectedSections(query, anchor, select)
      .flatMap((section) =>
        table ? [section.heading] : [...headingsIn(section.tree.children)],
      )
      .map(({ chunkAnchor }) => chunkAnchor)
      .filter((chunkAnchor) => chunkAnchor !== undefined)
      .map(toId)
  })
}

// A selected section without a chunk of its own has no ID to link.
const chunkIds = new Set(chunks.map((chunk) => chunk.id))
for (const { chunk, documentId, specs } of pendingEmbeds)
  chunk.embeds = [
    ...new Set(
      specs
        .flatMap((spec) => sourceChunkIds(documentId, spec))
        .filter((id) => chunkIds.has(id)),
    ),
  ]

// A section whose only content is an embed whose source is not in the
// dataset is left with neither text nor embeds, and yields no chunk after
// all; a chunk that named it names it no more, which can empty it too.
for (let dropped = true; dropped;) {
  dropped = false
  for (let i = chunks.length - 1; i >= 0; i--) {
    const chunk = chunks[i]
    if (chunk.embeds && !chunk.embeds.length) delete chunk.embeds
    if (bare.has(chunk.id) && !chunk.embeds) {
      chunks.splice(i, 1)
      chunkIds.delete(chunk.id)
      dropped = true
    }
  }
  for (const chunk of chunks)
    if (chunk.embeds)
      chunk.embeds = chunk.embeds.filter((id) => chunkIds.has(id))
}

fs.writeFileSync(args.out, `${JSON.stringify(chunks, null, 2)}\n`)
console.log(
  `${args.out}: ${chunks.length} chunks from ${manifest.documents.length} documents (embeds: ${embeds})`,
)
