/**
 * What a copy keeps working: the links it brought along, the ids its markup
 * names, the title of the document it came from, and the reason when it
 * cannot be made.
 */

import { describe, it, expect, afterEach } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { Root } from "mdast"
import type { DocumentNode } from "../src/document.js"
import { compileDocument } from "../src/markdown.js"
import { runCommand } from "../src/node/command.js"
import { replaceSource } from "../src/node/replace.js"
import {
  buildDocuments,
  buildDocumentsAsync,
  loadLibrary,
  type Library,
  type StoredDocument,
} from "../src/node/library.js"
import {
  buildEmbedRow,
  parseEmbedSpec,
  resolveEmbed,
} from "../src/node/resolve-embed.js"

const temporary: string[] = []
afterEach(() => {
  for (const dir of temporary.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

const project = (files: Record<string, string>) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-copy-"))
  temporary.push(root)
  const sourceRoot = path.join(root, "docs")
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(sourceRoot, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
  return { root, sourceRoot, outDir: path.join(root, "library") }
}

const collected = (files: Record<string, string>): Library => {
  const { sourceRoot, outDir } = project(files)
  buildDocuments({ sourceRoot, outDir })
  return loadLibrary(outDir)
}

const nodesOf = (tree: Root) => {
  const nodes: DocumentNode[] = []
  const walk = (node: DocumentNode) => {
    nodes.push(node)
    node.children?.forEach(walk)
  }
  walk(tree as unknown as DocumentNode)
  return nodes
}

const copy = (library: Library, source: string) =>
  nodesOf(
    resolveEmbed(library, parseEmbedSpec(`sources: [${source}]\n`), {
      documentId: "page",
      prefix: "copy",
    }),
  )

it("finds a document whose file name the disk keeps decomposed", () => {
  const library = collected({
    "page.md": "# Page\n",
    [`${"가이드".normalize("NFD")}.md`]: "# 가이드\n\n## S (#s)\n\nBody\n",
    "guide/a.md": "# A\n\n## S (#s)\n\n[g](../가이드.md)\n",
  })
  expect(
    copy(library, "가이드.md#s").some((node) => node.value === "Body"),
  ).toBe(true)
  const link = copy(library, "guide/a.md#s").find(({ type }) => type === "link")
  expect(link!.url).toBe(`/${"가이드".normalize("NFD")}`)
})

it("keeps a folder private and out whose name the disk keeps decomposed", () => {
  const folder = "내부".normalize("NFD")
  const { sourceRoot, outDir } = project({
    "page.md": "# Page\n",
    [`${folder}/a.md`]: "# A\n",
    [`${folder}/draft/b.md`]: "# B\n",
  })
  buildDocuments({
    sourceRoot,
    outDir,
    private: ["내부/**"],
    exclude: ["내부/draft"],
  })
  expect(
    loadLibrary(outDir).documents.map(({ id, private: hidden }) => [
      id.normalize("NFC"),
      hidden === true,
    ]),
  ).toEqual([
    ["page", false],
    ["내부/a", true],
  ])
})

it("serves a document where Astro does on Starlight", () => {
  const { sourceRoot, outDir } = project({
    "index.md": "# Home\n",
    "FAQ.md": "# F\n",
    "v1.2/notes.md": "# N\n",
  })
  buildDocuments({
    sourceRoot,
    outDir,
    host: "starlight",
    routeSuffix: "/",
    compiler: (text) => compileDocument(text, { host: "starlight" }),
    compilerId: "test",
  })
  expect(
    loadLibrary(outDir)
      .documents.map(({ route }) => route)
      .sort(),
  ).toEqual(["/", "/faq/", "/v12/notes/"])
})

it("replaces text over several lines in a file with Windows line endings", () => {
  const { sourceRoot, outDir } = project({
    "page.md": "# Page\n",
    "guide.md": "# G\r\n\r\n## S (#s)\r\n\r\nfirst line\r\nsecond line\r\n",
    "mark.md": "\uFEFF# M\n\n## S (#s)\n\nold\n\n## T\n\nx\n",
  })
  buildDocuments({ sourceRoot, outDir })
  const library = loadLibrary(outDir)
  const text = (source: string, find: string) =>
    nodesOf(
      resolveEmbed(
        library,
        parseEmbedSpec(
          `sources: [${source}]\nreplace:\n  - find: ${JSON.stringify(find)}\n    replace: new\n`,
        ),
        { documentId: "page", prefix: "copy" },
      ),
    )
      .filter((node) => node.type === "text")
      .map((node) => node.value)
  expect(text("guide.md#s", "first line\nsecond line")).toEqual(["S", "new"])
  // A later rule finds what an earlier one wrote, in either line ending.
  expect(
    replaceSource(
      "OLD\r\nrest\r\n",
      [
        { find: "OLD", replace: "one\ntwo $&" },
        { find: "one\ntwo $&", replace: "done" },
      ],
      "guide",
    ),
  ).toBe("done\r\nrest\r\n")
  // A byte order mark moves no section's range.
  expect(text("mark.md#s", "old")).toEqual(["S", "new"])
})

describe("a link in a copy", () => {
  const files = (written: string) => ({
    "page.md": "# Page\n",
    "guide/a.md": `# A\n\n## S (#s)\n\n[Setup](${written})\n`,
    "guide/my doc.md": "# Mine\n",
    "guide/설치.md": "# 설치\n",
    "guide/50% off.md": "# Off\n",
  })
  const link = (written: string) =>
    copy(collected(files(written)), "guide/a.md#s").find(
      (node) => node.type === "link",
    )!.url

  it("reaches a document whose name the address encodes", () => {
    expect(link("./my%20doc.md")).toBe("/guide/my doc")
    expect(link("/guide/my%20doc.md#top")).toBe("/guide/my doc#top")
    // markdown-it stores a Korean name encoded; remark keeps it as written.
    expect(link("./%EC%84%A4%EC%B9%98.md")).toBe("/guide/설치")
    expect(link("./설치.md")).toBe("/guide/설치")
    expect(link("./50%25%20off.md")).toBe("/guide/50% off")
  })

  it("keeps an encoded path that names no document as written", () => {
    expect(link("./my%20file.pdf")).toBe("/guide/my%20file.pdf")
    expect(link("./100%.pdf")).toBe("/guide/100%.pdf")
  })
})

describe("ids a copy's raw HTML names", () => {
  it("follow their new names in every attribute that holds one", () => {
    const html = copy(
      collected({
        "page.md": "# Page\n",
        "a.md": [
          "# A",
          "",
          "## S (#s)",
          "",
          '<svg aria-labelledby="t other"><title id="t">T</title><marker id="arrow"></marker><path fill="url(#none)" marker-end="url(#arrow)" style="mask: url(\'#arrow\')"/><use href="#arrow"/></svg>',
          "",
          "<svg>",
          "<style>.a{fill:url(#arrow)} .b{fill:url(#none)}</style>",
          "</svg>",
          "",
          '<svg viewBox="0 0 1 1"><style>.c{fill:url(#line)}</style><linearGradient id="line"></linearGradient></svg>',
          "",
          '<label for="field">F</label><input id="field">',
          "",
        ].join("\n"),
      }),
      "a.md#s",
    )
      .filter((node) => node.type === "html" || node.type === "text")
      .map((node) => node.value)
      .join("\n")
    expect(html).toContain('aria-labelledby="copy-1-t other"')
    expect(html).toContain('marker-end="url(#copy-1-arrow)"')
    expect(html).toContain("mask: url('#copy-1-arrow')")
    expect(html).toContain('href="#copy-1-arrow"')
    expect(html).toContain('for="copy-1-field"')
    expect(html).toContain(".a{fill:url(#copy-1-arrow)} .b{fill:url(#none)}")
    expect(html).toContain(".c{fill:url(#copy-1-line)}")
    // An id the copy does not have is not its own to rename.
    expect(html).toContain('fill="url(#none)"')
  })
})

describe("the title of a whole document in a summary table", () => {
  const heading = (depth: number, value: string) => ({
    type: "heading",
    depth,
    children: [{ type: "text", value }],
  })
  const row = (children: object[]) => {
    const tree = { type: "root", children } as unknown as Root
    return buildEmbedRow(
      { id: "billing", route: "/billing", frontmatter: {}, tree } as never,
      undefined,
      tree,
    ).section.title
  }

  it("is the page's own heading, wrapped in a header or not", () => {
    const below = heading(2, "Prerequisites")
    expect(row([heading(1, "Billing"), below])).toBe("Billing")
    expect(
      row([
        {
          type: "header",
          data: { hName: "header" },
          children: [heading(1, "Billing")],
        },
        below,
      ]),
    ).toBe("Billing")
    expect(row([])).toBe("billing")
  })
})

describe("an embed whose replacement does not compile", () => {
  const embed = (find: string, replace: string, regex = false) =>
    `\`\`\`cudoc-embed\nsources: [a.mdx#s]\nreplace:\n  - find: ${JSON.stringify(find)}\n    replace: ${JSON.stringify(replace)}\n${regex ? "    regex: true\n" : ""}\`\`\`\n`
  const files = {
    "a.mdx": "# A\n\n## S (#s)\n\nhello world\n",
    "b.mdx": `# B\n\n${embed("hello", "{ 1 +")}\n${embed("(", "x", true)}`,
  }

  it("says why for each of several", async () => {
    const { root, sourceRoot, outDir } = project(files)
    const config = path.join(root, "config.json")
    fs.writeFileSync(config, JSON.stringify({ sourceRoot, outDir }))
    const errors: string[] = []
    const code = await runCommand(["collect", "--config", config], {
      out: () => {},
      error: (value) => errors.push(String(value)),
    })
    expect(code).toBe(1)
    expect(errors.join("\n")).toMatch(
      /b\.mdx, embed 1: replaced Markdown could not compile in a at source offset \d+: .*closing brace/,
    )
    expect(errors.join("\n")).toMatch(
      /b\.mdx, embed 2: .*invalid replacement 1 in a: Invalid regular expression/,
    )
  })

  it("names the document and the replacement under an asynchronous compiler", async () => {
    const { sourceRoot, outDir } = project({
      ...files,
      "b.mdx": `# B\n\n${embed("hello", "{ 1 +")}`,
    })
    const { resolveEmbedAsync } = await import("../src/node/resolve-embed.js")
    const compiler = async (source: string, { options }: { options: object }) =>
      compileDocument(source, options)
    await buildDocumentsAsync({
      sourceRoot,
      outDir,
      compiler,
      compilerId: "test",
    })
    const library = { ...loadLibrary(outDir), asyncCompiler: compiler }
    const failed = await resolveEmbedAsync(
      library as Library,
      parseEmbedSpec(
        'sources: [a.mdx#s]\nreplace: [{ find: hello, replace: "{ 1 +" }]\n',
      ),
      { documentId: "b", prefix: "copy" },
    ).then(
      () => undefined,
      (error: Error) => error,
    )
    expect(failed?.message).toMatch(
      /replaced Markdown could not compile in a at source offset/,
    )
    expect((failed?.cause as Error).message).toMatch(/closing brace/)
  })
})

describe("a document named like a member of every object", () => {
  it("is collected under its own route", () => {
    const library = collected({
      "constructor.md": "# C\n",
      "toString.md": "# T\n",
    })
    expect(
      library.documents
        .map((document: StoredDocument) => document.route)
        .sort(),
    ).toEqual(["/constructor", "/toString"])
  })
})

it("follows ids a native MDX element names in an attribute", () => {
  const html = JSON.stringify(
    copy(
      collected({
        "page.md": "# Page\n",
        "a.mdx":
          '# A\n\n## S (#s)\n\n<section aria-labelledby="plan other">\n\n<p id="plan">Plan</p>\n\n</section>\n\n<label htmlFor="plan">P</label>\n\n<button aria-controls="plan">B</button>\n\n<Panel aria-controls="plan" />\n',
      }),
      "a.mdx#s",
    ),
  )
  expect(html).toContain('"aria-labelledby":"copy-1-plan other"')
  expect(html).toContain('"name":"htmlFor","value":"copy-1-plan"')
  expect(html).toContain('"name":"aria-controls","value":"copy-1-plan"')
  // What a component does with a name is its own.
  expect(html).toContain('"name":"aria-controls","value":"plan"')
})

it("gives a decomposed file name the route its composed name sets", () => {
  const { sourceRoot, outDir } = project({
    [`${"가이드".normalize("NFD")}.md`]: "# G\n",
  })
  buildDocuments({ sourceRoot, outDir, routes: { 가이드: "/guide" } })
  expect(loadLibrary(outDir).documents.map(({ route }) => route)).toEqual([
    "/guide",
  ])
})

it("serves a document its folder's name repeats where Eleventy does", () => {
  const { sourceRoot, outDir } = project({
    "api/api.md": "# A\n",
    "api/b.md": "# B\n",
    "guide/api/api.md": "# C\n",
    "index.md": "# D\n",
  })
  const routes = (routeSuffix: string) => {
    buildDocuments({
      sourceRoot,
      outDir,
      host: "eleventy",
      routeSuffix,
      compiler: (text) => compileDocument(text, { host: "eleventy" }),
      compilerId: "test",
    })
    return loadLibrary(outDir)
      .documents.map(({ route }) => route)
      .sort()
  }
  expect(routes("/")).toEqual(["/", "/api/", "/api/b/", "/guide/api/"])
  expect(routes(".html")).toEqual([
    "/api/api.html",
    "/api/b.html",
    "/guide/api/api.html",
    "/index.html",
  ])
})
