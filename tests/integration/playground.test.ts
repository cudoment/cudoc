/// <reference lib="dom" />
/**
 * The Playground on the documentation site (docs-site/playground/).
 *
 * Parity: the Playground's computation, bundled with its Node shims, and the
 * real Node path (collection on disk, embed preparation, the expanded
 * document a host build reads) take the same two documents and agree on the
 * library, the section an embed selects, the body's order, the copied ids,
 * merged-cell spans and the diagnostics. It needs nothing built.
 *
 * Browser: the built page, served under the path GitHub Pages gives it,
 * recomputes as the documents are edited, in the browser cudoc-export
 * installs. Skips, naming the command, without the bundle or the browser.
 */

import fs from "node:fs"
import http from "node:http"
import type { AddressInfo } from "node:net"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import type { Root } from "mdast"
import type { Browser, Page } from "playwright-core"
import { buildDocuments } from "@cudoment/cudoc/node/library"
import {
  prepareEmbeds,
  readExpandedDocument,
} from "@cudoment/cudoc/node/prepare-embeds"
import type { DocumentNode } from "@cudoment/cudoc/document"
import {
  browserAvailable,
  browserInstallCommand,
  launchBrowser,
} from "cudoc-export/pdf"
import { bundle } from "../../docs-site/playground/build.mjs"
import type {
  PlaygroundFiles,
  PlaygroundResult,
} from "../../docs-site/playground/transform.js"
import type { Example } from "../../docs-site/playground/examples.js"
import { ROOT } from "./hosts.js"

const PLAYGROUND = path.join(ROOT, "docs-site/playground")
const BUNDLE = path.join(ROOT, ".cudoc/playground")

let temporary: string
let runPlayground: (files: PlaygroundFiles) => PlaygroundResult
let EXAMPLES: Example[]

beforeAll(async () => {
  temporary = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-playground-"))
  // The computation as the page bundles it: the workspace source on the
  // shims, built the same way, so a Node import without a shim fails here.
  for (const [entry, file] of [
    ["transform.ts", "transform.mjs"],
    ["examples.ts", "examples.mjs"],
  ])
    await bundle({
      entry: path.join(PLAYGROUND, entry),
      outfile: path.join(temporary, file),
      format: "esm",
      platform: "node",
    })
  ;({ runPlayground } = await import(path.join(temporary, "transform.mjs")))
  ;({ EXAMPLES } = await import(path.join(temporary, "examples.mjs")))
})
afterAll(() => fs.rmSync(temporary, { recursive: true, force: true }))

type NodeResult =
  | {
      tree: Root
      documents: Awaited<ReturnType<typeof buildDocuments>>["documents"]
      configuration: string
      diagnostics: string[]
    }
  | { error: string; diagnostics: string[] }

let run = 0
/** The same files through collection on disk, preparation and expansion. */
async function nodePath(files: PlaygroundFiles): Promise<NodeResult> {
  const dir = path.join(temporary, `node-${++run}`)
  const sourceRoot = path.join(dir, "docs")
  const outDir = path.join(dir, "library")
  fs.mkdirSync(sourceRoot, { recursive: true })
  for (const [name, text] of Object.entries(files))
    fs.writeFileSync(path.join(sourceRoot, name), text)
  const written: string[] = []
  const spy = vi
    .spyOn(process.stderr, "write")
    .mockImplementation((chunk: string | Uint8Array) => {
      written.push(String(chunk))
      return true
    })
  let library
  try {
    library = buildDocuments({ sourceRoot, outDir, host: "markdown" })
  } finally {
    spy.mockRestore()
  }
  const diagnostics = written.join("").split("\n").filter(Boolean)
  try {
    await prepareEmbeds(library, outDir)
  } catch (error) {
    return { error: (error as Error).message, diagnostics }
  }
  return {
    tree: readExpandedDocument(outDir, "index"),
    documents: library.documents,
    configuration: library.configuration,
    diagnostics,
  }
}

/** A Playground warning as collection prints it to stderr. */
const printed = (entry: PlaygroundResult["diagnostics"][number]) =>
  `${entry.file}:${entry.line}: ${entry.code}: ${entry.message}`

const children = (tree: Root) => tree.children as unknown as DocumentNode[]
const text = (node: DocumentNode): string =>
  node.value ?? (node.children ?? []).map(text).join("")
const headings = (tree: Root) =>
  children(tree)
    .filter((node) => node.type === "heading")
    .map((node) => ({
      text: text(node),
      id: node.data?.hProperties?.id,
      embedded: Boolean(
        (node.data?.cudoc as { embedded?: unknown } | undefined)?.embedded,
      ),
    }))
