/** The reader: a published library read without a compiler. */

import { describe, it, expect, afterEach } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import ts from "typescript"
import { buildDocuments, loadLibrary } from "../src/node/library.js"
import {
  LIBRARY_SCHEMA_VERSION,
  readLibrary,
  readManifest,
  readPages,
  readStoredDocuments,
} from "../src/node/reader.js"

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

const collected = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-reader-"))
  dirs.push(root)
  const docs = path.join(root, "docs")
  fs.mkdirSync(docs)
  fs.writeFileSync(path.join(docs, "a.md"), "# Alpha\n\nIntro.\n")
  fs.writeFileSync(
    path.join(docs, "b.md"),
    "---\nprivate-note: x\n---\n\n# Beta\n\nBody.\n",
  )
  const outDir = path.join(root, "out")
  buildDocuments({ sourceRoot: docs, outDir })
  return { docs, outDir }
}

describe("node/reader", () => {
  it("exports what the reference documents and nothing of library.ts's own", async () => {
    const reader = await import("../src/node/reader.js")
    expect(Object.keys(reader).sort()).toEqual(
      [
        "LIBRARY_SCHEMA_VERSION",
        "PAGES_SCHEMA_VERSION",
        "documentIdOf",
        "libraryPathOf",
        "readLibrary",
        "readManifest",
        "readPages",
        "readStoredDocument",
        "readStoredDocuments",
        "resolveRoots",
        "sourceFileOf",
      ].sort(),
    )
    // Each is named in the reference, with the types a caller passes.
    const reference = fs.readFileSync(
      path.join(__dirname, "../../../docs/api-reference/node.md"),
      "utf8",
    )
    for (const name of [
      ...Object.keys(reader),
      "ManifestDocument",
      "LibraryManifest",
      "PageEntry",
    ])
      expect(reference).toContain(`\`${name}`)
  })

  it("reads the manifest, the pages and the stored documents", () => {
    const { outDir } = collected()
    const manifest = readManifest(outDir)
    expect(manifest.schemaVersion).toBe(LIBRARY_SCHEMA_VERSION)
    expect(manifest.documents.map((doc) => doc.id)).toEqual(["a", "b"])
    expect(readPages(outDir).map((page) => page.title)).toEqual([
      "Alpha",
      "Beta",
    ])
    const documents = readStoredDocuments(outDir)
    expect(documents.map((doc) => doc.source.text)).toEqual([
      "# Alpha\n\nIntro.\n",
      "---\nprivate-note: x\n---\n\n# Beta\n\nBody.\n",
    ])
  })

  it("reads the same library loadLibrary loads, apart from the compiler", () => {
    const { outDir, docs } = collected()
    const read = readLibrary(outDir, docs)
    const loaded = loadLibrary(outDir, undefined, docs)
    expect(read.compiler).toBeUndefined()
    expect(read.documents).toEqual(loaded.documents)
    expect(read.configuration).toBe(loaded.configuration)
    expect(read.roots).toEqual(loaded.roots)
  })

  it("rejects a manifest of another schema and a missing pages.json", () => {
    const { outDir } = collected()
    fs.rmSync(path.join(outDir, "pages.json"))
    expect(() => readPages(outDir)).toThrow(/pages\.json does not exist/)
    const file = path.join(outDir, "manifest.json")
    const manifest = JSON.parse(fs.readFileSync(file, "utf8"))
    manifest.schemaVersion = 1
    fs.writeFileSync(file, JSON.stringify(manifest))
    expect(() => readManifest(outDir)).toThrow(/incompatible document manifest/)
  })

  it("imports no compiler: its runtime import graph holds node built-ins and sibling storage code only", () => {
    const seen = new Set<string>()
    const external = new Set<string>()
    const walk = (file: string) => {
      if (seen.has(file)) return
      seen.add(file)
      // Every runtime import as TypeScript parses the file: static ones
      // that are not type-only, re-exports and `import()` however spaced.
      // A dynamic one whose specifier is not a literal could load anything.
      const source = ts.createSourceFile(
        file,
        fs.readFileSync(file, "utf8"),
        ts.ScriptTarget.Latest,
      )
      const specifiers: string[] = []
      const visit = (node: ts.Node) => {
        if (
          ts.isImportDeclaration(node) &&
          !node.importClause?.isTypeOnly &&
          ts.isStringLiteral(node.moduleSpecifier)
        )
          specifiers.push(node.moduleSpecifier.text)
        else if (
          ts.isExportDeclaration(node) &&
          !node.isTypeOnly &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)
        )
          specifiers.push(node.moduleSpecifier.text)
        else if (
          ts.isCallExpression(node) &&
          node.expression.kind === ts.SyntaxKind.ImportKeyword
        ) {
          const [argument] = node.arguments
          specifiers.push(
            argument && ts.isStringLiteralLike(argument)
              ? argument.text
              : node.getText(source),
          )
        }
        ts.forEachChild(node, visit)
      }
      visit(source)
      for (const specifier of specifiers) {
        if (specifier.startsWith(".")) {
          walk(
            path.resolve(path.dirname(file), specifier.replace(/\.js$/, ".ts")),
          )
        } else external.add(specifier)
      }
    }
    walk(path.resolve(__dirname, "../src/node/reader.ts"))
    expect([...external].filter((name) => !name.startsWith("node:"))).toEqual(
      [],
    )
    const names = [...seen].map((file) => path.basename(file))
    for (const compiler of ["collect.ts", "markdown.ts", "resolve-embed.ts"])
      expect(names).not.toContain(compiler)
  })
})
