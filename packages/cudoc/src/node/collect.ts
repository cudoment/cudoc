/**
 * Collection without publication.
 *
 * `buildDocuments` compiles every source and publishes the library in one
 * call. A pass that also prepares embeds needs the two apart: the library is
 * compiled first, the embeds are resolved against it, and only then is
 * anything written, so a pass that fails part-way leaves the previous output
 * whole. This module holds the compiling half and the writer the publication
 * calls; it is not a package entry point.
 */

import { slug } from "github-slugger"
import fs from "node:fs"
import { compileFailure } from "./failures.js"
import { createRequire } from "node:module"
import path from "node:path"
import type { Heading, Root } from "mdast"
import { visit } from "unist-util-visit"
import { compileDocument, type CompiledDocument } from "../markdown.js"
import type { DocumentNode, DocumentOptions } from "../document.js"
import {
  LIBRARY_SCHEMA_VERSION,
  PAGES_SCHEMA_VERSION,
  type PageEntry,
} from "./reader.js"
import {
  checkEmbedPresets,
  extractorFingerprint,
  extractorProblem,
  isRowExtractor,
  type TableExtractor,
} from "./resolve-embed.js"
import {
  findSectionEnd,
  getHeadingAnchorId,
  sliceSectionAt,
} from "../internal/core/query/sections.js"
import { buildExportedAst, resolveExportAstOptions } from "./export-ast.js"
import {
  hash,
  posix,
  realPath,
  safePath,
  sourceFiles,
  writeJson,
} from "./storage.js"
import { globMatcher } from "./glob.js"
import { libraryPath, resolveRoots, type ResolvedRoot } from "./roots.js"
import { documentDescription, documentTitle } from "../metadata.js"
import { capturedImage } from "../document.js"
import { imageSize, type ImageInfo } from "./image-size.js"
import { resolveLocalTarget } from "./local-target.js"
import { nfc } from "./tree.js"
import type {
  AsyncDocumentCompiler,
  BuildDocumentsOptions,
  Library,
  SourceSnapshot,
  StoredDocument,
} from "./library.js"

export { LIBRARY_SCHEMA_VERSION, PAGES_SCHEMA_VERSION } from "./reader.js"
export type { PageEntry } from "./reader.js"

/** A compiled library and what publishing it needs. */
export type Collection = {
  library: Library
  outDir: string
  /** The source directories, which the output may not overlap. */
  inputs: string[]
  /** Writes the library's files into a directory, normally a staging one. */
  write(dir: string): void
}

type SourceEntry = {
  file: string
  sourcePath: string
  id: string
  format: "md" | "mdx"
  private: boolean
}

/**
 * This package's version. Another release may normalize the same source into
 * a different tree, so a document collected by one is never reused by another.
 */
const CUDOC_VERSION = (
  createRequire(import.meta.url)("../../package.json") as { version: string }
).version

/**
 * The hash that identifies a collection's settings: everything that changes
 * a stored document other than its own source text. Both builders and the
 * reuse check compute it from the same options, so a document is taken from
 * a previous library only when this build would have produced it the same way.
 */
function configurationHash(
  options: Omit<BuildDocumentsOptions, "compiler" | "outDir" | "previous"> & {
    compiler?: unknown
    outDir?: string
    previous?: unknown
  },
): string {
  if (
    options.embedLinks !== undefined &&
    options.embedLinks !== "relative" &&
    options.embedLinks !== "route"
  )
    throw new TypeError("cudoc: embedLinks must be route or relative")
  const {
    sourceRoot,
    roots: givenRoots,
    exclude,
    private: privatePatterns,
    extractors,
    embedPresets,
    embedLinks,
    routeBase = "/",
    routeSuffix = "",
    routes = {},
    compilerId,
    compiler: _compiler,
    outDir: _outDir,
    previous: _previous,
    // What collection writes beside the documents, not how it compiles them.
    imageSizes: _imageSizes,
    assetDirs: _assetDirs,
    ...documentOptions
  } = options
  const roots = resolveRoots({ sourceRoot, roots: givenRoots })
  return hash(
    JSON.stringify({
      options: documentOptions,
      embedLinks,
      routeBase,
      routeSuffix,
      routes,
      roots: roots.map((root) => root.base),
      exclude: exclude ?? [],
      private: privatePatterns ?? [],
      extractors: extractorIdentity(extractors),
      ...(embedPresets === undefined
        ? {}
        : { embedPresets: canonical(checkEmbedPresets(embedPresets)) }),
      compilerId: compilerId ?? "cudoc-markdown-v1",
      cudoc: CUDOC_VERSION,
    }),
  )
}