const spans = (tree: Root) =>
  JSON.stringify(tree).match(/"(?:rowSpan|colSpan)":\d+/g) ?? []

/** The two paths agree on everything a reader of the Playground sees. */
async function expectParity(files: PlaygroundFiles) {
  const playground = runPlayground(files)
  const node = await nodePath(files)
  expect(
    playground.diagnostics.filter((d) => d.severity === "warning").map(printed),
  ).toEqual(node.diagnostics)
  if ("error" in node) {
    const error = playground.diagnostics.find((d) => d.severity === "error")
    expect(error, node.error).toBeDefined()
    expect(node.error).toContain(error!.message)
    expect(playground.tree).toBeUndefined()
    return { playground, node }
  }
  expect(playground.diagnostics.filter((d) => d.severity === "error")).toEqual(
    [],
  )
  // The library: the same configuration hash, so the version, options and
  // SHA-256 agree, and every stored document's tree and source snapshot.
  expect(playground.library!.configuration).toBe(node.configuration)
  expect(
    playground.library!.documents.map(
      ({ id, sourcePath, route, tree, source }) => ({
        id,
        sourcePath,
        route,
        tree,
        source,
      }),
    ),
  ).toEqual(
    node.documents.map(({ id, sourcePath, route, tree, source }) => ({
      id,
      sourcePath,
      route,
      tree,
      source,
    })),
  )
  // The page: the section selected, the body's order, the copied ids and
  // the spans, then the whole tree.
  expect(headings(playground.tree!)).toEqual(headings(node.tree))
  expect(children(playground.tree!).map((n) => n.type)).toEqual(
    children(node.tree).map((n) => n.type),
  )
  expect(spans(playground.tree!)).toEqual(spans(node.tree))
  expect(playground.tree).toEqual(node.tree)
  return { playground, node }
}

describe("the Playground bundle", () => {
  it("fails on a Node module it has no shim for, in the browser build", async () => {
    const entry = path.join(temporary, "unshimmed.ts")
    fs.writeFileSync(
      entry,
      'import os from "node:os"\nexport const home = os.homedir()\n',
    )
    await expect(
      bundle({ entry, outfile: path.join(temporary, "unshimmed.js") }),
    ).rejects.toThrow("node:os has no Playground shim")
  })
})

describe("the Playground computes what the Node path does", () => {
  it("for every example it offers", async () => {
    expect(EXAMPLES.map((example) => example.name)).toEqual([
      "Section embed",
      "Table embed",
      "Merged cells",
      "Callout",
    ])
    for (const example of EXAMPLES) {
      const { playground } = await expectParity(example.files)
      expect(playground.html, example.name).toBeTruthy()
    }
  })

  it("selects the section an embed names, with its body in order and ids copied", async () => {
    const files = EXAMPLES[0]!.files
    const { playground } = await expectParity(files)
    expect(headings(playground.tree!)).toEqual([
      { text: "Getting started", id: "getting-started", embedded: false },
      { text: "Limits", id: "embed-1-1-limits", embedded: true },
      { text: "Rate limits", id: "embed-1-1-rate-limits", embedded: true },
    ])
    const changed = await expectParity({
      ...files,
      "index.md": files["index.md"].replace("#limits", "#errors"),
    })
    expect(headings(changed.playground.tree!).map((h) => h.text)).toEqual([
      "Getting started",
      "Errors",
    ])
  })

  it("merges cells, and reports a merged block that is not a rectangle", async () => {
    const merged = await expectParity(EXAMPLES[2]!.files)
    expect(spans(merged.playground.tree!)).toEqual([
      '"rowSpan":2',
      '"rowSpan":2',
      '"colSpan":3',
    ])
    const uneven = await expectParity({
      ...EXAMPLES[2]!.files,
      "reference.md":
        "# API reference\n\n## Error codes\n\n| A | >> | C |\n| - | - | - |\n| a | >> | c |\n| ^^ | x | y |\n",
    })
    expect(uneven.playground.diagnostics.map((d) => d.code)).toEqual([
      "UNEVEN_CELL_SPAN",
    ])
    expect(uneven.playground.diagnostics[0]!.file).toBe("reference.md")
    expect(uneven.playground.html).toContain("<table>")
  })

  it("fails a missing section and an unknown option as the preparation does", async () => {
    const files = EXAMPLES[0]!.files
    const missing = await expectParity({
      ...files,
      "index.md": files["index.md"].replace("#limits", "#limitz"),
    })
    expect(missing.playground.diagnostics).toEqual([
      {
        severity: "error",
        file: "index.md",
        message: "missing section: limitz",
      },
    ])
    const unknown = await expectParity({
      ...files,
      "index.md": files["index.md"].replace(
        "sources:",
        "colour: red\nsources:",
      ),
    })
    expect(unknown.playground.diagnostics[0]!.message).toMatch(
      /unknown embed option "colour"/,
    )
  })
})

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
}

