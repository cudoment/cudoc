/**
 * How a published library's files are read: the manifest, the stored
 * documents and the library they make. `node/reader` exports the parts a
 * caller uses; `library.ts` also builds on `libraryOf` and
 * `resolveLoadedRoots`, which no package entry exports.
 */

import fs from "node:fs"
import path from "node:path"
import type { Root } from "mdast"
import { validateAstContract } from "./core/ast/validate.js"
import { hash, safePath } from "../node/storage.js"
import {
  resolveRoots,
  type ResolvedRoot,
  type SourceRoot,
} from "../node/roots.js"
import type {
  Library,
  SourceSnapshot,
  StoredDocument,
} from "../node/library.js"

/** The manifest layout a collection writes and a reader accepts. */
export const LIBRARY_SCHEMA_VERSION = 2
/** One document as `manifest.json` lists it. */
export type ManifestDocument = Omit<StoredDocument, "tree" | "source"> & {
  hash: string
  astHash: string
  snapshotHash: string
}

/** The parts of `manifest.json` a reader uses. */
export type LibraryManifest = {
  schemaVersion: number
  configuration: string
  options: Library["options"]
  embedLinks?: Library["embedLinks"]
  compilerId?: string
  embedPresets?: Library["embedPresets"]
  roots: { base: string }[]
  documents: ManifestDocument[]
}

const parseManifest = (text: string): LibraryManifest => {
  const manifest = JSON.parse(text)
  if (
    manifest.schemaVersion !== LIBRARY_SCHEMA_VERSION ||
    !Array.isArray(manifest.documents) ||
    !Array.isArray(manifest.roots)
  )
    throw new Error("cudoc: incompatible document manifest; rebuild documents")
  return manifest
}

/** Reads `manifest.json` from a library directory; throws when its schema is not this one. */
export function readManifest(outDir = ".cudoc/documents"): LibraryManifest {
  return parseManifest(
    fs.readFileSync(path.join(outDir, "manifest.json"), "utf8"),
  )
}

/**
 * Reads one stored document and checks it against the hashes the manifest
 * recorded for it.
 */
export function readStoredDocument(
  outDir: string,
  entry: ManifestDocument,
): StoredDocument {
  const tree: Root = JSON.parse(
    fs.readFileSync(safePath(outDir, `documents/${entry.id}.json`), "utf8"),
  )
  const source: SourceSnapshot = JSON.parse(
    fs.readFileSync(safePath(outDir, `sources/${entry.id}.json`), "utf8"),
  )
  validateAstContract(tree, { requireVersion: true })
  if (
    source.hash !== entry.hash ||
    hash(source.text) !== entry.hash ||
    hash(JSON.stringify(tree)) !== entry.astHash ||
    hash(JSON.stringify(source)) !== entry.snapshotHash
  )
    throw new Error(`cudoc: stored document hash mismatch: ${entry.id}`)
  return { ...entry, tree, source }
}

/** Reads every stored document the manifest lists, in manifest order. */
export function readStoredDocuments(
  outDir: string,
  manifest: LibraryManifest = readManifest(outDir),
): StoredDocument[] {
  return manifest.documents.map((entry) => readStoredDocument(outDir, entry))
}

/** Builds a library from a manifest text already read. */
export function libraryOf(
  outDir: string,
  manifestText: string,
  roots?: string | SourceRoot[],
): Library {
  const manifest = parseManifest(manifestText)
  const library: Library = {
    documents: readStoredDocuments(outDir, manifest),
    options: manifest.options,
    ...(manifest.embedLinks ? { embedLinks: manifest.embedLinks } : {}),
    configuration: manifest.configuration,
    ...(manifest.embedPresets ? { embedPresets: manifest.embedPresets } : {}),
    bases: manifest.roots.map((root) => root.base),
  }
  const resolved =
    roots === undefined ? undefined : resolveLoadedRoots(roots, library)
  return { ...library, ...(resolved ? { roots: resolved } : {}) }
}

/** The roots a caller gives a loaded library, checked against the bases it was collected with. */
export function resolveLoadedRoots(
  roots: string | SourceRoot[],
  library: Pick<Library, "bases">,
): ResolvedRoot[] {
  const resolved = resolveRoots(
    typeof roots === "string" ? { sourceRoot: roots } : { roots },
  )
  const stored = [...(library.bases ?? [])].sort()
  const given = resolved.map((root) => root.base).sort()
  if (JSON.stringify(stored) !== JSON.stringify(given))
    throw new Error(
      `cudoc: roots do not match the library; it was collected with bases [${stored
        .map((base) => JSON.stringify(base))
        .join(", ")}]`,
    )
  return resolved
}
