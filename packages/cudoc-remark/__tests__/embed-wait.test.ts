/**
 * A development server may compile a page before the collector has published
 * the prepared embeds. The three prepared-embeds errors carry a code, and
 * `waitForPrepared` keeps trying on them for a while before throwing.
 */

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, expect, it } from "vitest"
import { unified } from "unified"
import remarkParse from "remark-parse"
import { buildDocuments } from "@cudoment/cudoc/node/library"
import {
  expandPreparedEmbeds,
  prepareEmbeds,
} from "@cudoment/cudoc/node/prepare-embeds"
import embed, { type EmbedPluginOptions } from "../src/embed.js"

const temporary: string[] = []
afterEach(() => {
  for (const dir of temporary.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

const PAGE = "# Guide\n\n```cudoc-embed\nsources: [/token.md]\n```\n"

const workspace = () => {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-embed-wait-")),
  )
  temporary.push(root)
  const docs = path.join(root, "docs")
  fs.mkdirSync(docs)
  fs.writeFileSync(path.join(docs, "guide.md"), PAGE)
  fs.writeFileSync(path.join(docs, "token.md"), "# Token\n\nA token.\n")
  const outDir = path.join(root, "out")
  const publish = async () =>
    prepareEmbeds(buildDocuments({ sourceRoot: docs, outDir }), outDir)
  const compile = (
    options: EmbedPluginOptions,
    value = PAGE,
  ): Promise<unknown> => {
    const processor = unified()
      .use(remarkParse)
      .use(embed, { outDir, sourceRoot: docs, ...options })
    const file = {
      path: path.join(docs, "guide.md"),
      value,
      data: {},
      extname: ".md",
    }
    return processor.run(
      processor.parse(value),
      file as never,
    ) as unknown as Promise<unknown>
  }
  return { root, docs, outDir, publish, compile }
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise
  } catch (error) {
    return (error as { code?: string }).code
  }
  return undefined
}

it("codes the missing, stale and block-missing errors", async () => {
  const { docs, outDir, publish, compile } = workspace()
  // No embeds.json yet.
  expect(await codeOf(Promise.resolve().then(() => compile({})))).toBe(
    "CUDOC_EMBEDS_MISSING",
  )
  await publish()
  // The page as compiled is not the page that was prepared.
  expect(await codeOf(compile({}, `${PAGE}\nEdited.\n`))).toBe(
    "CUDOC_EMBED_STALE",
  )
  // A block the preparation lacks.
  const file = path.join(outDir, "embeds.json")
  const prepared = JSON.parse(fs.readFileSync(file, "utf8"))
  prepared.blocks = {}
  fs.writeFileSync(file, JSON.stringify(prepared))
  const tree = unified().use(remarkParse).parse(PAGE)
  let thrown: { code?: string } | undefined
  try {
    expandPreparedEmbeds(tree, {
      outDir,
      documentId: "guide",
      source: fs.readFileSync(path.join(docs, "guide.md"), "utf8"),
    })
  } catch (error) {
    thrown = error as { code?: string }
  }
  expect(thrown?.code).toBe("CUDOC_EMBED_BLOCK_MISSING")
  // The tree is untouched by the failed call.
  expect(JSON.stringify(tree)).toContain("cudoc-embed")
})

it("fails at once by default", async () => {
  const { compile } = workspace()
  const started = Date.now()
  expect(await codeOf(Promise.resolve().then(() => compile({})))).toBe(
    "CUDOC_EMBEDS_MISSING",
  )
  expect(Date.now() - started).toBeLessThan(200)
})

it("waits for the embeds to be published, then splices them", async () => {
  const { publish, compile } = workspace()
  const running = compile({ waitForPrepared: 5000 })
  await new Promise((resolve) => setTimeout(resolve, 400))
  await publish()
  const tree = (await running) as { children: { type: string }[] }
  expect(JSON.stringify(tree)).toContain("A token.")
  expect(JSON.stringify(tree)).not.toContain("cudoc-embed")
})

it("waits out stale embeds too, and gives up with the error after the time", async () => {
  const { docs, publish, compile } = workspace()
  await publish()
  const guide = path.join(docs, "guide.md")
  // The page on disk differs from the collected snapshot until it is restored.
  fs.writeFileSync(guide, `${PAGE}\nEdited.\n`)
  const running = compile({ waitForPrepared: 5000, sourceFromFile: true })
  await new Promise((resolve) => setTimeout(resolve, 400))
  fs.writeFileSync(guide, PAGE)
  expect(JSON.stringify(await running)).toContain("A token.")

  fs.writeFileSync(guide, `${PAGE}\nEdited again.\n`)
  const started = Date.now()
  const code = await codeOf(
    compile({ waitForPrepared: 600, sourceFromFile: true }),
  )
  expect(code).toBe("CUDOC_EMBED_STALE")
  expect(Date.now() - started).toBeGreaterThanOrEqual(550)
})

it("rejects a waitForPrepared that is not a number of milliseconds", () => {
  const { compile } = workspace()
  for (const bad of [-1, Number.NaN, "5"])
    expect(() => compile({ waitForPrepared: bad as never })).toThrow(
      /waitForPrepared/,
    )
})
