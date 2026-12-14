/**
 * The RAG example and the three retrieval tutorials that read its output.
 *
 * `examples/rag` collects two documents, writes a dataset and splits it into
 * `chunks.json` with `chunk.mjs`. Each case builds a copy of the example in a
 * temporary directory, so editing a source sentence never touches the
 * committed documents. The tutorials under it, LangChain, LlamaIndex and an
 * MCP server, install on their own and read only that file.
 *
 * Every child process runs with its network refused: Node children load a
 * module that makes every socket connection and DNS lookup throw, and Python
 * children load a `sitecustomize` that does the same, so a tutorial that
 * downloads anything at run time fails here rather than in a reader's
 * offline build. A unit that is not installed skips with its install command.
 */

import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { ROOT } from "./hosts.js"

const RAG = path.join(ROOT, "examples/rag")
const LANGCHAIN = path.join(RAG, "langchain")
const LLAMAINDEX = path.join(RAG, "llamaindex")
const MCP = path.join(RAG, "mcp")
const CLI = path.join(RAG, "node_modules/@cudoment/cudoc/dist/node/cli.js")
const LIMITS = "Each key may send sixty requests a minute."
const QUESTIONS = [
  "How many requests can a key send in a minute?",
  "What does a failed request return?",
]

type Chunk = { id: string; text: string; source: string; embeds?: string[] }
type Answer = {
  question: string
  results: { id: string; source: string; text: string }[]
}

