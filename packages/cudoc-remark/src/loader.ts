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
  /**
   * Whether the embed plugin rewrites local links with `localLinks`, so a
   * page that links to a document depends on the collected routes. Default
   * false.
   */
  localLinks?: boolean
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
 * The info word is read as the parser reads it, after backslash escapes and
 * numeric character references; one holding a named reference errs toward
 * yes.
 */
const codePoint = (value: number): string =>
  value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : "\ufffd"

export const hasEmbedFence = (source: string): boolean => {
  for (const [, word] of source.matchAll(
    /^(?:[ \t>]|[-*+](?=[ \t])|\d{1,9}[.)](?=[ \t]))*(?:`{3,}|~{3,})[ \t]*([^\s{`]+)/gm,
  )) {
    if (word === "cudoc-embed") return true
    if (!/[\\&]/.test(word)) continue
    if (/&[A-Za-z][A-Za-z0-9]*;/.test(word)) return true
    const decoded = word
      .replace(/&#[xX]([0-9A-Fa-f]{1,6});/g, (_, hex: string) =>
        codePoint(Number.parseInt(hex, 16)),
      )
      .replace(/&#([0-9]{1,7});/g, (_, dec: string) => codePoint(Number(dec)))
      .replace(/\\([!-/:-@[-`{-~])/g, "$1")
    if (decoded === "cudoc-embed") return true
  }
  return false
}

/**
 * Whether the source may link to another document by a relative path, a
 * link or definition whose address, decoded, ends in `.md` or `.mdx` in any
 * letter case before any query or fragment, which the embed plugin's
 * `localLinks` points at the document's collected route. Found as text, so
 * it errs toward yes.
 */
export const hasLocalLink = (source: string): boolean => {
  for (const match of source.matchAll(/(?:\]\(|\]:)[ \t]*(?:\r?\n[ \t]*)?/g)) {
    let at = match.index + match[0].length
    let address: string
    if (source[at] === "<") {
      const end = source.indexOf(">", at)
      if (end < 0) continue
      address = source.slice(at + 1, end)
    } else {
      // A bare destination runs to a blank or the `)` that closes it,
      // its own parentheses balanced, as CommonMark reads it.
      const start = at
      let depth = 0
      for (; at < source.length; at++) {
        const char = source[at]!
        if (char === "\\") at++
        else if (/\s/.test(char)) break
        else if (char === "(") depth++
        else if (char === ")" && depth-- === 0) break
      }
      address = source.slice(start, at)
    }
    if (/^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(address)) continue
    address = address.replace(/[?#].*$/, "")
    try {
      address = decodeURIComponent(address)
    } catch {
      // Kept as written, as the plugin keeps it.
    }
    if (/\.mdx?$/i.test(address)) return true
  }
  return false
}

/**
 * A reference-style link, `[text][label]`, `[text][]` or `[label]`, whose
 * label the page or the collection's `linkReferences`, which the loader
 * does not see, may define as a document; such a page depends on the
 * routes too, erring toward yes.
 */
const REFERENCE_LINK = /\[[^\]\n]+\](?!\(|:)/

const cache = new Map<string, { key: string; hash: string }>()

/**
 * What of each library file a compiled page depends on: the prepared
 * embeds it splices, whole, and of the collected pages the route of each
 * id, which the embed plugin's `localLinks` writes, and not their titles.
 */
const contentOf = (name: string, file: string): string | Buffer => {
  const bytes = fs.readFileSync(file)
  if (name !== "pages.json") return bytes
  try {
    const { pages } = JSON.parse(bytes.toString("utf8")) as {
      pages?: { id?: unknown; route?: unknown }[]
    }
    return JSON.stringify((pages ?? []).map((page) => [page.id, page.route]))
  } catch {
    return bytes
  }
}

/** The library files a page with an embed fence depends on. */
const filesFor = (localLinks: boolean) =>
  localLinks ? ["embeds.json", "pages.json"] : ["embeds.json"]

/**
 * A hash of the prepared embeds and, with `localLinks`, of the collected
 * routes, or `""` before the embeds exist. Reads the files once per change,
 * keyed on their sizes and modification times.
 */
export function libraryFingerprint(
  outDir = ".cudoc/documents",
  { localLinks = false }: { localLinks?: boolean } = {},
): string {
  return fingerprintOf(filesFor(localLinks), outDir)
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
  names.forEach((name, index) => {
    if (fs.existsSync(files[index]!))
      hash.update(contentOf(name, files[index]!))
  })
  const digest = hash.digest("hex")
  cache.set(files.join("|"), { key, hash: digest })
  return digest
}

/**
 * The rule entry for webpack's `use` and Turbopack's `loaders`, as plain
 * JSON. `localLinks` says the embed plugin rewrites local links, as it is
 * set there.
 */
export function libraryLoader(
  outDir = ".cudoc/documents",
  { localLinks = false }: { localLinks?: boolean } = {},
): {
  loader: string
  options: Required<LibraryLoaderOptions>
} {
  return {
    loader: LIBRARY_LOADER,
    options: {
      outDir,
      fingerprint: libraryFingerprint(outDir, { localLinks }),
      localLinks,
    },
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
  // nothing in it, and a recollection does not compile it again. With
  // `localLinks`, one that links to a document by a relative path depends
  // on the routes alone, which the plugin writes into it; any other gets
  // neither the dependency nor the marker.
  const localLinks = options.localLinks === true
  const names = hasEmbedFence(text)
    ? filesFor(localLinks)
    : localLinks && (hasLocalLink(text) || REFERENCE_LINK.test(text))
      ? ["pages.json"]
      : []
  if (!names.length) return stripLibraryMarker(text)
  for (const name of names) this.addDependency(path.join(outDir, name))
  return `${stripLibraryMarker(text)}\n\n[${LIBRARY_MARKER_LABEL}]: #${fingerprintOf(names, outDir)}\n`
}
