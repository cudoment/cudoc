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
import type { Root } from "mdast"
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
  // The page as compiled is not the page that was prepared, and neither is
  // its file: one the host alone changed is still the collected page.
  fs.writeFileSync(path.join(docs, "guide.md"), `${PAGE}\nEdited.\n`)
  expect(await codeOf(compile({}, `${PAGE}\nEdited.\n`))).toBe(
    "CUDOC_EMBED_STALE",
  )
  // A block the preparation lacks, after one it has inside a quote, which
  // a splice made while the blocks are still being found would change.
  const two =
    "# Guide\n\n> ```cudoc-embed\n> sources: [/token.md]\n> ```\n\n```cudoc-embed\nsources: [/list.md]\n```\n"
  fs.writeFileSync(path.join(docs, "guide.md"), two)
  fs.writeFileSync(path.join(docs, "list.md"), "# List\n\n- a\n- b\n")
  await publish()
  const file = path.join(outDir, "embeds.json")
  const prepared = JSON.parse(fs.readFileSync(file, "utf8"))
  const keys = Object.keys(prepared.blocks).sort()
  expect(keys).toHaveLength(2)
  delete prepared.blocks[keys.find((key) => key.startsWith("guide:2:"))!]
  fs.writeFileSync(file, JSON.stringify(prepared))
  const tree = unified().use(remarkParse).parse(two)
  const before = JSON.stringify(tree)
  let thrown: { code?: string } | undefined
  try {
    expandPreparedEmbeds(tree, { outDir, documentId: "guide", source: two })
  } catch (error) {
    thrown = error as { code?: string }
  }
  expect(thrown?.code).toBe("CUDOC_EMBED_BLOCK_MISSING")
  // The first block was found, yet the failed call leaves the tree whole.
  expect(JSON.stringify(tree)).toBe(before)
})

it("waits on a page whose tree holds what cannot be cloned", async () => {
  const { docs, outDir, publish } = workspace()
  await publish()
  // An earlier plugin's function in the tree's data.
  const mark = () => (tree: Root) => {
    tree.data = { ...tree.data, render: () => "x" } as Root["data"]
  }
  for (const value of [PAGE, "# Plain\n\nNo embed.\n"]) {
    const processor = unified()
      .use(remarkParse)
      .use(mark)
      .use(embed, { outDir, sourceRoot: docs, waitForPrepared: 1000 })
    const file = {
      path: path.join(docs, "guide.md"),
      value,
      data: {},
      extname: ".md",
    }
    const tree = (await processor.run(
      processor.parse(value),
      file as never,
    )) as unknown as Root
    expect(typeof (tree.data as { render?: unknown } | undefined)?.render).toBe(
      "function",
    )
  }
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

it("rewrites the page's own links with the routes of the library it splices from", async () => {
  const { docs, outDir, compile } = workspace()
  const page = `${PAGE}\n[Token](token.md)\n`
  const guide = path.join(docs, "guide.md")
  fs.writeFileSync(guide, page)
  const publish = (routeBase: string) =>
    prepareEmbeds(
      buildDocuments({ sourceRoot: docs, outDir, routeBase }),
      outDir,
    )
  await publish("/old/")
  // The page is edited, so the embeds are stale until the next collection,
  // which also moves every route.
  const edited = `${page}\nEdited.\n`
  fs.writeFileSync(guide, edited)
  const running = compile(
    { waitForPrepared: 5000, sourceFromFile: true, localLinks: true },
    edited,
  )
  await new Promise((resolve) => setTimeout(resolve, 400))
  await publish("/new/")
  const tree = JSON.stringify(await running)
  expect(tree).toContain("A token.")
  expect(tree).toContain('"url":"/new/token')
  expect(tree).not.toContain("/old/")
})

it("waits for the routes too, with localLinks, before the first publication", async () => {
  const { publish, compile } = workspace()
  const running = compile({ waitForPrepared: 5000, localLinks: true })
  await new Promise((resolve) => setTimeout(resolve, 400))
  await publish()
  expect(JSON.stringify(await running)).toContain("A token.")
})

it("rejects a waitForPrepared that is not a number of milliseconds", () => {
  const { compile } = workspace()
  for (const bad of [-1, Number.NaN, "5"])
    expect(() => compile({ waitForPrepared: bad as never })).toThrow(
      /waitForPrepared/,
    )
})