const installed = {
  rag: fs.existsSync(path.join(RAG, "node_modules/@cudoment/cudoc")),
  langchain: fs.existsSync(path.join(LANGCHAIN, "node_modules/@langchain")),
  llamaindex:
    fs.existsSync(path.join(LLAMAINDEX, ".venv")) &&
    spawnSync("uv", ["--version"]).status === 0,
  mcp: fs.existsSync(path.join(MCP, "node_modules/@modelcontextprotocol/sdk")),
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-rag-"))
afterAll(() => fs.rmSync(scratch, { recursive: true, force: true }))

/** Refuses every connection a Node child opens. */
const offlineNode = path.join(scratch, "offline.mjs")
fs.writeFileSync(
  offlineNode,
  `import dns from "node:dns"
import net from "node:net"
const refuse = () => { throw new Error("network access in an offline test") }
net.Socket.prototype.connect = refuse
dns.lookup = refuse
dns.promises.lookup = refuse
globalThis.fetch = refuse
`,
)
const NODE_OFFLINE = ["--import", pathToFileURL(offlineNode).href]

/** Refuses every connection a Python child opens. */
const offlinePython = path.join(scratch, "python")
fs.mkdirSync(offlinePython)
fs.writeFileSync(
  path.join(offlinePython, "sitecustomize.py"),
  `import socket
def refuse(*args, **kwargs):
    raise OSError("network access in an offline test")
socket.socket.connect = refuse
socket.socket.connect_ex = refuse
socket.create_connection = refuse
socket.getaddrinfo = refuse
`,
)

const node = (cwd: string, args: string[]) =>
  execFileSync(process.execPath, [...NODE_OFFLINE, ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  })

const buildChunks = (
  dir: string,
  config: string,
  out: string,
  collection = "cudoc.config.mjs",
) => {
  node(dir, [CLI, "dataset", "--config", config])
  node(dir, [
    "chunk.mjs",
    "--config",
    config,
    "--collection",
    collection,
    "--out",
    out,
  ])
  return JSON.parse(fs.readFileSync(path.join(dir, out), "utf8")) as Chunk[]
}

/** A copy of the example, built as the three example scripts build it. */
const build = (dir: string) => {
  node(dir, [CLI, "collect", "--config", "cudoc.config.mjs"])
  const keep = buildChunks(dir, "dataset.config.mjs", "chunks.json")
  const expand = buildChunks(
    dir,
    "dataset.expand.config.mjs",
    "chunks.expand.json",
  )
  node(dir, [CLI, "collect", "--config", "cudoc.copied.config.mjs"])
  return {
    keep,
    expand,
    copied: buildChunks(
      dir,
      "dataset.copied.config.mjs",
      "chunks.copied.json",
      "cudoc.copied.config.mjs",
    ),
  }
}

const copyExample = (name: string) => {
  const dir = path.join(scratch, name)
  fs.mkdirSync(dir)
  for (const entry of [
    "docs",
    "chunk.mjs",
    "cudoc.config.mjs",
    "dataset.config.mjs",
    "dataset.expand.config.mjs",
    "copied",
    "cudoc.copied.config.mjs",
    "dataset.copied.config.mjs",
  ])
    fs.cpSync(path.join(RAG, entry), path.join(dir, entry), { recursive: true })
  fs.symlinkSync(path.join(RAG, "node_modules"), path.join(dir, "node_modules"))
  return dir
}

/** A copy of the example with more documents in `docs/`. */
const copyWithDocuments = (name: string, files: Record<string, string>) => {
  const dir = copyExample(name)
  for (const [file, text] of Object.entries(files))
    fs.writeFileSync(path.join(dir, "docs", file), text)
  return dir
}

/** The sentences of a text, its first line (the heading) and code left out. */
const sentences = (text: string) =>
  text
    .split("\n\n")
    .slice(1)
    .filter((block) => !block.startsWith("```"))
    .flatMap((block) => block.split(/(?<=[.?!])\s+/))

/** The fenced blocks of a page, each with the `##` section it sits in. */
const blocks = (file: string) => {
  const found: { section: string; lang: string; value: string }[] = []
  let section = ""
  const lines = fs.readFileSync(path.join(ROOT, file), "utf8").split("\n")
  for (let i = 0; i < lines.length; i++) {
    const heading = /^## (.+)$/.exec(lines[i]!)
    if (heading) section = heading[1]!
    const open = /^(`{3,})(\S*)$/.exec(lines[i]!)
    if (!open) continue
    // A fence closes at a line of as many backticks or more, and a page
    // that never closes one is an error in the page.
    const end = lines.findIndex(
      (line, at) =>
        at > i &&
        /^`{3,}\s*$/.test(line) &&
        line.trim().length >= open[1]!.length,
    )
    if (end < 0) throw new Error(`${file}:${i + 1}: a code fence never closes`)
    found.push({
      section,
      lang: open[2]!,
      value: lines.slice(i + 1, end).join("\n"),
    })
    i = end
  }
  return found
}

const output = (file: string, section: string) =>
  blocks(file).find(
    (block) => block.section === section && block.lang === "text",
  )?.value

const noRepeats = (answers: Answer[]) => {
  for (const { question, results } of answers) {
    const said = results.flatMap((result) => sentences(result.text))
    expect(said.length, question).toBe(new Set(said).size)
  }
}

let chunks: { keep: Chunk[]; expand: Chunk[]; copied: Chunk[] } | undefined
let chunksFile = ""
let copiedFile = ""

beforeAll(() => {
  if (!installed.rag) return
  const dir = copyExample("example")
  chunks = build(dir)
  chunksFile = path.join(dir, "chunks.json")
  copiedFile = path.join(dir, "chunks.copied.json")
})

describe("docs/rag.ko.md", () => {
  it("shows the outputs docs/rag.md shows", () => {
    const outputs = (file: string) =>
      blocks(file)
        .filter((block) => block.lang !== "md")
        .map(({ lang, value }) => ({ lang, value }))
    expect(outputs("docs/rag.ko.md")).toEqual(outputs("docs/rag.md"))
  })
})

describe("examples/rag/copied", () => {
  it("is the example with the embedded sections pasted into the guide", () => {
    const read = (file: string) => fs.readFileSync(path.join(RAG, file), "utf8")
    expect(read("copied/reference.md")).toBe(read("docs/reference.md"))
    // The guide holds the limits and retry sections as the reference does,
    // where the embedding guide has the embed.
    const reference = read("docs/reference.md")
    const section = reference
      .slice(reference.indexOf("## Limits"), reference.indexOf("## Errors"))
      .replace(" (#limits)", "")
      .replace(" (#retry)", "")
    const embedding = read("docs/guide.md")
    const fence = /```cudoc-embed\n[^`]*```\n\n/.exec(embedding)![0]
    expect(read("copied/guide.md")).toBe(embedding.replace(fence, section))
  })
})

if (installed.rag)
  describe("examples/rag chunks", () => {
    it("puts a pasted sentence in two chunks, and an embedded one in one, as docs/rag.md says", () => {
      const holding = (list: Chunk[]) =>
        list
          .filter((chunk) => chunk.text.includes("sixty requests a minute"))
          .map((chunk) => chunk.id)
      expect(holding(chunks!.keep)).toEqual(["reference#limits"])
      expect(holding(chunks!.copied)).toEqual([
        "guide#limits",
        "reference#limits",
      ])
      // The two copies hold the same text, heading included, so they tie.
      const text = (id: string) =>
        chunks!.copied.find((chunk) => chunk.id === id)!.text
      expect(text("guide#limits")).toBe(text("reference#limits"))
      for (const file of ["docs/rag.md", "docs/rag.ko.md"]) {
        const text = fs.readFileSync(path.join(ROOT, file), "utf8")
        const rows = [
          ...text.matchAll(
            /^\| `(docs|copied)\/`[^|]*\| (\d+) +\| (.+?) +\|$/gm,
          ),
        ]
        expect(
          rows.map(([, corpus, count, ids]) => [corpus, Number(count), ids]),
          file,
        ).toEqual([
          ["docs", chunks!.keep.length, "`reference#limits`"],
          [
            "copied",
            chunks!.copied.length,
            "`guide#limits`, `reference#limits`",
          ],
        ])
      }
    })

    it("names every chunk <document>#<anchor> and each once", () => {
      const ids = chunks!.keep.map((chunk) => chunk.id)
      expect(new Set(ids).size).toBe(ids.length)
      expect(ids).toEqual([
        "guide",
        "guide#first-request",
        "reference",
        "reference#limits",
        "reference#retry",
        "reference#errors",
      ])
    })

    it("keeps the limits sentence in reference#limits alone", () => {
      const holding = chunks!.keep.filter((chunk) =>
        chunk.text.includes(LIMITS),
      )
      expect(holding.map((chunk) => chunk.id)).toEqual(["reference#limits"])
      const all = chunks!.keep.map((chunk) => chunk.text).join("\n")
      expect(all.split(LIMITS)).toHaveLength(2)
    })

    it("never collects a document whose ID holds #, and names its file", () => {
      const dir = copyWithDocuments("hash-id", {
        "guide#limits.md": "# Other\n\nDifferent document.\n",
      })
      // The route 1.2.0 needed to collect it, since `/guide#limits` fails.
      fs.writeFileSync(
        path.join(dir, "cudoc.config.mjs"),
        `export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  host: "markdown",
  routes: { "guide#limits": "/other" },
}
`,
      )
      const run = spawnSync(
        process.execPath,
        [...NODE_OFFLINE, CLI, "collect", "--config", "cudoc.config.mjs"],
        { cwd: dir, encoding: "utf8" },
      )
      expect(run.status).toBe(1)
      expect(run.stderr.trim()).toBe(
        'cudoc: document id guide#limits contains "#", which starts an anchor in every reference: docs/guide#limits.md; rename the file or its folder, or leave it out with exclude',
      )
      expect(fs.existsSync(path.join(dir, ".cudoc/documents"))).toBe(false)
    })

    it("keeps a %23 in a file name as written in leads, sections and embeds", () => {
      const dir = copyWithDocuments("literal-percent", {
        "guide%23limits.md":
          "# Literal percent\n\nLiteral document.\n\n## Details (#details)\n\nLiteral section.\n",
        "list.md":
          "# List\n\n```cudoc-embed\nsources: [guide%23limits.md#details]\n```\n\n## Tree (#tree)\n\n```cudoc-embed\nsources: [./]\nrender:\n  type: tree\n```\n",
      })
      node(dir, [CLI, "collect", "--config", "cudoc.config.mjs"])
      const chunks = buildChunks(dir, "dataset.config.mjs", "chunks.json")
      const byId = new Map(chunks.map((chunk) => [chunk.id, chunk]))
      expect(byId.size).toBe(chunks.length)
      expect(byId.get("guide%23limits")).toMatchObject({
        source: "docs/guide%23limits.md",
        text: "Literal percent\n\nLiteral document.",
      })
      expect(byId.get("guide%23limits#details")).toMatchObject({
        source: "docs/guide%23limits.md",
        text: "Details\n\nLiteral section.",
      })
      expect(byId.get("list")?.embeds).toEqual(["guide%23limits#details"])
      expect(byId.get("list#tree")?.embeds).toContain("guide%23limits")
    })

    it("replaces the embed block with the ids of the sections it copies, its subsections included", () => {
      const guide = chunks!.keep.find((chunk) => chunk.id === "guide")!
      expect(guide.embeds).toEqual(["reference#limits", "reference#retry"])
      expect(guide.text).not.toContain("cudoc-embed")
      expect(guide.text).not.toContain("sources:")
    })

    it("repeats no sentence between a section and its child", () => {
      const said = chunks!.keep.flatMap((chunk) => sentences(chunk.text))
      expect(said.length).toBe(new Set(said).size)
      const limits = chunks!.keep.find((c) => c.id === "reference#limits")!
      expect(limits.text).not.toContain("Wait until the minute ends")
    })

    it("keeps an ordinary code block with its language", () => {
      const retry = chunks!.keep.find((c) => c.id === "reference#retry")!
      expect(retry.text).toContain(
        "```sh\ncurl --retry 3 https://api.example.com/v1/items\n```",
      )
    })

    it('leaves the copies out of an "expand" dataset', () => {
      expect(chunks!.expand).toEqual(
        chunks!.keep.map(({ embeds: _embeds, ...chunk }) => chunk),
      )
    })

    const docsAnchorConfig = `import { compileDocument } from "@cudoment/cudoc/markdown"

export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  host: "docs",
  headingIds: "host",
  syntax: { headingAnchor: "host", badge: "off" },
  compilerId: "rag-docs-anchor",
  compiler: (source, { options }) => compileDocument(source, options),
}
`
    it.each([
      ["keep", "dataset.config.mjs"],
      ["expand", "dataset.expand.config.mjs"],
    ])("keeps the Docs MDX Anchor ID with embeds: %s", (embeds, config) => {
      const dir = copyExample(`docs-anchor-${embeds}`)
      fs.unlinkSync(path.join(dir, "docs/reference.md"))
      fs.writeFileSync(
        path.join(dir, "docs/reference.mdx"),
        '# Reference\n\n## Stable\n\nUnanchored body.\n\n## Visible <Anchor id="stable" badge="New" />\n\nBody.\n',
      )
      fs.writeFileSync(
        path.join(dir, "docs/guide.md"),
        "# Guide\n\nIntroduction.\n\n```cudoc-embed\nsources: [reference.mdx#stable]\n```\n",
      )
      fs.writeFileSync(path.join(dir, "cudoc.config.mjs"), docsAnchorConfig)
      node(dir, [CLI, "collect", "--config", "cudoc.config.mjs"])
      const chunks = buildChunks(dir, config, "chunks.json")
      expect
        .soft(chunks.map((chunk) => chunk.id))
        .toEqual(["guide", "reference#stable-1", "reference#stable"])
      expect
        .soft(chunks.find((chunk) => chunk.id === "reference#stable")?.text)
        .toBe("Visible\n\nBody.")
      expect(chunks.find((chunk) => chunk.id === "guide")?.embeds).toEqual(
        embeds === "keep" ? ["reference#stable"] : undefined,
      )
    })

    it("links an unanchored Docs MDX subsection unless includeChildren is false", () => {
      const dir = copyExample("docs-unanchored-retry")
      fs.unlinkSync(path.join(dir, "docs/reference.md"))
      fs.writeFileSync(
        path.join(dir, "docs/reference.mdx"),
        '# Reference\n\n## Limits <Anchor id="limits" />\n\nTen calls a second.\n\n### Retry\n\nWait for the next second.\n',
      )
      fs.writeFileSync(path.join(dir, "cudoc.config.mjs"), docsAnchorConfig)

      for (const includeChildren of [undefined, true, false]) {
        const select =
          includeChildren === undefined
            ? ""
            : `select: { includeChildren: ${includeChildren} }\n`
        fs.writeFileSync(
          path.join(dir, "docs/guide.md"),
          `# Guide\n\nIntroduction.\n\n\`\`\`cudoc-embed\nsources: [reference.mdx#limits]\n${select}\`\`\`\n`,
        )
        node(dir, [CLI, "collect", "--config", "cudoc.config.mjs"])
        const chunks = buildChunks(dir, "dataset.config.mjs", "chunks.json")
        const expected =
          includeChildren === false
            ? ["reference#limits"]
            : ["reference#limits", "reference#retry"]
        expect(chunks.map((chunk) => chunk.id)).toContain("reference#retry")
        expect
          .soft(
            chunks.find((chunk) => chunk.id === "guide")?.embeds,
            `includeChildren: ${includeChildren}`,
          )
          .toEqual(expected)
      }
    })

    it('keeps the text after a copy in the embedding chunk, under "expand" as under "keep"', () => {
      // A copied heading would otherwise open a chunk of its own and take
      // the page's next sentence.
      const dir = copyExample("after")
      const file = path.join(dir, "docs/guide.md")
      const after = "Plan your batches around that number."
      fs.writeFileSync(
        file,
        fs
          .readFileSync(file, "utf8")
          .replace(
            "```\n\n## First request",
            `\`\`\`\n\n${after}\n\n## First request`,
          ),
      )
      const rebuilt = build(dir)
      const guide = rebuilt.keep.find((c) => c.id === "guide")!
      expect(guide.text).toContain(after)
      expect(rebuilt.expand).toEqual(
        rebuilt.keep.map(({ embeds: _embeds, ...chunk }) => chunk),
      )
    })

    it("opens a chunk for a heading inside a quote, which an embed can name", () => {
      const dir = copyExample("quoted")
      fs.writeFileSync(
        path.join(dir, "docs/notes.md"),
        "# Notes\n\n## General (#general)\n\nRead this first.\n\n> ### Pause (#pause)\n>\n> Wait a second between calls.\n\n## Later (#later)\n\n```cudoc-embed\nsources: [notes.md#pause]\n```\n\n## Overview (#overview)\n\n```cudoc-embed\nsources: [reference.md#reference]\n```\n",
      )
      const chunks = build(dir).keep
      const ids = new Set(chunks.map((chunk) => chunk.id))
      expect(chunks.find((c) => c.id === "notes#pause")?.text).toBe(
        "Pause\n\nWait a second between calls.",
      )
      expect(chunks.find((c) => c.id === "notes#general")?.text).toBe(
        "General\n\nRead this first.",
      )
      // The leading title's section is the lead chunk, the document id,
      // and the copy holds every section under it.
      const overview = chunks.find((c) => c.id === "notes#overview")!.embeds!
      expect(overview[0]).toBe("reference")
      expect(overview).toContain("reference#limits")
      // Every section a chunk records as embedded is a chunk itself.
      for (const chunk of chunks)
        for (const id of chunk.embeds ?? []) expect(ids).toContain(id)
    })

    it("names the chunks a copy holds when its own section has no text", () => {
      // A title straight above its first subsection makes no chunk.
      const dir = copyExample("bare")
      fs.writeFileSync(
        path.join(dir, "docs/terms.md"),
        "# Terms\n\n## Quotas (#quotas)\n\nEach key has a daily quota.\n",
      )
      fs.writeFileSync(
        path.join(dir, "docs/notes.md"),
        "# Notes\n\n## Section (#section)\n\n```cudoc-embed\nsources: [terms.md#terms]\n```\n\n## Whole (#whole)\n\n```cudoc-embed\nsources: [terms.md]\n```\n",
      )
      const chunks = build(dir).keep
      expect(chunks.some((c) => c.id === "terms")).toBe(false)
      for (const id of ["notes#section", "notes#whole"])
        expect(chunks.find((c) => c.id === id)?.embeds, id).toEqual([
          "terms#quotas",
        ])
    })

    it("yields no chunk for a section whose only embed copies a document the dataset leaves out", () => {
      const dir = copyExample("unlisted")
      fs.writeFileSync(
        path.join(dir, "docs/notes.md"),
        "# Notes\n\n```cudoc-embed\nsources: [reference.md#limits]\n```\n",
      )
      // The dataset keeps the notes and the guide, not the reference.
      fs.writeFileSync(
        path.join(dir, "dataset.config.mjs"),
        'export default {\n  inputDir: ".cudoc/documents/documents",\n  outDir: ".cudoc/dataset",\n  projectionId: "chunks-v1",\n  documents: ["notes", "guide"],\n}\n',
      )
      const chunks = build(dir).keep
      expect(chunks.some((c) => c.id === "notes")).toBe(false)
      expect(chunks.some((c) => c.id.startsWith("reference"))).toBe(false)
      const ids = new Set(chunks.map((c) => c.id))
      for (const chunk of chunks) {
        expect(chunk.embeds ?? ["kept"], chunk.id).not.toEqual([])
        for (const id of chunk.embeds ?? []) expect(ids.has(id), id).toBe(true)
      }
    })

    it("finds a subsection a replace rule renamed by its place in the source", () => {
      const dir = copyExample("renamed")
      fs.writeFileSync(
        path.join(dir, "docs/notes.md"),
        '# Notes\n\n## Waiting (#waiting)\n\n```cudoc-embed\nsources: [rules.md#limits]\nreplace:\n  - find: "Retry"\n    replace: "Wait"\n```\n',
      )
      // Anchors made from the heading text, which the rule rewrites.
      fs.writeFileSync(
        path.join(dir, "docs/rules.md"),
        "# Rules\n\n## Limits\n\nTen calls a second.\n\n### Retry\n\nWait for the next second.\n\n## Wait\n\nA section of its own, outside the copy.\n",
      )
      const chunks = build(dir).keep
      expect(chunks.find((c) => c.id === "notes#waiting")?.embeds).toEqual([
        "rules#limits",
        "rules#retry",
      ])
    })

    it("links the original selected sections when replace changes the heading count", () => {
      const dir = copyExample("reshaped")
      fs.writeFileSync(
        path.join(dir, "docs/notes.md"),
        '# Notes\n\n## Waiting (#waiting)\n\n```cudoc-embed\nsources: [rules.md#limits]\nreplace:\n  - find: "Retry"\n    replace: "Wait"\n  - find: "### Obsolete"\n    replace: "Obsolete"\n```\n',
      )
      fs.writeFileSync(
        path.join(dir, "docs/rules.md"),
        "# Rules\n\n## Limits\n\nTen calls a second.\n\n### Retry\n\nWait for the next second.\n\n### Obsolete\n\nNo longer used.\n\n## Wait\n\nA section of its own, outside the copy.\n",
      )
      const embeds = build(dir).keep.find(
        (c) => c.id === "notes#waiting",
      )?.embeds
      expect(embeds).toEqual(["rules#limits", "rules#retry", "rules#obsolete"])
    })

    it('points a table at its rows\' sections and a tree at the lead chunks it lists, under "keep"', () => {
      const dir = copyExample("derived")
      const write = (file: string, text: string) => {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
        fs.writeFileSync(path.join(dir, file), text)
      }
      // Each row's section has a subsection, and each listed document has
      // a section, that the derived block shows none of.
      write(
        "docs/rules.md",
        "# Rules\n\nThe rules in brief.\n\n## Alpha (#alpha)\n\nAlpha body.\n\n### Alpha detail (#alpha-detail)\n\nDetail body.\n\n## Beta (#beta)\n\nBeta body.\n",
      )
      write(
        "docs/notes.md",
        "# Notes\n\n## Summary (#summary)\n\n```cudoc-embed\nsources: [rules.md]\nselect:\n  depth: 2\nrender:\n  type: table\n  columns: [title, link, summary]\n```\n",
      )
      write(
        "docs/guides/index.md",
        "# Guides\n\n```cudoc-embed\nsources: [./]\nrender:\n  type: tree\n```\n",
      )
      write(
        "docs/guides/overview.md",
        "# Overview\n\nWhere to start.\n\n## Setup (#setup)\n\nInstall first.\n",
      )
      write("docs/guides/checkout.md", "# Checkout\n\nTake a payment.\n")
      node(dir, [CLI, "collect", "--config", "cudoc.config.mjs"])
      const chunks = buildChunks(dir, "dataset.config.mjs", "chunks.json")
      const embedsOf = (id: string) =>
        chunks.find((chunk) => chunk.id === id)?.embeds
      expect(embedsOf("notes#summary")).toEqual(["rules#alpha", "rules#beta"])
      expect(embedsOf("guides/index")).toEqual([
        "guides/checkout",
        "guides/overview",
      ])
      // Each named chunk exists, with the text the reader writes there.
      const text = (id: string) => chunks.find((chunk) => chunk.id === id)?.text
      expect(text("rules#alpha")).toBe("Alpha\n\nAlpha body.")
      expect(text("guides/checkout")).toBe("Checkout\n\nTake a payment.")
      expect(text("guides/overview")).toBe("Overview\n\nWhere to start.")
    })

    it("fences a code block longer than any run of backticks in it", () => {
      const dir = copyExample("backticks")
      fs.writeFileSync(
        path.join(dir, "docs/rules.md"),
        "# Rules\n\n## Fences (#fences)\n\n````md\nIntro\n```\nAfter\n````\n",
      )
      const chunk = build(dir).keep.find((c) => c.id === "rules#fences")
      expect(JSON.stringify(chunk)).toContain(
        "````md\\nIntro\\n```\\nAfter\\n````",
      )
    })

    it("fences a code block with many short runs of backticks", () => {
      const dir = copyExample("many-backticks")
      fs.writeFileSync(
        path.join(dir, "docs/rules.md"),
        `# Rules\n\n## Fences (#fences)\n\n\`\`\`\`js\n${"const a = `x`\n".repeat(100_000)}\`\`\`\`\n`,
      )
      const chunk = build(dir).keep.find((c) => c.id === "rules#fences")
      expect(JSON.stringify(chunk)).toContain("```js\\nconst a = `x`")
    })

    it("keeps a section's range open past a heading inside a quote", () => {
      const dir = copyExample("aside")
      fs.writeFileSync(
        path.join(dir, "docs/rules.md"),
        "# Rules\n\n## Limits\n\nTen calls a second.\n\n> ## Aside\n>\n> A note in a quote.\n\n### Retry\n\nWait for the next second.\n\n## Next\n\nOutside the copy.\n",
      )
      fs.writeFileSync(
        path.join(dir, "docs/notes.md"),
        "# Notes\n\n## Waiting (#waiting)\n\n```cudoc-embed\nsources: [rules.md#limits]\n```\n",
      )
      expect(
        build(dir).keep.find((c) => c.id === "notes#waiting")?.embeds,
      ).toEqual(["rules#limits", "rules#aside", "rules#retry"])
    })

    it("keeps the subsections of a section inside a quote", () => {
      const dir = copyExample("quoted-range")
      fs.writeFileSync(
        path.join(dir, "docs/rules.md"),
        "# Rules\n\n> ## Limits (#limits)\n>\n> Ten calls a second.\n>\n> ### Retry (#retry)\n>\n> Wait for the next second.\n\n## Next\n\nOutside the copy.\n",
      )
      fs.writeFileSync(
        path.join(dir, "docs/notes.md"),
        "# Notes\n\n## Waiting (#waiting)\n\n```cudoc-embed\nsources: [rules.md#limits]\n```\n",
      )
      expect(
        build(dir).keep.find((c) => c.id === "notes#waiting")?.embeds,
      ).toEqual(["rules#limits", "rules#retry"])
    })

    it("keeps the sections of a quote nested in a quoted section", () => {
      const dir = copyExample("nested-quote")
      fs.writeFileSync(
        path.join(dir, "docs/rules.md"),
        "# Rules\n\n> ## Limits (#limits)\n>\n> Ten calls a second.\n>\n> > ### Detail (#detail)\n> >\n> > A finer point.\n>\n> ### Retry (#retry)\n>\n> Wait for the next second.\n\n## Next\n\nOutside the copy.\n",
      )
      fs.writeFileSync(
        path.join(dir, "docs/notes.md"),
        "# Notes\n\n## Waiting (#waiting)\n\n```cudoc-embed\nsources: [rules.md#limits]\n```\n",
      )
      expect(
        build(dir).keep.find((c) => c.id === "notes#waiting")?.embeds,
      ).toEqual(["rules#limits", "rules#detail", "rules#retry"])
    })

    it("links headings in footnote definitions the selected section retains", () => {
      const dir = copyExample("footnote-heading")
      fs.writeFileSync(
        path.join(dir, "docs/reference.md"),
        "# Reference\n\n## Limits (#limits)\n\nRead the note.[^note]\n\n### Backoff (#backoff)\n\nWait before trying again.\n\n## Closing (#closing)\n\nClose.\n\n[^note]:\n    ### Retry (#retry)\n\n    Retry note.\n",
      )
      fs.writeFileSync(
        path.join(dir, "docs/notes.md"),
        "# Notes\n\n```cudoc-embed\nsources: [reference.md#limits]\nselect: { depth: 3 }\n```\n",
      )
      node(dir, [CLI, "collect", "--config", "cudoc.config.mjs"])
      const chunks = buildChunks(dir, "dataset.config.mjs", "chunks.json")
      expect(chunks.find((chunk) => chunk.id === "guide")?.embeds).toEqual([
        "reference#limits",
        "reference#backoff",
        "reference#retry",
      ])
      expect(chunks.find((chunk) => chunk.id === "notes")?.embeds).toEqual([
        "reference#backoff",
      ])
    })

    it("names each chunk's file the same under roots as under sourceRoot", () => {
      const dir = copyExample("roots")
      const config = path.join(dir, "cudoc.config.mjs")
      const text = fs.readFileSync(config, "utf8")
      expect(text).toContain('sourceRoot: "docs"')
      fs.writeFileSync(
        config,
        text.replace('sourceRoot: "docs"', 'roots: [{ dir: "docs" }]'),
      )
      const sources = new Set(build(dir).keep.map((chunk) => chunk.source))
      expect([...sources].sort()).toEqual([
        "docs/guide.md",
        "docs/reference.md",
      ])
    })

    it("follows a changed source sentence after a rebuild", () => {
      const dir = copyExample("edited")
      const file = path.join(dir, "docs/reference.md")
      const edited = "Each key may send thirty requests a minute."
      fs.writeFileSync(
        file,
        fs.readFileSync(file, "utf8").replace(LIMITS, edited),
      )
      const rebuilt = build(dir).keep
      const limits = rebuilt.find((c) => c.id === "reference#limits")!
      expect(limits.text).toBe(`Limits\n\n${edited}`)
      expect(rebuilt.some((chunk) => chunk.text.includes(LIMITS))).toBe(false)
    })

    const withoutQuote = {
      guide: "Guide\n\nGuide introduction.\n\nAfter the embed.",
      "reference#quoted": "",
    }
    const withoutComponent = { "reference#widget": "" }
    it.each<{
      name: string
      projection: Record<string, string[]>
      textChanges: Record<string, string>
      embedOptions?: string
      includeRetry?: boolean
    }>([
      {
        name: "excludeNodeTypes: blockquote",
        projection: { excludeNodeTypes: ["blockquote"] },
        textChanges: withoutQuote,
      },
      {
        name: "excludeNodeTypes: component",
        projection: { excludeNodeTypes: ["mdxJsxFlowElement"] },
        textChanges: withoutComponent,
      },
      {
        name: "excludeComponents: Details",
        projection: { excludeComponents: ["Details"] },
        textChanges: withoutComponent,
      },
      {
        name: "excludeNodeTypes: code",
        projection: { excludeNodeTypes: ["code"] },
        textChanges: {
          "reference#retry": "Retry\n\nWait for the next second.",
          "reference#code-only": "Code only",
        },
      },
      {
        name: "stripProperties: lang in a filtered tree",
        projection: {
          excludeNodeTypes: ["blockquote"],
          stripProperties: ["lang"],
        },
        textChanges: {
          ...withoutQuote,
          "reference#retry":
            "Retry\n\nWait for the next second.\n\n```\necho retry\n```",
          "reference#code-only": "Code only\n\n```\necho code-only\n```",
        },
      },
      {
        name: "stripProperties: embedded",
        projection: { stripProperties: ["embedded"] },
        textChanges: {},
      },
      {
        name: "stripProperties: anchor metadata",
        projection: { stripProperties: ["hProperties", "id"] },
        textChanges: {},
      },
      {
        name: "includeChildren: false in a filtered tree",
        projection: { excludeComponents: ["Details"] },
        textChanges: withoutComponent,
        embedOptions: "select: { includeChildren: false }\n",
        includeRetry: false,
      },
      {
        name: "replace renames a heading in a filtered tree",
        projection: {
          excludeNodeTypes: ["blockquote"],
          stripProperties: ["hProperties"],
        },
        textChanges: withoutQuote,
        embedOptions: 'replace:\n  - find: "Retry"\n    replace: "Wait"\n',
      },
    ])(
      "uses the original chunk structure with $name",
      ({
        name,
        projection,
        textChanges,
        embedOptions = "",
        includeRetry = true,
      }) => {
        const dir = copyExample(name)
        fs.unlinkSync(path.join(dir, "docs/reference.md"))
        fs.writeFileSync(
          path.join(dir, "docs/reference.mdx"),
          [
            "# Reference",
            "Reference introduction.",
            "## Limits (#quota)",
            "Ten calls a second.",
            "> ### Quoted (#quoted)\n>\n> Quoted detail.",
            "<Details>\n\n### Widget (#widget)\n\nWidget detail.\n\n</Details>",
            "### Retry",
            "Wait for the next second.",
            "```sh\necho retry\n```",
            "#### Code only (#code-only)",
            "```sh\necho code-only\n```",
            "## Wait",
            "Outside the copy.",
          ].join("\n\n") + "\n",
        )
        fs.writeFileSync(
          path.join(dir, "docs/guide.md"),
          [
            "# Guide",
            "Guide introduction.",
            "> Quoted introduction.\n>\n> ```cudoc-embed\n> sources: [reference.mdx#quoted]\n> ```",
            "```cudoc-embed\nsources: [reference.mdx#quota]\n" +
              embedOptions +
              "```",
            "After the embed.",
          ].join("\n\n") + "\n",
        )
        node(dir, [CLI, "collect", "--config", "cudoc.config.mjs"])
        const ids = [
          "guide",
          "reference",
          "reference#quota",
          "reference#quoted",
          "reference#widget",
          "reference#retry",
          "reference#code-only",
          "reference#wait",
        ]
        for (const [embeds, config] of [
          ["keep", "dataset.config.mjs"],
          ["expand", "dataset.expand.config.mjs"],
        ] as const) {
          const baseline = buildChunks(dir, config, `baseline.${embeds}.json`)
          expect(
            baseline.map((chunk) => chunk.id),
            embeds,
          ).toEqual(ids)
          expect(baseline[0]?.embeds, embeds).toEqual(
            embeds === "keep"
              ? [
                  "reference#quoted",
                  "reference#quota",
                  "reference#widget",
                  ...(includeRetry
                    ? ["reference#retry", "reference#code-only"]
                    : []),
                ]
              : undefined,
          )
          if (embeds === "expand" && embedOptions.startsWith("replace:")) {
            const expanded = fs.readFileSync(
              path.join(dir, ".cudoc/dataset-expand/documents/guide.json"),
              "utf8",
            )
            expect(expanded).toContain('"value":"Wait"')
          }
          const configName = `projected.${embeds}.config.mjs`
          fs.writeFileSync(
            path.join(dir, configName),
            `import base from "./${config}"\nexport default { ...base, ...${JSON.stringify(projection)} }\n`,
          )
          const projected = buildChunks(
            dir,
            configName,
            `projected.${embeds}.json`,
          )
          expect
            .soft(
              projected.map((chunk) => chunk.id),
              embeds,
            )
            .toEqual(ids)
          expect
            .soft(
              projected.map((chunk) => chunk.embeds),
              embeds,
            )
            .toEqual(baseline.map((chunk) => chunk.embeds))
          expect
            .soft(
              projected.map((chunk) => chunk.text),
              embeds,
            )
            .toEqual(
              baseline.map((chunk) => textChanges[chunk.id] ?? chunk.text),
            )
          expect
            .soft(projected.map((chunk) => chunk.text).join("\n"), embeds)
            .not.toContain("sources:")
        }
      },
    )

    it.each([
      { embeds: "keep", change: "drops" },
      { embeds: "keep", change: "moves" },
      { embeds: "expand", change: "drops" },
      { embeds: "expand", change: "moves" },
    ])(
      "stops when $embeds projection unexpectedly $change an embed",
      ({ embeds, change }) => {
        const dir = copyExample(`mismatched-${embeds}-${change}`)
        build(dir)
        const expanded = embeds === "expand"
        const suffix = expanded ? ".expand" : ""
        const document = path.join(
          dir,
          `.cudoc/dataset${expanded ? "-expand" : ""}/documents/guide.json`,
        )
        const tree = JSON.parse(fs.readFileSync(document, "utf8"))
        const index = tree.children.findIndex(
          (child: {
            lang?: string
            data?: { cudoc?: { embedded?: unknown } }
          }) =>
            expanded
              ? child.data?.cudoc?.embedded
              : child.lang === "cudoc-embed",
        )
        expect(index).toBeGreaterThan(0)
        const [embed] = tree.children.splice(index, 1)
        if (change === "moves") tree.children.push(embed)
        fs.writeFileSync(document, JSON.stringify(tree))
        const out = `chunks${suffix}.json`
        const chunks = path.join(dir, out)
        const previous = fs.readFileSync(chunks, "utf8")
        expect(() =>
          node(dir, [
            "chunk.mjs",
            "--config",
            `dataset${suffix}.config.mjs`,
            "--out",
            out,
          ]),
        ).toThrow(
          "Rebuild the dataset: projected AST for guide does not match its source",
        )
        expect(fs.readFileSync(chunks, "utf8")).toBe(previous)
      },
    )

    it("lists the selected sections in the order the sources name them", () => {
      const dir = copyExample("source-order")
      fs.writeFileSync(
        path.join(dir, "docs/guide.md"),
        "# Guide\n\nIntroduction.\n\n```cudoc-embed\nsources: [reference.md#retry, reference.md#limits]\n```\n",
      )
      node(dir, [CLI, "collect", "--config", "cudoc.config.mjs"])
      const chunks = buildChunks(dir, "dataset.config.mjs", "chunks.json")
      expect(chunks.find((chunk) => chunk.id === "guide")?.embeds).toEqual([
        "reference#retry",
        "reference#limits",
      ])
    })

    describe("an embed's prepared block", () => {
      // The guide's first block has two sources, and its second block one.
      const guide =
        "# Guide\n\nIntroduction.\n\n```cudoc-embed\nsources: [reference.md#limits, reference.md#errors]\n```\n\n## First request (#first-request)\n\nSend one request.\n\n```cudoc-embed\nsources: [reference.md#retry]\n```\n"
      const modes = [
        { embeds: "keep", config: "dataset.config.mjs", out: "chunks.json" },
        {
          embeds: "expand",
          config: "dataset.expand.config.mjs",
          out: "chunks.expand.json",
        },
      ] as const
      const embedsFile = ".cudoc/documents/embeds.json"
      type Prepared = {
        schemaVersion: number
        configuration: string
        sourceHashes: Record<string, string>
        blocks: Record<string, unknown>
        provenance: Record<
          string,
          { takes: { reference: string; copy?: unknown }[] }
        >
      }
      /** The key of the guide's block `number` in a record of `embeds.json`. */
      const guideKey = (record: object, number: number) =>
        Object.keys(record).find((key) => key.startsWith(`guide:${number}:`))!

      let dir = ""
      /** What the first build wrote: `embeds.json` and both chunk files. */
      const built = new Map<string, Buffer>()
      beforeAll(() => {
        dir = copyExample("prepared")
        fs.writeFileSync(path.join(dir, "docs/guide.md"), guide)
        node(dir, [CLI, "collect", "--config", "cudoc.config.mjs"])
        for (const { config, out } of modes) buildChunks(dir, config, out)
        for (const file of [embedsFile, ...modes.map(({ out }) => out)])
          built.set(file, fs.readFileSync(path.join(dir, file)))
      })

      /** Puts back what the first build wrote, then changes `embeds.json`. */
      const prepare = (change?: ((data: Prepared) => void) | "remove") => {
        for (const [file, bytes] of built)
          fs.writeFileSync(path.join(dir, file), bytes)
        const file = path.join(dir, embedsFile)
        if (change === "remove") fs.unlinkSync(file)
        else if (change) {
          const data = JSON.parse(built.get(embedsFile)!.toString()) as Prepared
          change(data)
          fs.writeFileSync(file, JSON.stringify(data))
        }
      }
      const chunk = ({ config, out }: (typeof modes)[number]) =>
        node(dir, ["chunk.mjs", "--config", config, "--out", out])

      it("links every source of each block", () => {
        const chunks = JSON.parse(
          built.get("chunks.json")!.toString(),
        ) as Chunk[]
        const embedsOf = (id: string) =>
          chunks.find((chunk) => chunk.id === id)?.embeds
        expect(embedsOf("guide")).toEqual([
          "reference#limits",
          "reference#retry",
          "reference#errors",
        ])
        expect(embedsOf("guide#first-request")).toEqual(["reference#retry"])
      })

      const notFound = "cudoc: prepared embeds not found"
      const missing =
        "cudoc: prepared embed missing in guide; recollect documents"
      const stale =
        "cudoc: stale prepared embeds for guide; recollect documents"
      const noBlock = (number: number) =>
        `Recollect the documents: no prepared block for guide embed ${number}`
      it.each<{
        name: string
        change: ((data: Prepared) => void) | "remove"
        keep: string
        expand: string
      }>([
        {
          name: "embeds.json is missing",
          change: "remove",
          keep: notFound,
          expand: notFound,
        },
        {
          name: "no block is prepared",
          change: (data) => {
            data.blocks = {}
          },
          keep: noBlock(1),
          expand: missing,
        },
        {
          name: "the second block is missing",
          change: (data) => {
            delete data.blocks[guideKey(data.blocks, 2)]
          },
          keep: noBlock(2),
          expand: missing,
        },
        {
          name: "the second block was prepared for another body",
          change: (data) => {
            const key = guideKey(data.blocks, 2)
            data.blocks[key.replace(/:[^:]+$/, `:${"0".repeat(64)}`)] =
              data.blocks[key]
            delete data.blocks[key]
          },
          keep: noBlock(2),
          expand: missing,
        },
        {
          name: "the guide's source changed since preparation",
          change: (data) => {
            data.sourceHashes.guide = "0".repeat(64)
          },
          keep: stale,
          expand: stale,
        },
        {
          name: "a source document changed since preparation",
          change: (data) => {
            data.sourceHashes.reference = "0".repeat(64)
          },
          keep: stale,
          expand: stale,
        },
        {
          name: "it was prepared for another configuration",
          change: (data) => {
            data.configuration = "0".repeat(64)
          },
          keep: stale,
          expand: stale,
        },
        {
          name: "an earlier schema wrote it",
          change: (data) => {
            data.schemaVersion = 2
          },
          keep: stale,
          expand: stale,
        },
      ])(
        "stops before writing when $name, keeping the previous chunks",
        ({ change, ...errors }) => {
          prepare(change)
          for (const mode of modes) {
            expect
              .soft(() => chunk(mode), mode.embeds)
              .toThrow(errors[mode.embeds])
            expect
              .soft(fs.readFileSync(path.join(dir, mode.out)), mode.embeds)
              .toEqual(built.get(mode.out))
          }
        },
      )

      // The chunker takes each block's sections from the source ASTs, so the
      // records of what a block took do not change what it writes.
      it.each<{ name: string; change: (data: Prepared) => void }>([
        {
          name: "the two-source block keeps the take of one source",
          change: (data) => {
            const record = data.provenance[guideKey(data.provenance, 1)]!
            expect(record.takes.map(({ reference }) => reference)).toEqual([
              "reference.md#limits",
              "reference.md#errors",
            ])
            record.takes = record.takes.slice(0, 1)
          },
        },
        {
          name: "the two-source block has no takes",
          change: (data) => {
            data.provenance[guideKey(data.provenance, 1)]!.takes = []
          },
        },
        {
          name: "the takes are reversed and lose their copies",
          change: (data) => {
            const record = data.provenance[guideKey(data.provenance, 1)]!
            record.takes = record.takes
              .reverse()
              .map(({ copy: _, ...take }) => take)
          },
        },
        {
          name: "no block has provenance",
          change: (data) => {
            data.provenance = {}
          },
        },
      ])("writes the same chunks when $name", ({ change }) => {
        prepare(change)
        for (const mode of modes) {
          fs.rmSync(path.join(dir, mode.out))
          chunk(mode)
          expect
            .soft(fs.readFileSync(path.join(dir, mode.out)), mode.embeds)
            .toEqual(built.get(mode.out))
        }
      })

      it("has no block for a source that does not resolve, since collection then publishes nothing", () => {
        prepare()
        const file = path.join(dir, "docs/guide.md")
        try {
          fs.writeFileSync(
            file,
            guide.replace("reference.md#errors", "reference.md#nowhere"),
          )
          expect(() =>
            node(dir, [CLI, "collect", "--config", "cudoc.config.mjs"]),
          ).toThrow("guide.md, embed 1: missing section: nowhere")
          expect(fs.readFileSync(path.join(dir, embedsFile))).toEqual(
            built.get(embedsFile),
          )
          for (const mode of modes) {
            chunk(mode)
            expect
              .soft(fs.readFileSync(path.join(dir, mode.out)), mode.embeds)
              .toEqual(built.get(mode.out))
          }
        } finally {
          fs.writeFileSync(file, guide)
        }
      })
    })

    it.each([
      {
        field: "embeds",
        error: "Rebuild the dataset: missing or invalid embeds mode",
      },
      {
        field: "projection",
        error: "Rebuild the dataset: missing or invalid projection options",
      },
      {
        field: "sourcePath",
        error:
          "Recollect the documents: missing or invalid sourcePath for guide",
      },
    ] as const)(
      "preserves the previous chunks when a manifest omits $field",
      ({ field, error }) => {
        const dir = copyExample(`missing-${field}`)
        node(dir, [CLI, "collect", "--config", "cudoc.config.mjs"])
        buildChunks(dir, "dataset.config.mjs", "chunks.json")
        const manifest = path.join(
          dir,
          field === "sourcePath"
            ? ".cudoc/documents/manifest.json"
            : ".cudoc/dataset/manifest.json",
        )
        const data = JSON.parse(fs.readFileSync(manifest, "utf8"))
        if (field === "sourcePath") {
          const guide = data.documents.find(
            (doc: { id: string }) => doc.id === "guide",
          )
          delete guide.sourcePath
        } else {
          delete data[field]
        }
        fs.writeFileSync(manifest, JSON.stringify(data))
        const output = path.join(dir, "chunks.json")
        const previous = fs.readFileSync(output, "utf8")
        expect.soft(() => node(dir, ["chunk.mjs"])).toThrow(error)
        expect(fs.readFileSync(output, "utf8")).toBe(previous)
      },
    )

    it("records an embed inside a quote, and the one after it, by the numbers collection gives them", () => {
      // Collection numbers embeds through the whole tree in document order;
      // one inside a quote counts before a later one at the top level.
      const dir = copyExample("nested")
      fs.writeFileSync(
        path.join(dir, "docs/notes.md"),
        "# Notes\n\n## Waiting (#waiting)\n\n> Before you retry:\n>\n> ```cudoc-embed\n> sources: [reference.md#retry]\n> ```\n\n## Quotas (#quotas)\n\n```cudoc-embed\nsources: [reference.md#limits]\n```\n",
      )
      const chunks = build(dir).keep
      const waiting = chunks.find((c) => c.id === "notes#waiting")!
      expect(waiting.embeds).toEqual(["reference#retry"])
      expect(waiting.text).toBe("Waiting\n\nBefore you retry:")
      expect(chunks.find((c) => c.id === "notes#quotas")?.embeds).toEqual([
        "reference#limits",
        "reference#retry",
      ])
      expect(chunks.some((c) => c.text.includes("sources:"))).toBe(false)
    })

    it("matches what the documentation shows", () => {
      for (const page of ["docs/dataset.md", "docs/dataset.ko.md"]) {
        const shown = blocks(page).filter(
          (block) =>
            block.lang === "json" && block.value.startsWith('[\n  {\n    "id"'),
        )
        expect(shown, page).toHaveLength(1)
        expect(JSON.parse(shown[0]!.value), page).toEqual(chunks!.keep)
        const fence = blocks(page).find(
          (block) => block.lang === "md" && block.value.includes("cudoc-embed"),
        )!
        expect(
          fs.readFileSync(path.join(RAG, "docs/guide.md"), "utf8"),
          page,
        ).toContain(fence.value)
      }
    })
  })