/** Serves the bundle below `/cudoc/playground/`, as GitHub Pages does. */
function serve(root: string, base: string): Promise<http.Server> {
  const server = http.createServer((request, response) => {
    const url = decodeURIComponent(new URL(request.url!, "http://x").pathname)
    if (!url.startsWith(base)) {
      response.writeHead(404).end()
      return
    }
    const file = path.join(
      root,
      url.slice(base.length).replace(/(^|\/)$/, "$1index.html"),
    )
    if (!file.startsWith(root) || !fs.existsSync(file)) {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, {
      "content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
    })
    fs.createReadStream(file).pipe(response)
  })
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(server)),
  )
}

const built = fs.existsSync(path.join(BUNDLE, "index.html"))
const available = built && (await browserAvailable())
const reason = !built
  ? "needs the Playground bundle; run npm run docs:playground"
  : `needs the browser; run ${browserInstallCommand().join(" ")}`

describe("the Playground in the browser", () => {
  if (!available) {
    console.log(`playground browser: ${reason}`)
    it.skip(reason, () => {})
    return
  }
  let browser: Browser
  let server: http.Server
  let page: Page
  const errors: string[] = []

  beforeAll(async () => {
    server = await serve(BUNDLE, "/cudoc/playground/")
    browser = await launchBrowser()
    page = await browser.newPage()
    page.on("pageerror", (error) => errors.push(error.message))
    const { port } = server.address() as AddressInfo
    await page.goto(`http://127.0.0.1:${port}/cudoc/playground/`)
    await page.waitForFunction(() => document.body.dataset.revision === "1")
  })
  afterAll(async () => {
    await browser?.close()
    await new Promise((resolve) => server?.close(resolve))
  })

  const revision = async () =>
    Number(await page.getAttribute("body", "data-revision"))
  /** Rewrites one document and waits for the page to recompute. */
  const edit = async (
    file: "index" | "reference",
    change: (text: string) => string,
  ) => {
    const before = await revision()
    const box = page.locator(`#file-${file}`)
    await box.fill(change(await box.inputValue()))
    await page.waitForFunction(
      (n) => Number(document.body.dataset.revision) > n,
      before,
    )
  }
  const choose = async (name: string) => {
    const before = await revision()
    await page.selectOption("#example", { label: name })
    await page.waitForFunction(
      (n) => Number(document.body.dataset.revision) > n,
      before,
    )
  }
  const preview = () => page.frameLocator("#preview").locator("body")
  /** The rendered page, as the iframe's DOM holds it. */
  const dom = () => preview().innerHTML()
  /** The resolved tree, as the AST tab shows it. */
  const tree = async (): Promise<Root | undefined> => {
    const value = (await page.locator("#ast").textContent()) ?? ""
    return value.startsWith("{") ? (JSON.parse(value) as Root) : undefined
  }
  const diagnostics = () =>
    page.locator("#diagnostics li").evaluateAll((items) =>
      items.map((item) => ({
        severity: (item as HTMLElement).dataset.severity,
        code: (item as HTMLElement).dataset.code,
        text: item.textContent,
      })),
    )

  it("shows the embedded section and moves with its target", async () => {
    expect(await preview().locator("h2").getAttribute("id")).toBe(
      "embed-1-1-limits",
    )
    expect(await dom()).toContain("You may make 100 calls a minute")
    expect(headings((await tree())!).map((h) => h.text)).toEqual([
      "Getting started",
      "Limits",
      "Rate limits",
    ])
    await edit("index", (text) => text.replace("#limits", "#errors"))
    expect(await dom()).toContain("A failed call answers")
    expect(await dom()).not.toContain("100 calls")
    expect(headings((await tree())!).map((h) => [h.text, h.id])).toEqual([
      ["Getting started", "getting-started"],
      ["Errors", "embed-1-1-errors"],
    ])
  })

  it("switches tabs from the keyboard", async () => {
    await page.focus("#tab-output")
    await page.keyboard.press("ArrowRight")
    expect(await page.isVisible("#panel-ast")).toBe(true)
    expect(await page.isHidden("#panel-output")).toBe(true)
    expect(await page.evaluate(() => document.activeElement?.id)).toBe(
      "tab-ast",
    )
    await page.keyboard.press("End")
    expect(await page.isVisible("#panel-diagnostics")).toBe(true)
    await page.click("#tab-output")
    expect(await page.isVisible("#panel-output")).toBe(true)
  })

  it("merges a cell and unmerges it", async () => {
    await choose("Merged cells")
    const merged = "| ^^   | ^^     | Malformed value |"
    expect(await preview().locator("td[rowspan='2']").count()).toBe(2)
    expect(spans((await tree())!)).toEqual([
      '"rowSpan":2',
      '"rowSpan":2',
      '"colSpan":3',
    ])
    await edit("reference", (text) =>
      text.replace(merged, "| E401 | 401    | Malformed value |"),
    )
    expect(await preview().locator("[rowspan]").count()).toBe(0)
    expect(await dom()).toContain("E401")
    expect(spans((await tree())!)).toEqual(['"colSpan":3'])
    await edit("reference", (text) =>
      text.replace("| E401 | 401    | Malformed value |", merged),
    )
    expect(await preview().locator("td[rowspan='2']").count()).toBe(2)
  })

  it("reports a broken anchor as an input error and recovers", async () => {
    // Each starts from the example whose index embeds #error-codes.
    await choose("Merged cells")
    await edit("index", (text) => text.replace("#error-codes", "#error-kodes"))
    expect(await page.isVisible("#failure")).toBe(true)
    expect(await page.textContent("#failure")).toBe(
      "Input error: missing section: error-kodes",
    )
    expect(await page.isHidden("#preview")).toBe(true)
    expect(await tree()).toBeUndefined()
    expect(await diagnostics()).toEqual([
      {
        severity: "error",
        code: undefined,
        text: "error: index.md missing section: error-kodes",
      },
    ])
    expect(await page.textContent("#diagnostic-count")).toBe("1")
    await edit("index", (text) => text.replace("#error-kodes", "#error-codes"))
    expect(await page.isHidden("#failure")).toBe(true)
    expect(await diagnostics()).toEqual([])
    expect(await dom()).toContain("Malformed value")
    expect(headings((await tree())!)[1]!.text).toBe("Error codes")
  })

  it("warns about a merged block that is not a rectangle and still renders", async () => {
    // Each starts from the example whose index embeds #error-codes.
    await choose("Merged cells")
    const table = (last: string) =>
      `# API reference\n\n## Error codes\n\n| A | >> | C |\n| - | - | - |\n| a | >> | c |\n| ${last} | x | y |\n`
    await edit("reference", () => table("^^"))
    expect(await diagnostics()).toEqual([
      expect.objectContaining({
        severity: "warning",
        code: "UNEVEN_CELL_SPAN",
      }),
    ])
    expect(await page.isHidden("#failure")).toBe(true)
    expect(await preview().locator("td[colspan='2']").count()).toBe(1)
    expect(await tree()).toBeDefined()
    await edit("reference", () => table("b"))
    expect(await diagnostics()).toEqual([])
    expect(
      await page.$eval(
        "#no-diagnostics",
        (element) => (element as HTMLElement).hidden,
      ),
    ).toBe(false)
  })

  it("keeps a raw HTML table but not its handlers, in a sandboxed iframe", async () => {
    // Each starts from the example whose index embeds #error-codes.
    await choose("Merged cells")
    const raw =
      '<table onclick="alert(1)" style="color:red" data-note="kept"><tr><td onmouseover="alert(2)">cell</td></tr></table>\n\n<a href="javascript:alert(3)">link</a> <img src="x" onerror="parent.document.title=\'run\'" alt="x">'
    const title = await page.title()
    await edit(
      "reference",
      () => `# API reference\n\n## Error codes\n\n${raw}\n`,
    )
    expect(await page.getAttribute("#preview", "sandbox")).toBe("")
    const table = preview().locator("table")
    expect(await table.count()).toBe(1)
    expect(await table.getAttribute("data-note")).toBe("kept")
    expect(await table.getAttribute("onclick")).toBeNull()
    expect(await table.getAttribute("style")).toBeNull()
    expect(await preview().locator("td").getAttribute("onmouseover")).toBeNull()
    expect(await preview().locator("td").textContent()).toBe("cell")
    expect(await preview().locator("a").getAttribute("href")).toBeNull()
    expect(await preview().locator("img").getAttribute("onerror")).toBeNull()
    expect(await dom()).not.toMatch(/on(?:click|mouseover|error)=|javascript:/)
    // The tree is the product's output, which keeps the HTML as written.
    expect(JSON.stringify(await tree())).toContain('onclick=\\"alert(1)\\"')
    expect(await page.title()).toBe(title)
    expect(errors).toEqual([])
  })
})