/** The documents of a previous library this build may take as they are, by id. */
function reusableDocuments(
  previous: Library | undefined,
  configuration: string,
): Map<string, StoredDocument> | undefined {
  if (!previous || previous.configuration !== configuration) return undefined
  return new Map(previous.documents.map((document) => [document.id, document]))
}

/** The stored document to reuse for a source, when its text and place are unchanged. */
function storedDocument(
  reusable: Map<string, StoredDocument> | undefined,
  entry: SourceEntry,
  text: string,
): StoredDocument | undefined {
  const stored = reusable?.get(entry.id)
  if (
    !stored ||
    stored.sourcePath !== entry.sourcePath ||
    stored.source.hash !== hash(text)
  )
    return undefined
  return stored
}

/**
 * Where a document is served when `routes` does not say: `routeBase`, the id
 * and `routeSuffix`. With directory URLs, an empty or `/` suffix, an `index`
 * document is served at its directory, as Docusaurus, Nextra, Eleventy and
 * the App Router all serve it, so `guide/index` is `/guide/` and not
 * `/guide/index`. A suffix such as `.html` names files, and there the index
 * keeps its own name.
 */
export function defaultRoute(
  id: string,
  routeBase: string,
  routeSuffix: string,
  host?: string,
): string {
  // Astro's content loader slugs each part of the path: `FAQ.md` is `/faq/`.
  if (host === "starlight")
    id = id
      .split("/")
      .map((part) => slug(part))
      .join("/")
  const base = routeBase.replace(/\/$/, "")
  const directory =
    routeSuffix === "" || routeSuffix === "/"
      ? id.match(/^(?:(.*)\/)?index$/)
      : null
  if (directory) return `${base}/${directory[1] ? `${directory[1]}/` : ""}`
  // Eleventy leaves out a name its folder repeats: `api/api.md` is `/api/`.
  if (host === "eleventy" && routeSuffix === "/") {
    const parts = id.split("/")
    if (parts.at(-1) === parts.at(-2)) id = parts.slice(0, -1).join("/")
  }
  return `${base}/${id}${routeSuffix}`
}

/**
 * Whether an entry met while walking `root` is another root's directory.
 *
 * Collection walks every root, so the directory of a root nested in another
 * would be walked twice and its files collected under both bases. The outer
 * walk leaves it to the root that owns it. Both spellings are compared, so a
 * nested root configured through a symlink, or a symlink in the tree that
 * leads to a root, is recognized too. The walk refuses any other symlink, so
 * an entry's real path is the root's real path followed by its own, and only
 * a symlink needs resolving.
 */
function nestedRootEntry(
  roots: readonly ResolvedRoot[],
  root: ResolvedRoot,
): (relative: string) => boolean {
  const others = roots.filter((other) => other !== root)
  if (!others.length) return () => false
  const dirs = new Set(
    others.flatMap((other) => [other.dir, realPath(other.dir)]),
  )
  const real = realPath(root.dir)
  return (relative) => {
    const parts = relative.split("/")
    const entry = path.join(root.dir, ...parts)
    if (dirs.has(entry) || dirs.has(path.join(real, ...parts))) return true
    try {
      return fs.lstatSync(entry).isSymbolicLink() && dirs.has(realPath(entry))
    } catch {
      return false
    }
  }
}

/** A path as a message names it: from the working directory when inside it. */
const shownPath = (target: string): string => {
  const relative = posix(path.relative(process.cwd(), target))
  return relative.startsWith("..") ? target : relative || "."
}

/**
 * Fails, naming the folder, when a documents folder does not exist: what a
 * site set up before its first page meets, which would otherwise surface
 * as a file system error with a stack.
 */
export function assertRootExists(dir: string): void {
  if (fs.existsSync(dir)) return
  // Named as the configuration names it from the site's folder.
  throw new Error(
    `cudoc: no documents folder ${shownPath(dir)}; create it and write the documents there, or point sourceRoot or roots at the folder that holds them`,
  )
}

