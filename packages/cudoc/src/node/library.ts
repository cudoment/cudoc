import fs from "node:fs"
import path from "node:path"
import type { Root } from "mdast"
import type { CompiledDocument } from "../markdown.js"
import type { DocumentOptions } from "../document.js"
import type { EmbedPresets, TableExtractor } from "./resolve-embed.js"
import { publishDirectory } from "./storage.js"
import type { ResolvedRoot, SourceRoot } from "./roots.js"
import { collectLibrary, collectLibraryAsync } from "./collect.js"
import { libraryOf, resolveLoadedRoots } from "../internal/library-files.js"

export type { SourceRoot, ResolvedRoot } from "./roots.js"
export {
  resolveRoots,
  documentIdOf,
  libraryPathOf,
  sourceFileOf,
} from "./roots.js"
export { LIBRARY_SCHEMA_VERSION } from "../internal/library-files.js"
/** The glob dialect of `exclude` and `private`, for a consumer naming documents the same way. */
export { globMatcher, globToRegExp } from "./glob.js"

export type SourceSnapshot = {
  text: string
  hash: string
  format: "md" | "mdx"
  sections: Record<
    string,
    {
      start: number
      end: number
      ownEnd: number
      dependencies: [number, number][]
    }
  >
}
export type StoredDocument = {
  id: string
  /** The library path with its extension: the root base, then the path under the root. */
  sourcePath: string
  route: string
  tree: Root
  source: SourceSnapshot
  frontmatter: Record<string, unknown>
  /**
   * Set when a `private` pattern matched the document. It is collected and
   * checked like any other, and left out of exports and datasets.
   */
  private?: true
  /** Local names the document's own `import` statements bind, when it has any. */
  imports?: string[]
}
export type DocumentCompiler = (
  source: string,
  context: { id: string; filePath: string; options: DocumentOptions },
) => CompiledDocument
export type AsyncDocumentCompiler = (
  source: string,
  context: Parameters<DocumentCompiler>[1],
) => Promise<CompiledDocument>
export type Library = {
  /** Write collected document links relative to the final page route. Defaults to route. */
  embedLinks?: "route" | "relative"

  documents: StoredDocument[]
  options: DocumentOptions
  configuration: string
  /** Where the documents were read from. Runtime only; a loaded library has it when the caller supplies roots. */
  roots?: ResolvedRoot[]
  /** The base of every root, in root order, as the manifest records them. */
  bases?: string[]
  /** Cell extractors an embed table may name. Runtime only; their versions are in the configuration. */
  extractors?: Record<string, TableExtractor>
  /** Named embed configurations a fence may call with `preset: name`. Stored in the manifest. */
  embedPresets?: EmbedPresets
  compiler?: DocumentCompiler
  asyncCompiler?: AsyncDocumentCompiler
  /** What an incremental build did. Runtime only; present when `previous` was given. */
  incremental?: { compiled: string[]; reused: string[] }
}
export type BuildDocumentsOptions = DocumentOptions & {
  embedLinks?: Library["embedLinks"]
  /** One directory at the top of the library: shorthand for `roots: [{ dir }]`. */
  sourceRoot?: string
  /** Directories to collect, each under its own base. Exactly one of `sourceRoot` and `roots` is given. */
  roots?: SourceRoot[]
  /**
   * Glob patterns, matched against library paths, for files and directories
   * that are not documents at all: drafts, agent notes, work folders.
   */
  exclude?: string[]
  /**
   * Glob patterns, matched against library paths, for documents that are
   * collected and checked but never exported or put in a dataset.
   */
  private?: string[]
  /**
   * Functions an embed table's `{ extractor }` column may name. Each carries
   * a `version` that enters the library configuration, so prepared embeds go
   * stale when an extractor's output changes.
   */
  extractors?: Record<string, TableExtractor>
  /**
   * Named embed configurations. A fence says `preset: name` to start from
   * one, and every key the fence writes replaces that key of the preset
   * whole. They enter the configuration hash, so changing one marks the
   * prepared embeds stale.
   */
  embedPresets?: EmbedPresets
  outDir?: string
  routeBase?: string
  routeSuffix?: string
  /** Override document URLs when the host uses custom routing or frontmatter slugs. */
  routes?: Record<string, string>
  /**
   * How `.md` files are read: `detect`, the default, by their extension, and
   * `mdx` as MDX, as Docusaurus compiles them under its own default
   * `markdown.format: "mdx"`. Only for the `docusaurus` host. The compiler
   * is given the format and the check reads the source the same way.
   */
  markdownFormat?: "detect" | "mdx"
  /** Supply the host's real compiler; mandatory for framework-specific collection. */
  compiler?: DocumentCompiler
  /** Identifies external compiler/plugins/configuration for persisted metadata. */
  compilerId?: string
  /**
   * Also write `images.json`: the pixel size of each local image every
   * document shows, by the address it writes, so a site can size an image
   * before it loads. Off by default, since it reads every image file.
   */
  imageSizes?: boolean
  /**
   * Directories an image address is also read under at its library path,
   * such as a host's `public` or `static`, for `images.json`.
   */
  assetDirs?: string[]
  /**
   * A library collected earlier. A document whose source text is unchanged
   * is taken from it instead of compiled again, as long as the configuration
   * hash is the same; a document that is new, changed or collected under a
   * different configuration compiles as usual. The publication is complete
   * either way.
   */
  previous?: Library
}

