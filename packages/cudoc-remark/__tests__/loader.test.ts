/**
 * The loader that ties a document to the prepared library. It has to leave
 * the document meaning what it meant, change its text whenever the library
 * changes, and be undone exactly by the embed plugin's freshness check.
 */

import type { Root } from "mdast"
import remarkParse from "remark-parse"
import { unified } from "unified"
import { VFile } from "vfile"
import cudocPrepare from "../src/prepare.js"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, expect, it } from "vitest"
import { compile } from "@mdx-js/mdx"
import cudocLibraryLoader, {
  LIBRARY_LOADER,
  hasEmbedFence,
  libraryFingerprint,
  libraryLoader,
  stripLibraryMarker,
} from "../src/loader.js"

const temporary: string[] = []
afterEach(() => {
  for (const dir of temporary.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

const PAGE = "# Title\n\nBody.\n\n```cudoc-embed\nsources: [a.md]\n```\n"

const run = (
  source: string | Buffer,
  outDir: string,
  rootContext?: string,
  localLinks = true,
) => {
  const dependencies: string[] = []
  const output = cudocLibraryLoader.call(
    {
      getOptions: () => ({ outDir, localLinks }),
      rootContext,
      addDependency: (file: string) => dependencies.push(file),
    },
    source,
  )
  return { output, dependencies }
}

it("appends a marker that follows the library and declares the dependency", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-loader-"))
  temporary.push(root)
  const outDir = path.join(root, ".cudoc/documents")
  fs.mkdirSync(outDir, { recursive: true })
  expect(libraryFingerprint(outDir)).toBe("")

  fs.writeFileSync(path.join(outDir, "embeds.json"), '{"blocks":{}}')
  const first = libraryFingerprint(outDir)
  expect(first).toMatch(/^[0-9a-f]{64}$/)
  const before = run(PAGE, outDir)
  expect(before.output).toBe(`${PAGE}\n\n[cudoc-library]: #${first}\n`)
  expect(before.dependencies).toEqual([
    path.join(outDir, "embeds.json"),
    path.join(outDir, "pages.json"),
  ])
  expect(stripLibraryMarker(before.output)).toBe(PAGE)

  // A changed library changes the output, which is what a bundler that
  // compares outputs needs to see; running twice does not stack markers.
  fs.writeFileSync(path.join(outDir, "embeds.json"), '{"blocks":{"a":1}}')
  fs.utimesSync(
    path.join(outDir, "embeds.json"),
    new Date(),
    new Date(Date.now() + 5000),
  )
  const after = run(before.output, outDir)
  expect(after.output).not.toBe(before.output)
  expect(after.output.match(/\[cudoc-library\]/g)).toHaveLength(1)
  expect(stripLibraryMarker(after.output)).toBe(PAGE)

  // New routes alone change it too: the embed plugin's `localLinks` writes
  // them into the page.
  fs.writeFileSync(
    path.join(outDir, "pages.json"),
    '{"schemaVersion":1,"pages":[]}',
  )
  expect(run(before.output, outDir).output).not.toBe(after.output)

  // The rule is plain JSON, with the fingerprint taken when it is built.
  const rule = libraryLoader(outDir, { localLinks: true })
  expect(rule).toEqual({
    loader: LIBRARY_LOADER,
    options: {
      outDir,
      fingerprint: libraryFingerprint(outDir, { localLinks: true }),
      localLinks: true,
    },
  })
  expect(JSON.parse(JSON.stringify(rule))).toEqual(rule)

  // A relative outDir resolves from the bundler's root, and a Buffer is text.
  const relative = run(Buffer.from(PAGE), ".cudoc/documents", root)
  expect(relative.dependencies).toEqual([
    path.join(outDir, "embeds.json"),
    path.join(outDir, "pages.json"),
  ])
})

it("leaves a page with no embed fence alone: no dependency, no marker", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-loader-"))
  temporary.push(root)
  const outDir = path.join(root, ".cudoc/documents")
  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, "embeds.json"), '{"blocks":{}}')

  const plain = run("# Title\n\nBody.\n", outDir)
  expect(plain.output).toBe("# Title\n\nBody.\n")
  expect(plain.dependencies).toEqual([])

  // A marker an earlier run left is taken off a page that no longer embeds.
  const marked = run(PAGE, outDir).output
  expect(marked).toContain("[cudoc-library]")
  expect(
    run(marked.replace(/```cudoc-embed[\s\S]*?```/, ""), outDir).output,
  ).not.toContain("[cudoc-library]")

  // Changing the library does not change what such a page compiles from.
  fs.writeFileSync(path.join(outDir, "embeds.json"), '{"blocks":{"a":1}}')
  expect(run("# Title\n\nBody.\n", outDir).output).toBe(plain.output)
})