/**
 * Every document the options name, in root order and then path order, with
 * the identity it will have in the library. Collisions are caught here so
 * both builders report the same thing.
 *
 * This is also where a document id gets its one rule: it holds no `#`. An
 * embed source and every key built as `<document>#<anchor>` read the first
 * `#` as the start of the anchor, so a document whose id had one could not
 * be embedded and would make those keys ambiguous. The whole id is checked, its root's base and folders
 * included; the root's own directory is not part of it.
 */
export function listSources(
  roots: ResolvedRoot[],
  options: Pick<
    BuildDocumentsOptions,
    "exclude" | "private" | "host" | "markdownFormat"
  >,
): SourceEntry[] {
  // Docusaurus compiles `.md` as MDX unless its `markdown.format` is
  // `detect`, and the site says which with `markdownFormat`.
  const { markdownFormat = "detect" } = options
  if (markdownFormat !== "detect" && markdownFormat !== "mdx")
    throw new TypeError('cudoc: markdownFormat must be "detect" or "mdx"')
  if (markdownFormat === "mdx" && options.host !== "docusaurus")
    throw new TypeError(
      'cudoc: markdownFormat "mdx" is for Docusaurus, which can compile .md as MDX; on other hosts the extension decides',
    )
  const excluded = globMatcher(options.exclude, "exclude")
  const isPrivate = globMatcher(options.private, "private")
  const entries: SourceEntry[] = []
  const ids = new Map<string, string>()
  for (const root of roots) {
    assertRootExists(root.dir)
    // A root nested in this one is walked on its own, and owns its files.
    const nested = nestedRootEntry(roots, root)
    const files = sourceFiles(root.dir, undefined, {
      exclude: (relative) =>
        nested(relative) || excluded(libraryPath(root, relative)),
    })
    for (const file of files) {
      const sourcePath = libraryPath(root, posix(path.relative(root.dir, file)))
      const id = sourcePath.replace(/\.mdx?$/i, "")
      if (id.includes("#"))
        throw new Error(
          `cudoc: document id ${id} contains "#", which starts an anchor in every reference: ${shownPath(file)}; rename the file or its folder, or leave it out with exclude`,
        )
      const previous = ids.get(id.toLowerCase())
      if (previous !== undefined)
        throw new Error(
          `cudoc: duplicate document output: ${sourcePath} and ${previous}`,
        )
      ids.set(id.toLowerCase(), sourcePath)
      entries.push({
        file,
        sourcePath,
        id,
        format:
          markdownFormat === "mdx" ||
          path.extname(file).toLowerCase() === ".mdx"
            ? "mdx"
            : "md",
        private: isPrivate(sourcePath),
      })
    }
  }
  return entries
}

/** A value with its object keys sorted at every level, so its JSON does not depend on key order. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [
          key,
          canonical((value as Record<string, unknown>)[key]),
        ]),
    )
  return value
}

/**
 * Extractors as the configuration sees them: names and identities (the
 * version, or the fingerprint of the function and its `sources`), sorted, so
 * the hash does not depend on the order a config object lists them in. An
 * unrestricted extractor is its identity string; one made by
 * `rowExtractor` is `{ version, scope: "row" }`, which no version string
 * serializes to.
 */
function extractorIdentity(
  extractors: Record<string, TableExtractor> | undefined,
): Record<string, string | { version: string; scope: "row" }> {
  if (extractors === undefined) return {}
  if (
    !extractors ||
    typeof extractors !== "object" ||
    Array.isArray(extractors)
  )
    throw new Error("cudoc: extractors must map names to { extract }")
  // No prototype, so a name such as `__proto__` is an own key like any other
  // and reaches the hash instead of being swallowed by the assignment.
  const identity: Record<string, string | { version: string; scope: "row" }> =
    Object.create(null)
  for (const name of Object.keys(extractors).sort()) {
    const extractor = extractors[name]!
    const problem = extractorProblem(extractor)
    if (problem) throw new Error(`cudoc: extractor "${name}" needs ${problem}`)
    const version = extractorFingerprint(name, extractor)
    // The same test resolution uses, so the hash and a block's dependencies
    // agree; a `scope` property on the extractor object is the caller's own.
    identity[name] = isRowExtractor(extractor)
      ? { version, scope: "row" }
      : version
  }
  return identity
}

