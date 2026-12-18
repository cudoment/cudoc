/**
 * A bundler loader that ties every document to the prepared library it is
 * compiled against.
 *
 * The embed plugin splices prepared blocks into a document while it compiles,
 * so the compiled page holds the content of `embeds.json` at that moment. A
 * bundler recompiles a page when the page's own input changes, and knows
 * nothing about a file a remark plugin read; after `cudoc collect` it would
 * keep serving the page it compiled from the previous library. This loader
 * runs before the MDX loader and, for a page with a `cudoc-embed` fence, does
 * three things. It declares `embeds.json`
 * as a dependency of the module, which a dev server and webpack's persistent
 * cache watch. It appends one line to the source — a link reference
 * definition carrying the library's hash, which renders nothing in Markdown
 * and in MDX alike — so the MDX loader's input, and therefore its output,
 * changes whenever the library does; Turbopack caches by comparing outputs,
 * and a loader that leaves the source untouched can never reach the compile
 * downstream of it. And it carries a `fingerprint` of the library in its
 * options, computed when the bundler configuration is evaluated, which is
 * what makes Turbopack's persistent build cache run this loader again at all
 * between two builds. The embed plugin strips the marker before comparing
 * the source with the library's snapshot.
 */

import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

export type LibraryLoaderOptions = {
  /** The prepared library the embed plugin reads. Defaults to `.cudoc/documents`. */
  outDir?: string
  /**
   * A value that changes whenever the prepared library does. Read by nothing
   * at compile time; its presence in the loader options is what invalidates a
   * cache entry keyed on them.
   */
  fingerprint?: string
}

/** The loader module's specifier, as a bundler resolves it. */
export const LIBRARY_LOADER = "cudoc-remark/loader"

/** The label of the reference definition the loader appends. */
export const LIBRARY_MARKER_LABEL = "cudoc-library"

/** Exactly what the loader appends, so removing it gives the file back byte for byte. */
const MARKER = /\n\n\[cudoc-library\]: #[0-9a-f]*\n$/

/** The source as the author wrote it, without the loader's marker line. */
export const stripLibraryMarker = (source: string): string =>
  source.replace(MARKER, "")

/**
 * Whether the source holds a `cudoc-embed` fence, found by its opening line
 * as text rather than by parsing: a fence of three or more backticks or
 * tildes, in quotes and list items to any depth too, naming `cudoc-embed`.
 */
export const hasEmbedFence = (source: string): boolean =>
  /^(?:[ \t>]|[-*+](?=[ \t])|\d{1,9}[.)](?=[ \t]))*(?:`{3,}|~{3,})[ \t]*cudoc-embed(?=[\s{]|$)/m.test(
    source,
  )

/**
 * Whether the source may link to another document by a relative path, a
 * link or definition whose address ends in `.md` or `.mdx` before any query
 * or fragment, which the embed plugin's `localLinks` points at the
 * document's collected route. Found as text, so it errs toward yes.
 */
export const hasLocalLink = (source: string): boolean =>
  /(?:\]\(|\]:)[ \t]*<?(?![a-zA-Z][\w+.-]*:|\/|#)[^\s)>?#]*\.mdx?(?=[\s)>?#]|$)/m.test(
    source,
  )

const cache = new Map<string, { key: string; hash: string }>()

/**
 * The library files a compiled page depends on: the prepared embeds it
 * splices, and the routes the embed plugin's `localLinks` reads.
 */
const LIBRARY_FILES = ["embeds.json", "pages.json"]

/**
 * A hash of the prepared embeds and the collected routes, or `""` before the
 * embeds exist. Reads the files once per change, keyed on their sizes and
 * modification times.
 */
export function libraryFingerprint(outDir = ".cudoc/documents"): string {
  return fingerprintOf(LIBRARY_FILES, outDir)
}

/** The hash of `names` in `outDir`, `""` before the first exists. */
function fingerprintOf(names: readonly string[], outDir: string): string {
  const files = names.map((name) => path.resolve(outDir, name))
  if (!fs.existsSync(files[0]!)) return ""
  const key = files
    .map((file) => {
      if (!fs.existsSync(file)) return "-"
      const stat = fs.statSync(file)
      return `${stat.size}:${stat.mtimeMs}`
    })
    .join("|")
  const cached = cache.get(files.join("|"))
  if (cached?.key === key) return cached.hash
  const hash = crypto.createHash("sha256")
  for (const file of files)
    if (fs.existsSync(file)) hash.update(fs.readFileSync(file))
  const digest = hash.digest("hex")
  cache.set(files.join("|"), { key, hash: digest })
  return digest
}

/** The rule entry for webpack's `use` and Turbopack's `loaders`, as plain JSON. */
export function libraryLoader(outDir = ".cudoc/documents"): {
  loader: string
  options: Required<LibraryLoaderOptions>
} {
  return {
    loader: LIBRARY_LOADER,
    options: { outDir, fingerprint: libraryFingerprint(outDir) },
  }
}

type LoaderContext = {
  getOptions?: () => LibraryLoaderOptions | undefined
  rootContext?: string
  addDependency: (file: string) => void
}

export default function cudocLibraryLoader(
  this: LoaderContext,
  source: string | Buffer,
): string {
  const options = this.getOptions?.() ?? {}
  const outDir = path.resolve(
    this.rootContext ?? process.cwd(),
    options.outDir ?? ".cudoc/documents",
  )
  const text = typeof source === "string" ? source : source.toString("utf8")
  // A page with no embed fence splices nothing, so new embeds change
  // nothing in it, and a recollection does not compile it again. One that
  // links to a document by a relative path depends on the routes alone,
  // which `localLinks` writes into it; any other gets neither the
  // dependency nor the marker.
  const names = hasEmbedFence(text)
    ? LIBRARY_FILES
    : hasLocalLink(text)
      ? ["pages.json"]
      : []
  if (!names.length) return stripLibraryMarker(text)
  for (const name of names) this.addDependency(path.join(outDir, name))
  return `${stripLibraryMarker(text)}\n\n[${LIBRARY_MARKER_LABEL}]: #${fingerprintOf(names, outDir)}\n`
}
