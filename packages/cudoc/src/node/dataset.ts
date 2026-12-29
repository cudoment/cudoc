import fs from "node:fs"
import path from "node:path"
import type { Root } from "mdast"
import { validateAstContract } from "../internal/core/ast/validate.js"
import { projectAst, type ProjectionOptions } from "../dataset.js"
import { LIBRARY_SCHEMA_VERSION } from "./reader.js"
import { expandPreparedEmbeds } from "./prepare-embeds.js"
import { snapshotText } from "./snapshot-text.js"
import { nfc } from "./tree.js"
import {
  hash,
  sourceFiles,
  publishDirectory,
  safePath,
  posix,
  writeJson,
} from "./storage.js"

export type DatasetOptions = ProjectionOptions & {
  inputDir: string
  outDir: string
  /**
   * The collected library the ASTs came from. Its roots tell the generator
   * where a document's scope segment starts, and its private documents are
   * left out. Without it, the library whose `documents` directory
   * `inputDir` is serves; for any other input the scope is the first path
   * segment and nothing is private.
   */
  library?: string
  documents?: string[]
  scopes?: string[]
  projectionId?: string
  requireVersion?: boolean
  /**
   * What an embed fence becomes: `keep` leaves the fence as collected, and
   * `expand` splices its prepared block in, as `readExpandedDocument` reads
   * it. `expand` needs the library, given or found from `inputDir`, and its
   * `embeds.json`. Default `keep`.
   */
  embeds?: "keep" | "expand"
}

/** What the generator reads from a library manifest, when it is given one. */
const readLibraryFacts = (
  library: string,
): { bases: string[]; privateIds: Set<string> } => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(library, "manifest.json"), "utf8"),
  )
  if (
    manifest.schemaVersion !== LIBRARY_SCHEMA_VERSION ||
    !Array.isArray(manifest.roots) ||
    !Array.isArray(manifest.documents)
  )
    throw new Error("cudoc: incompatible document manifest; rebuild documents")
  return {
    bases: (manifest.roots as { base: string }[]).map((root) => root.base),
    privateIds: new Set(
      (manifest.documents as { id: string; private?: boolean }[])
        .filter((doc) => doc.private)
        .map((doc) => doc.id),
    ),
  }
}

/**
 * The library whose `documents` directory `inputDir` is, read when no
 * `library` is given so that a dataset made straight from a collection
 * leaves its private documents out. A `manifest.json` beside the directory
 * that is not a library's, such as a dataset's own, is not one.
 */
const enclosingLibrary = (inputDir: string): string | undefined => {
  const dir = path.resolve(inputDir)
  if (path.basename(dir) !== "documents") return undefined
  const library = path.dirname(dir)
  let manifest: unknown
  try {
    manifest = JSON.parse(
      fs.readFileSync(path.join(library, "manifest.json"), "utf8"),
    )
  } catch {
    return undefined
  }
  // A library's schema version is a number; a dataset's is a string.
  return typeof (manifest as { schemaVersion?: unknown })?.schemaVersion ===
    "number"
    ? library
    : undefined
}

/**
 * The segment that names a document's scope: the first one after the longest
 * root base that prefixes the id, so `docs/ko/guide` under base `docs` and
 * `terms/ko/token` under base `terms` both belong to `ko`.
 */
export const scopeOf = (id: string, bases: readonly string[]): string => {
  const base = [...bases]
    .filter((candidate) => !candidate || id.startsWith(`${candidate}/`))
    .sort((a, b) => b.length - a.length)[0]
  const rest = base ? id.slice(base.length + 1) : id
  return rest.split("/")[0]!
}

export function generateDataset({
  inputDir,
  outDir,
  library,
  documents,
  scopes,
  projectionId = "custom",
  requireVersion = true,
  embeds = "keep",
  ...projection
}: DatasetOptions) {
  if (embeds !== "keep" && embeds !== "expand")
    throw new Error('cudoc: dataset embeds must be "keep" or "expand"')
  const source = library ?? enclosingLibrary(inputDir)
  if (embeds === "expand") {
    if (!source)
      throw new Error(
        "cudoc: dataset embeds: expand needs the collected library; pass library or read the documents directory of one",
      )
    if (!fs.existsSync(path.join(source, "embeds.json")))
      throw new Error(
        `cudoc: dataset embeds: expand needs prepared embeds, and ${source} has no embeds.json; prepare embeds after collecting`,
      )
  }
  const facts = source
    ? readLibraryFacts(source)
    : { bases: [""], privateIds: new Set<string>() }
  // A `manifest.json` or `meta.json` at the top of a directory of trees is
  // about them; deeper down, and in a library's own documents, it is the
  // document of that name.
  const ownDocuments = enclosingLibrary(inputDir) !== undefined
  const found = sourceFiles(inputDir, [".json"])
    .filter(
      (file) =>
        ownDocuments ||
        !["manifest.json", "meta.json"].includes(
          posix(path.relative(inputDir, file)),
        ),
    )
    .map((file) => ({
      file,
      id: posix(path.relative(inputDir, file)).replace(/\.json$/, ""),
    }))
    .filter((entry) => !facts.privateIds.has(entry.id))
  // macOS may keep a Korean or accented file name decomposed.
  const named = (names: readonly string[], name: string) =>
    names.some((given) => nfc(given) === nfc(name))
  const entries = found.filter(
    (entry) =>
      (!documents || named(documents, entry.id)) &&
      (!scopes || named(scopes, scopeOf(entry.id, facts.bases))),
  )
  for (const id of documents ?? []) {
    if (named([...facts.privateIds], id))
      throw new Error(`cudoc: dataset document is private: ${id}`)
    if (!found.some((e) => nfc(e.id) === nfc(id)))
      throw new Error(`cudoc: dataset document missing: ${id}`)
    if (!entries.some((e) => nfc(e.id) === nfc(id)))
      throw new Error(`cudoc: dataset document is in none of scopes: ${id}`)
  }
  const inputs: { id: string; hash: string; outputHash: string }[] = []
  publishDirectory(inputDir, outDir, (staging) => {
    for (const { file, id } of entries) {
      try {
        const text = fs.readFileSync(file, "utf8")
        const stored = JSON.parse(text) as Root
        validateAstContract(stored, { requireVersion })
        // Spliced where a host build would splice it, checked against the
        // source snapshot the same way, and validated again as spliced.
        const input =
          embeds === "expand"
            ? expandPreparedEmbeds(stored, () => ({
                outDir: source!,
                documentId: id,
                source: snapshotText(source!, id),
              }))
            : stored
        if (embeds === "expand") validateAstContract(input, { requireVersion })
        const tree = projectAst(input, projection)
        const serialized = JSON.stringify(tree)
        writeJson(safePath(staging, `documents/${id}.json`), tree)
        inputs.push({ id, hash: hash(text), outputHash: hash(serialized) })
      } catch (cause) {
        throw new Error(`cudoc: dataset projection failed for ${file}`, {
          cause,
        })
      }
    }
    writeJson(path.join(staging, "manifest.json"), {
      schemaVersion: "1.0.0",
      projectionId,
      projection,
      embeds,
      documentCount: inputs.length,
      scopes: scopes ?? [
        ...new Set(entries.map((e) => scopeOf(e.id, facts.bases))),
      ],
      documents: inputs,
    })
  })
  return {
    schemaVersion: "1.0.0",
    documentCount: inputs.length,
    documents: inputs,
  }
}