/**
 * The source ranges replacement embeds rewrite, by section id.
 *
 * Each heading is sliced where it stands, never looked up by id again, so a
 * document that repeats an id still records the range of the heading it
 * names. A repeated id keeps its first section, which is the one a link to
 * that id reaches.
 */
function snapshotSource(
  text: string,
  tree: Root,
  format: "md" | "mdx",
): SourceSnapshot {
  // Without a prototype, so a heading `__proto__` keeps its range too.
  const sections: SourceSnapshot["sections"] = Object.create(null)
  visit(tree, "heading", (node, index, parent) => {
    const heading = node as Heading
    const anchorId = getHeadingAnchorId(heading)
    if (
      !anchorId ||
      Object.hasOwn(sections, anchorId) ||
      typeof index !== "number" ||
      !parent
    )
      return
    const siblings = parent.children as unknown as DocumentNode[]
    const endIndex = findSectionEnd(parent, index, heading.depth)
    const start = heading.position?.start.offset
    const end =
      siblings[endIndex]?.position?.start.offset ??
      parent.position?.end.offset ??
      text.length
    const ownEnd =
      siblings.slice(index + 1, endIndex).find((n) => n.type === "heading")
        ?.position?.start.offset ?? end
    if (start === undefined || end === undefined) return
    const slice = sliceSectionAt(tree, { heading, index, parent })
    const dependencies = (slice.children as unknown as DocumentNode[])
      .filter(
        (n) =>
          ["definition", "footnoteDefinition"].includes(n.type) && n.position,
      )
      .map(
        (n) =>
          [n.position!.start.offset!, n.position!.end.offset!] as [
            number,
            number,
          ],
      )
    sections[anchorId] = { start, end, ownEnd, dependencies }
  })
  return { text, hash: hash(text), format, sections }
}

/** A compile diagnostic as collection reports it, with the document's library path. */
export type CollectDiagnostic = CompiledDocument["diagnostics"][number] & {
  sourcePath: string
}

/** How a collection reports, beside the options that shape the library. */
export type CollectReporting = {
  /**
   * Receives each compile diagnostic instead of stderr. It is not one of the
   * options, which enter the configuration hash and the manifest.
   */
  onDiagnostic?: (diagnostic: CollectDiagnostic) => void
}

/**
 * Compiles every document the options name, without writing anything. The
 * returned `write` puts the library's files into a directory. Compile
 * diagnostics go to stderr as `<library path>:<line>: <code>: <message>`, or
 * to `onDiagnostic` when it is given.
 */
