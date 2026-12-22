/**
 * Reads a published library without a compiler.
 *
 * Everything here is `fs` and JSON: the manifest, `pages.json` and the stored
 * documents. A program that only reads a library, such as a loader or a
 * dataset script, imports this module and never loads a Markdown or MDX
 * compiler. `loadLibrary` in `library.ts` reads the same way.
 */

import fs from "node:fs"
import path from "node:path"
import { libraryOf } from "../internal/library-files.js"
import type { SourceRoot } from "./roots.js"
import type { Library } from "./library.js"

export type { SourceRoot, ResolvedRoot } from "./roots.js"
export {
  resolveRoots,
  documentIdOf,
  libraryPathOf,
  sourceFileOf,
} from "./roots.js"

export {
  LIBRARY_SCHEMA_VERSION,
  readManifest,
  readStoredDocument,
  readStoredDocuments,
} from "../internal/library-files.js"
export type {
  LibraryManifest,
  ManifestDocument,
} from "../internal/library-files.js"

/** The version of `pages.json`, raised when an entry's meaning changes. */
export const PAGES_SCHEMA_VERSION = 1

/** One document as `pages.json` lists it. */
export type PageEntry = {
  id: string
  route: string
  sourcePath: string
  title: string
  /** Front matter `description`, or the first paragraph cut to 160 characters. */
  description?: string
  private?: true
}

/** Reads `pages.json`: one entry per document, in library order. */
export function readPages(outDir = ".cudoc/documents"): PageEntry[] {
  const file = path.join(outDir, "pages.json")
  if (!fs.existsSync(file))
    throw new Error(`cudoc: ${file} does not exist; run cudoc collect first`)
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"))
  if (
    parsed.schemaVersion !== PAGES_SCHEMA_VERSION ||
    !Array.isArray(parsed.pages)
  )
    throw new Error("cudoc: incompatible pages.json; rebuild documents")
  return parsed.pages
}

/**
 * Reads a published library without attaching a compiler: its documents,
 * options and configuration hash, and the roots when `roots` is given.
 * `loadLibrary` adds a compiler and a cache to this.
 */
export function readLibrary(
  outDir = ".cudoc/documents",
  roots?: string | SourceRoot[],
): Library {
  return libraryOf(
    outDir,
    fs.readFileSync(path.join(outDir, "manifest.json"), "utf8"),
    roots,
  )
}