/**
 * Compiles every document and publishes the library to `outDir`, replacing
 * what was there in one `publishDirectory` call. Prepared embeds are not part
 * of it: a separate `prepareEmbeds` adds `embeds.json`, and
 * `collectDocuments` does both into one publication.
 */
export function buildDocuments(options: BuildDocumentsOptions): Library {
  const collection = collectLibrary(options)
  publishDirectory(collection.inputs, collection.outDir, collection.write)
  return collection.library
}

/** Collect async framework compilers before publishing or resolving any embeds. */
export async function buildDocumentsAsync(
  options: Omit<BuildDocumentsOptions, "compiler"> & {
    compiler: AsyncDocumentCompiler
  },
): Promise<Library> {
  const collection = await collectLibraryAsync(options)
  publishDirectory(collection.inputs, collection.outDir, collection.write)
  return collection.library
}

export type LoadLibraryOptions = {
  /**
   * Keep the loaded documents in memory and reuse them while `manifest.json`
   * is byte-for-byte unchanged. For a server that renders from the library on
   * every request; a one-off build has nothing to gain. The documents are
   * shared between calls, so treat them as read-only.
   */
  cache?: boolean
}

const loaded = new Map<string, { manifest: string; library: Library }>()

/**
 * Reads a published library back, with the compiler a caller supplies.
 * `roots` restores where the documents live on disk, which replacement and
 * asset resolution need; a single directory is the shorthand for one root at
 * the top. The bases given have to be the ones the library was collected
 * with, because ids were derived from them. The reading is `readLibrary` of
 * `@cudoment/cudoc/node/reader`, which a program that needs no compiler
 * imports instead.
 */
export function loadLibrary(
  outDir = ".cudoc/documents",
  compiler?: DocumentCompiler,
  roots?: string | SourceRoot[],
  options: LoadLibraryOptions = {},
): Library {
  const manifestText = fs.readFileSync(
    path.join(outDir, "manifest.json"),
    "utf8",
  )
  const key = path.resolve(outDir)
  const cached = options.cache ? loaded.get(key) : undefined
  if (cached && cached.manifest === manifestText) {
    const resolved =
      roots === undefined
        ? undefined
        : resolveLoadedRoots(roots, cached.library)
    return {
      ...cached.library,
      compiler,
      ...(resolved ? { roots: resolved } : {}),
    }
  }
  const library = libraryOf(outDir, manifestText)
  const resolved =
    roots === undefined ? undefined : resolveLoadedRoots(roots, library)
  if (options.cache) loaded.set(key, { manifest: manifestText, library })
  return {
    ...library,
    compiler,
    ...(resolved ? { roots: resolved } : {}),
  }
}