export function collectLibrary(
  {
    sourceRoot,
    roots: givenRoots,
    exclude,
    private: privatePatterns,
    extractors,
    embedPresets,
    embedLinks,
    outDir = ".cudoc/documents",
    compiler,
    compilerId,
    routeBase = "/",
    routeSuffix = "",
    routes = {},
    previous,
    imageSizes = false,
    assetDirs = [],
    ...options
  }: BuildDocumentsOptions,
  { onDiagnostic }: CollectReporting = {},
): Collection {
  if (
    options.host &&
    !["markdown", "html", "next"].includes(options.host) &&
    !compiler
  )
    throw new Error(
      `cudoc: ${options.host} collection requires its host compiler`,
    )
  if (compiler && !compilerId)
    throw new Error("cudoc: compilerId is required with a custom compiler")
  const roots = resolveRoots({ sourceRoot, roots: givenRoots })
  const bases = roots.map((root) => root.base)
  const configuration = configurationHash({
    ...options,
    embedLinks,
    routeBase,
    routeSuffix,
    routes,
    roots: givenRoots,
    sourceRoot,
    exclude,
    private: privatePatterns,
    extractors,
    embedPresets,
    compilerId,
  })
  const reusable = reusableDocuments(previous, configuration)
  const incremental: Library["incremental"] = previous
    ? { compiled: [], reused: [] }
    : undefined
  // macOS may keep a Korean or accented file name decomposed.
  const composedRoutes = new Map(
    Object.entries(routes).map(([id, route]) => [nfc(id), route] as const),
  )
  const documents: StoredDocument[] = []
  for (const entry of listSources(roots, {
    exclude,
    private: privatePatterns,
    host: options.host,
    markdownFormat: options.markdownFormat,
  })) {
    const { file: filePath, sourcePath, id, format } = entry
    const text = fs.readFileSync(filePath, "utf8")
    const stored = storedDocument(reusable, entry, text)
    if (stored) {
      documents.push(stored)
      incremental?.reused.push(id)
      continue
    }
    incremental?.compiled.push(id)
    const config: DocumentOptions = { ...options, format }
    let compiled: CompiledDocument
    try {
      compiled = compiler
        ? compiler(text, { id, filePath, options: config })
        : compileDocument(text, config)
    } catch (error) {
      if (error instanceof SourceChanged) throw error
      throw compileFailure(error, sourcePath, text)
    }
    for (const diagnostic of compiled.diagnostics)
      if (onDiagnostic) onDiagnostic({ ...diagnostic, sourcePath })
      else
        process.stderr.write(
          `${sourcePath}:${diagnostic.position?.start.line ?? 1}: ${diagnostic.code}: ${diagnostic.message}\n`,
        )
    const source = snapshotSource(text, compiled.tree, format)
    const tree = buildExportedAst(
      compiled.tree,
      resolveExportAstOptions(),
    ) as unknown as Root
    documents.push({
      id,
      sourcePath,
      // An own entry: `constructor.md` would find the object's own members.
      route:
        (Object.hasOwn(routes, id) ? routes[id] : undefined) ??
        composedRoutes.get(nfc(id)) ??
        defaultRoute(id, routeBase, routeSuffix, options.host),
      tree,
      source,
      frontmatter: compiled.frontmatter,
      ...(entry.private ? { private: true } : {}),
      ...(compiled.imports?.length ? { imports: compiled.imports } : {}),
    })
  }
  const urls = new Set<string>()
  for (const document of documents) {
    if (
      !document.route.startsWith("/") ||
      document.route.startsWith("//") ||
      /[?#]/.test(document.route)
    )
      throw new Error(
        `cudoc: document route must be a root-relative pathname: ${document.route}`,
      )
    // `/guide` and `/guide/` are one page on every host.
    const url = document.route.replace(/\/$/, "") || "/"
    if (urls.has(url))
      throw new Error(`cudoc: duplicate document route: ${document.route}`)
    urls.add(url)
  }
  const library: Library = {
    documents,
    options,
    ...(embedLinks ? { embedLinks } : {}),
    configuration,
    compiler,
    roots,
    bases,
    ...(extractors ? { extractors } : {}),
    ...(embedPresets ? { embedPresets: checkEmbedPresets(embedPresets) } : {}),
    ...(incremental ? { incremental } : {}),
  }
  return {
    library,
    outDir,
    inputs: roots.map((root) => root.dir),
    write(dir) {
      for (const doc of documents) {
        writeJson(safePath(dir, `documents/${doc.id}.json`), doc.tree)
        writeJson(safePath(dir, `sources/${doc.id}.json`), doc.source)
      }
      writeJson(path.join(dir, "pages.json"), {
        schemaVersion: PAGES_SCHEMA_VERSION,
        pages: documents.map((doc) => pageEntry(doc)),
      })
      if (imageSizes)
        writeJson(path.join(dir, "images.json"), {
          schemaVersion: IMAGES_SCHEMA_VERSION,
          documents: Object.fromEntries(
            documents.flatMap((doc) => {
              const sizes = imageSizesOf(doc, { roots, assetDirs })
              return Object.keys(sizes).length ? [[doc.id, sizes]] : []
            }),
          ),
        })
      writeJson(path.join(dir, "manifest.json"), {
        schemaVersion: LIBRARY_SCHEMA_VERSION,
        configuration,
        options,
        embedLinks,
        compilerId,
        ...(embedPresets
          ? { embedPresets: checkEmbedPresets(embedPresets) }
          : {}),
        roots: bases.map((base) => ({ base })),
        documents: documents.map(({ tree, source, ...doc }) => ({
          ...doc,
          hash: source.hash,
          astHash: hash(JSON.stringify(tree)),
          snapshotHash: hash(JSON.stringify(source)),
        })),
      })
    },
  }
}

/** The version of `images.json`. */
export const IMAGES_SCHEMA_VERSION = 1

/** A document's entry in `pages.json`. */
export function pageEntry(doc: StoredDocument): PageEntry {
  const description = documentDescription(doc.tree, doc.frontmatter)
  return {
    id: doc.id,
    route: doc.route,
    sourcePath: doc.sourcePath,
    title: documentTitle(doc.tree, doc.frontmatter, doc.id),
    ...(description ? { description } : {}),
    ...(doc.private ? { private: true as const } : {}),
  }
}

/**
 * The size of every local image a document shows, by the address it writes:
 * a Markdown image, the image a host made a component of, and a static
 * `<img>` component. An image that is missing, or in a format other than
 * PNG, JPEG, GIF or BMP, is left out; the reference check reports the first.
 */
export function imageSizesOf(
  doc: StoredDocument,
  roots: { roots: readonly ResolvedRoot[]; assetDirs?: string[] },
): Record<string, ImageInfo> {
  const urls = new Set<string>()
  // A reference-style image, `![alt][label]`, shows the file its
  // definition names; a markdown-it host resolved it into an image already.
  const definitions = new Map<string, string>()
  const cited = new Set<string>()
  visit(doc.tree, (node) => {
    const own = node as unknown as DocumentNode
    // The first definition of a label is the one a page shows.
    if (node.type === "definition" && !definitions.has(node.identifier))
      definitions.set(node.identifier, node.url)
    if (node.type === "imageReference") cited.add(node.identifier)
    if (node.type === "image" && typeof own.url === "string") urls.add(own.url)
    const captured = capturedImage(own)
    if (captured) urls.add(captured.url)
    if (
      (node.type === "mdxJsxFlowElement" ||
        node.type === "mdxJsxTextElement") &&
      own.name === "img"
    ) {
      const src = (
        own.attributes as { type: string; name?: string; value?: unknown }[]
      ).find((attr) => attr.type === "mdxJsxAttribute" && attr.name === "src")
      if (typeof src?.value === "string") urls.add(src.value)
    }
  })
  for (const identifier of cited) {
    const url = definitions.get(identifier)
    if (url) urls.add(url)
  }
  const sizes: Record<string, ImageInfo> = {}
  for (const url of [...urls].sort()) {
    const target = resolveLocalTarget(url, doc.sourcePath, roots)
    if (target.kind !== "resolved") continue
    const size = imageSize(fs.readFileSync(target.source))
    if (size) sizes[url] = size
  }
  return sizes
}

/** A document was saved while its collection ran, which no compiler failed on. */
class SourceChanged extends Error {}

/** Compiles with an asynchronous host compiler, then collects as `collectLibrary` does. */
export async function collectLibraryAsync(
  options: Omit<BuildDocumentsOptions, "compiler"> & {
    compiler: AsyncDocumentCompiler
  },
): Promise<Collection> {
  const { compiler, ...rest } = options
  const roots = resolveRoots(rest)
  const compiled = new Map<
    string,
    { source: string; result: CompiledDocument }
  >()
  // The compiler sees document options only, as the synchronous builder
  // hands them over: collection settings are not compiler settings.
  const {
    sourceRoot: _sourceRoot,
    roots: _roots,
    exclude: _exclude,
    private: _private,
    outDir: _outDir,
    routeBase: _routeBase,
    routeSuffix: _routeSuffix,
    routes: _routes,
    compilerId: _compilerId,
    extractors: _extractors,
    embedPresets: _embedPresets,
    embedLinks: _embedLinks,
    imageSizes: _imageSizes,
    assetDirs: _assetDirs,
    previous,
    ...documentOptions
  } = rest
  const reusable = reusableDocuments(previous, configurationHash(rest))
  for (const entry of listSources(roots, rest)) {
    const source = fs.readFileSync(entry.file, "utf8")
    // The synchronous builder will take this document from `previous`, so
    // its compiler is never asked for it.
    if (storedDocument(reusable, entry, source)) continue
    let result: CompiledDocument
    try {
      result = await compiler(source, {
        id: entry.id,
        filePath: entry.file,
        options: { ...documentOptions, format: entry.format },
      })
    } catch (error) {
      throw compileFailure(error, entry.sourcePath, source)
    }
    compiled.set(entry.id, { source, result })
  }
  const collection = collectLibrary({
    ...rest,
    compiler(source, context) {
      const cached = compiled.get(context.id)
      if (!cached || cached.source !== source)
        throw new SourceChanged(
          `cudoc: source changed during collection: ${context.id}`,
        )
      return cached.result
    },
  })
  delete collection.library.compiler
  collection.library.asyncCompiler = compiler
  return collection
}