else it.skip("examples/rag: chunking needs npm ci in examples/rag", () => {})

if (installed.rag && installed.langchain)
  describe("examples/rag/langchain", () => {
    const run = (json: boolean) =>
      node(LANGCHAIN, [
        "query.mjs",
        "--chunks",
        chunksFile,
        ...(json ? ["--json"] : []),
      ])

    it("returns the owning section first for each question", () => {
      const answers = JSON.parse(run(true)) as Answer[]
      expect(answers.map((a) => a.question)).toEqual(QUESTIONS)
      expect(answers[0]!.results[0]!.id).toBe("reference#limits")
      expect(answers[1]!.results[0]!.id).toBe("reference#errors")
      noRepeats(answers)
    })

    it("prints what docs/rag.md shows", () => {
      expect(run(false).trimEnd()).toBe(output("docs/rag.md", "LangChain"))
    })

    it("lists the pasted copy first, tied with its source, as docs/rag.md shows", () => {
      const copied = node(LANGCHAIN, ["query.mjs", "--chunks", copiedFile])
      expect(copied.trimEnd()).toBe(
        output("docs/rag.md", "Copies against embeds"),
      )
      expect(copied).toMatch(/1\. guide#limits/)
    })
  })
else
  it.skip("examples/rag/langchain: needs npm ci in examples/rag and examples/rag/langchain", () => {})

if (installed.rag && installed.llamaindex)
  describe("examples/rag/llamaindex", () => {
    const run = (json: boolean) =>
      execFileSync(
        "uv",
        [
          "run",
          "--offline",
          "--locked",
          "query.py",
          "--chunks",
          chunksFile,
          ...(json ? ["--json"] : []),
        ],
        {
          cwd: LLAMAINDEX,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
          env: { ...process.env, PYTHONPATH: offlinePython },
        },
      )

    it("returns the owning section first for each question", () => {
      const answers = JSON.parse(run(true)) as Answer[]
      expect(answers.map((a) => a.question)).toEqual(QUESTIONS)
      expect(answers[0]!.results[0]!.id).toBe("reference#limits")
      expect(answers[1]!.results[0]!.id).toBe("reference#errors")
      noRepeats(answers)
    })

    it("prints what docs/rag.md shows", () => {
      expect(run(false).trimEnd()).toBe(output("docs/rag.md", "LlamaIndex"))
    })
  })
else
  it.skip("examples/rag/llamaindex: needs npm ci in examples/rag, and uv with `uv sync --locked` in examples/rag/llamaindex", () => {})

type ToolResult = {
  isError?: boolean
  content: { type: string; text: string }[]
  structuredContent?: { results?: { id: string; source: string }[] }
}
type McpClient = {
  connect(transport: unknown): Promise<void>
  getServerVersion(): { name: string } | undefined
  listTools(): Promise<{ tools: { name: string; annotations?: unknown }[] }>
  callTool(request: {
    name: string
    arguments: Record<string, unknown>
  }): Promise<ToolResult>
  close(): Promise<void>
}

if (installed.rag && installed.mcp)
  describe("examples/rag/mcp", () => {
    const sdk = (file: string) =>
      import(
        pathToFileURL(
          path.join(
            MCP,
            "node_modules/@modelcontextprotocol/sdk/dist/esm",
            file,
          ),
        ).href
      )

    const connect = async (file: string) => {
      const { Client } = (await sdk("client/index.js")) as {
        Client: new (info: { name: string; version: string }) => McpClient
      }
      const { StdioClientTransport } = (await sdk("client/stdio.js")) as {
        StdioClientTransport: new (options: {
          command: string
          args: string[]
          cwd: string
          stderr: "ignore"
        }) => { pid: number | null }
      }
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [...NODE_OFFLINE, "server.mjs", file],
        cwd: MCP,
        stderr: "ignore",
      })
      const client = new Client({ name: "rag-test", version: "1.0.0" })
      await client.connect(transport)
      return { client, transport }
    }

    it("answers over stdio and shuts down", async () => {
      const { client, transport } = await connect(chunksFile)
      expect(client.getServerVersion()?.name).toBe("cudoc-sections")

      const { tools } = await client.listTools()
      expect(tools.map((tool) => tool.name).sort()).toEqual([
        "get_section",
        "search_sections",
      ])
      for (const tool of tools)
        expect(tool.annotations).toMatchObject({ readOnlyHint: true })

      const search = async (query: string) =>
        (
          await client.callTool({
            name: "search_sections",
            arguments: { query },
          })
        ).structuredContent!.results!.map((result) => result.id)
      expect((await search(QUESTIONS[0]!))[0]).toBe("reference#limits")
      expect((await search(QUESTIONS[1]!))[0]).toBe("reference#errors")

      const section = await client.callTool({
        name: "get_section",
        arguments: { id: "reference#limits" },
      })
      expect(section.isError).toBeFalsy()
      expect(section.content[0]!.text).toBe(`Limits\n\n${LIMITS}`)

      const unknown = await client.callTool({
        name: "get_section",
        arguments: { id: "reference#nowhere" },
      })
      expect(unknown.isError).toBe(true)
      expect(unknown.content[0]!.text).toContain("reference#nowhere")

      const pid = transport.pid!
      await client.close()
      const deadline = Date.now() + 5_000
      const alive = () => {
        try {
          process.kill(pid, 0)
          return true
        } catch {
          return false
        }
      }
      while (alive() && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 50))
      expect(alive()).toBe(false)
    })

    it("writes nothing but protocol messages to stdout", () => {
      const run = spawnSync(
        process.execPath,
        [...NODE_OFFLINE, "server.mjs", chunksFile],
        { cwd: MCP, input: "", encoding: "utf8", timeout: 10_000 },
      )
      expect(run.stdout).toBe("")
      expect(run.stderr).toContain("cudoc-sections: 6 sections")
    })

    it("prints what docs/rag.md shows", () => {
      expect(node(MCP, ["client.mjs", "--chunks", chunksFile]).trimEnd()).toBe(
        output("docs/rag.md", "MCP server"),
      )
    })
  })
else
  it.skip("examples/rag/mcp: needs npm ci in examples/rag and examples/rag/mcp", () => {})
