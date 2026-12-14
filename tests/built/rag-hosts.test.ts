/**
 * `docs/rag.md` "Chunk your own documents": the RAG example's `chunk.mjs`
 * chunks the library each host's own collection wrote, as it chunks the
 * Markdown example's, and records the sections an embed copies.
 */

import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, it, expect, beforeAll, afterAll } from "vitest"
import { BUILT_HOSTS, ROOT, example, snapshot } from "./outputs.js"

type Chunk = { id: string; text: string; source: string; embeds?: string[] }

const CLI = path.join(ROOT, "packages/cudoc/dist/node/cli.js")

let temporary: string
beforeAll(() => {
  temporary = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-rag-hosts-"))
})
afterAll(() => fs.rmSync(temporary, { recursive: true, force: true }))

for (const host of BUILT_HOSTS.filter((h) => h.name !== "export")) {
  const site = example(host.name)
  const libraryDir = path.join(site, ".cudoc/documents")
  const collected = fs.existsSync(path.join(libraryDir, "embeds.json"))
  const suite = collected ? describe : describe.skip

  suite(`${host.name}: chunk.mjs on the host's library`, () => {
    let chunks: Chunk[]
    let before: [string, string][]

    beforeAll(() => {
      before = snapshot(libraryDir)
      const dir = path.join(temporary, host.name)
      fs.mkdirSync(dir)
      fs.copyFileSync(
        path.join(ROOT, "examples/rag/chunk.mjs"),
        path.join(dir, "chunk.mjs"),
      )
      // chunk.mjs imports @cudoment/cudoc from where it runs.
      fs.symlinkSync(
        path.join(ROOT, "node_modules"),
        path.join(dir, "node_modules"),
      )
      fs.writeFileSync(
        path.join(dir, "dataset.config.mjs"),
        `export default ${JSON.stringify({ inputDir: path.join(libraryDir, "documents"), outDir: path.join(dir, "dataset") })}\n`,
      )
      fs.writeFileSync(
        path.join(dir, "cudoc.config.mjs"),
        `export default ${JSON.stringify({ sourceRoot: path.join(site, host.sourceDir), outDir: libraryDir })}\n`,
      )
      execFileSync(
        process.execPath,
        [CLI, "dataset", "--config", "dataset.config.mjs"],
        { cwd: dir, stdio: "pipe" },
      )
      execFileSync(process.execPath, ["chunk.mjs"], { cwd: dir, stdio: "pipe" })
      chunks = JSON.parse(
        fs.readFileSync(path.join(dir, "chunks.json"), "utf8"),
      ) as Chunk[]
    })

    if (!collected)
      it.skip(`needs a collected library (npm run build in examples/${host.name})`, () => {})

    it("names each chunk once, from a source file that exists", () => {
      const ids = chunks.map((chunk) => chunk.id)
      expect(ids.length).toBeGreaterThan(0)
      expect(new Set(ids).size).toBe(ids.length)
      for (const chunk of chunks) {
        // An empty source would resolve to the folder itself.
        expect(chunk.source, chunk.id).toMatch(/\.mdx?$/)
        const file = path.resolve(temporary, host.name, chunk.source)
        expect(
          fs.existsSync(file) && fs.statSync(file).isFile(),
          chunk.id,
        ).toBe(true)
        // The file is the chunk's own document.
        expect(chunk.source.replace(/\.mdx?$/, ""), chunk.id).toMatch(
          new RegExp(`(^|/)${chunk.id.split("#")[0]}$`),
        )
      }
    })

    it("takes the leading title as the document's own chunk, however the host wraps it", () => {
      // Docusaurus puts the `# Portable documents` title in a header
      // element; it still opens the chunk named by the document id alone.
      const ids = chunks.map((chunk) => chunk.id)
      expect(ids).toContain("portable")
      expect(ids).not.toContain("portable#portable-documents")
    })

    it("records the sections an embed copies, as on the Markdown example", () => {
      const summary = chunks.find((chunk) => chunk.id === "portable#summary")
      expect(summary?.embeds).toEqual(
        expect.arrayContaining(["reference#limits"]),
      )
    })

    it("leaves the host's library as it was", () => {
      expect(snapshot(libraryDir)).toEqual(before)
    })
  })
}