it("ties a page with a relative document link to the routes alone", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-loader-"))
  temporary.push(root)
  const outDir = path.join(root, ".cudoc/documents")
  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, "embeds.json"), '{"blocks":{}}')
  fs.writeFileSync(path.join(outDir, "pages.json"), '{"pages":[]}')
  const page = "# Title\n\nSee [the guide](./guide.md#start).\n"
  const linked = run(page, outDir)
  // localLinks writes the routes into it, so a route change reaches it.
  expect(linked.dependencies).toEqual([path.join(outDir, "pages.json")])
  expect(stripLibraryMarker(linked.output)).toBe(page)
  expect(linked.output).toMatch(/\[cudoc-library\]: #[0-9a-f]{64}\n$/)
  // New embeds change nothing in it; new routes do.
  fs.writeFileSync(path.join(outDir, "embeds.json"), '{"blocks":{"a":1}}')
  expect(run(page, outDir).output).toBe(linked.output)
  fs.writeFileSync(path.join(outDir, "pages.json"), '{"pages":[{"id":"x"}]}')
  fs.utimesSync(
    path.join(outDir, "pages.json"),
    new Date(),
    new Date(Date.now() + 5000),
  )
  expect(run(page, outDir).output).not.toBe(linked.output)
  // Only the routes count, not what else the pages say.
  const routed = run(page, outDir).output
  fs.writeFileSync(
    path.join(outDir, "pages.json"),
    '{"pages":[{"id":"x","title":"Retitled"}]}',
  )
  fs.utimesSync(
    path.join(outDir, "pages.json"),
    new Date(),
    new Date(Date.now() + 10000),
  )
  expect(run(page, outDir).output).toBe(routed)
  // Without localLinks, as on Docusaurus and Nextra, nothing writes routes
  // into the page and it depends on nothing.
  expect(run(page, outDir, undefined, false).dependencies).toEqual([])
  expect(run(PAGE, outDir, undefined, false).dependencies).toEqual([
    path.join(outDir, "embeds.json"),
  ])
  // A definition counts, and so does an address the plugin decodes or
  // spells in capitals; an absolute, external or fragment link does not.
  expect(run("[g]: ../guide.mdx\n", outDir).dependencies).toHaveLength(1)
  // A reference, whose label `linkReferences` may define as a document,
  // which the loader cannot see.
  for (const link of ["[Read][guide]", "[Read][]", "[guide]"])
    expect(run(`${link}\n`, outDir).dependencies).toHaveLength(1)
  expect(run("[Read][guide]\n", outDir, undefined, false).dependencies).toEqual(
    [],
  )
  for (const link of [
    "[go](guide%2Emd)",
    "[go](Guide.MD)",
    "[go](<a b.md>)",
    "[go](guide(v2).md)",
    '[go](guide(v2).md "Title")',
  ])
    expect(run(`${link}\n`, outDir).dependencies).toHaveLength(1)
  for (const other of [
    "[a](/guide.md)",
    "[a](https://x.example/a.md)",
    "[a](#top)",
    "[a](./image.png)",
  ])
    expect(run(`${other}\n`, outDir).dependencies).toEqual([])
})

it("finds an embed fence by its opening line, in a quote or a list too", () => {
  expect(hasEmbedFence("a\n\n```cudoc-embed\nx\n```\n")).toBe(true)
  expect(hasEmbedFence("~~~~ cudoc-embed\nx\n~~~~\n")).toBe(true)
  expect(hasEmbedFence("> ```cudoc-embed\n> x\n> ```\n")).toBe(true)
  expect(hasEmbedFence("- item\n\n  ```cudoc-embed\n  x\n  ```\n")).toBe(true)
  // The parser reads the info word after escapes and character references.
  expect(hasEmbedFence("```cudoc&#45;embed\nx\n```\n")).toBe(true)
  expect(hasEmbedFence("```cudoc&#x2D;embed\nx\n```\n")).toBe(true)
  expect(hasEmbedFence("```cudoc\\-embed\nx\n```\n")).toBe(true)
  expect(hasEmbedFence("```cudoc&hyphen;embed\nx\n```\n")).toBe(true)
  expect(hasEmbedFence("```cudoc&#45;embedded\nx\n```\n")).toBe(false)
  expect(hasEmbedFence("```js&#99999999;\nx\n```\n")).toBe(false)
  expect(hasEmbedFence("1. ```cudoc-embed\n   x\n   ```\n")).toBe(true)
  // Containers inside containers, each with its own marker.
  expect(hasEmbedFence("- - ~~~cudoc-embed\n    x\n    ~~~\n")).toBe(true)
  expect(hasEmbedFence("> - 1. ```cudoc-embed\n")).toBe(true)
  expect(hasEmbedFence("```js\nconst a = 1\n```\n")).toBe(false)
  expect(hasEmbedFence("Write cudoc-embed fences like this.\n")).toBe(false)
  expect(hasEmbedFence("```cudoc-embedded\n```\n")).toBe(false)
})

it("renders nothing in Markdown and in MDX", async () => {
  const marker = "\n\n[cudoc-library]: #abc123\n"
  for (const format of ["md", "mdx"] as const) {
    const code = String(
      await compile(
        { value: `# Title\n\nBody.${marker}`, path: `doc.${format}` },
        { format },
      ),
    )
    expect(code).toContain("Body.")
    expect(code).not.toContain("cudoc-library")
    expect(code).not.toContain("abc123")
  }
})

it("leaves no marker in a block the page never closes", async () => {
  const tree = (source: string) => {
    const file = new VFile({ value: source, path: "page.md" })
    const processor = unified().use(remarkParse).use(cudocPrepare)
    return processor.runSync(processor.parse(file), file) as Root
  }
  for (const end of [
    "```sh\nnpm run build\n",
    "```sh\nnpm run build",
    "```sh\nnpm run build\n\n",
    "<!-- open\n",
    "```sh\nclosed\n```\n",
  ]) {
    const page = `# Page\n\n${end}`
    const last = (source: string) => {
      const { type, value } = tree(source).children.at(-1) as {
        type: string
        value?: string
      }
      return { type, value }
    }
    expect(last(`${page}\n\n[cudoc-library]: #0123abcd\n`), end).toEqual(
      last(page),
    )
  }
})
