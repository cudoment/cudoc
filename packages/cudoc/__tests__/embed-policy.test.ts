/**
 * What an embed may take and how its result is read back: sections chosen
 * inside an anchored source, the marks a spliced block carries, the
 * expanded tree a consumer reads, and the checker's embed policies.
 */

import { describe, it, expect, afterEach } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { Root } from "mdast"
import type { DocumentNode } from "../src/document.js"
import {
  componentUrlAttributes,
  isCommentExpression,
  nodeText,
} from "../src/document.js"
import {
  buildDocuments,
  buildDocumentsAsync,
  loadLibrary,
  type Library,
} from "../src/node/library.js"
import { collectDocuments } from "../src/node/watch.js"
import {
  resolveDocumentEmbeds,
  resolveEmbed,
} from "../src/node/resolve-embed.js"
import {
  PREPARED_EMBEDS_SCHEMA_VERSION,
  expandPreparedEmbeds,
  prepareEmbeds,
  readExpandedDocument,
} from "../src/node/prepare-embeds.js"
import { generateDataset } from "../src/node/dataset.js"
import {
  checkReferences,
  type CheckOptions,
  type ReferenceIssueCode,
} from "../src/node/check.js"
import { renderDocument } from "../src/render.js"
import { compileDocument } from "../src/markdown.js"
import {
  presentDocument,
  resolveCalloutElement,
  withoutPresentation,
} from "../src/present.js"

const temporary: string[] = []
afterEach(() => {
  for (const dir of temporary.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

const workspace = (files: Record<string, string>) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-policy-"))
  temporary.push(root)
  const docs = path.join(root, "docs")
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(docs, name)), { recursive: true })
    fs.writeFileSync(path.join(docs, name), content)
  }
  return { root, docs, outDir: path.join(root, "library") }
}

const build = (
  files: Record<string, string>,
  options: {
    private?: string[]
    host?: "docs"
    componentUrlAttributes?: Record<string, string[]>
  } = {},
): Library => {
  const { docs, outDir } = workspace(files)
  return buildDocuments({ sourceRoot: docs, outDir, ...options })
}

const walk = (node: DocumentNode): DocumentNode[] => [
  node,
  ...(node.children ?? []).flatMap(walk),
]
const headings = (tree: Root) =>
  walk(tree as unknown as DocumentNode)
    .filter((node) => node.type === "heading")
    .map((node) => nodeText(node).trim())

const GEO = [
  "# Reference (#reference)",
  "",
  "## Geo (#geo)",
  "",
  "Intro.",
  "",
  "##### Basics (#geo-basics)",
  "",
  "Geo basics.",
  "",
  "##### Limits (#geo-limits)",
  "",
  "Geo limits.",
  "",
  "## Search (#search)",
  "",
  "##### Basics (#search-basics)",
  "",
  "Search basics.",
  "",
].join("\n")

describe("an anchored source scopes the selection", () => {
  it("takes the headings select names inside the anchored section only", () => {
    const library = build({ "reference.md": GEO, "page.md": "# Page\n" })
    const result = resolveEmbed(
      library,
      { sources: ["reference.md#geo"], select: { depth: 5 } },
      { documentId: "page" },
    )
    expect(headings(result)).toEqual(["Basics", "Limits"])
    expect(nodeText(result as unknown as DocumentNode)).not.toContain(
      "Search basics",
    )
  })

  it("builds a table's rows from the same headings", () => {
    const library = build({ "reference.md": GEO, "page.md": "# Page\n" })
    const result = resolveEmbed(
      library,
      {
        sources: ["reference.md#geo"],
        select: { depth: 5 },
        render: { type: "table", columns: ["title"] },
      },
      { documentId: "page" },
    )
    const cells = walk(result as unknown as DocumentNode)
      .filter((node) => node.type === "tableRow")
      .slice(1)
      .map((row) => nodeText(row).trim())
    expect(cells).toEqual(["Basics", "Limits"])
  })

  it("keeps what a selection of the anchored heading itself took", () => {
    const library = build({ "reference.md": GEO, "page.md": "# Page\n" })
    const own = (select: Parameters<typeof resolveEmbed>[1]["select"]) =>
      headings(
        resolveEmbed(
          library,
          { sources: ["reference.md#geo"], select },
          { documentId: "page" },
        ),
      )
    expect(own({ includeChildren: false })).toEqual(["Geo"])
    expect(own({ depth: 2 })).toEqual(["Geo", "Basics", "Limits"])
    expect(own({ titles: ["Geo"] })).toEqual(["Geo", "Basics", "Limits"])
    expect(own({ anchors: ["geo"] })).toEqual(["Geo", "Basics", "Limits"])
  })

  it("passes the checker for what the resolver can build", () => {
    const library = build({
      "reference.md": GEO,
      "page.md":
        "# Page (#page)\n\n```cudoc-embed\nsources: [reference.md#geo]\nselect: { depth: 5 }\n```\n",
    })
    expect(checkReferences(library).issues).toEqual([])
  })
})

describe("spliced blocks", () => {
  const files = {
    "reference.md": GEO,
    "secret.md": "# Secret (#secret)\n\nHidden words.\n",
    "page.md": [
      "# Page (#page)",
      "",
      "```cudoc-embed",
      "sources: [reference.md#geo-basics]",
      "```",
      "",
      "```cudoc-embed",
      "sources: [reference.md#geo]",
      "select: { depth: 5 }",
      "render: { type: table, columns: [title] }",
      "```",
      "",
      "```cudoc-embed",
      "sources: [reference.md]",
      "render: { type: tree }",
      "```",
      "",
      "```cudoc-embed",
      "sources: [secret.md]",
      "```",
      "",
    ].join("\n"),
  }

  it("mark each top-level node with how its block made it", async () => {
    const { docs, outDir } = workspace(files)
    await collectDocuments({ sourceRoot: docs, outDir, private: ["secret.md"] })
    const tree = readExpandedDocument(outDir, "page")
    const marks = (tree.children as unknown as DocumentNode[]).map((node) => [
      node.type,
      node.data?.cudoc?.embedded?.render,
    ])
    expect(marks).toEqual([
      ["heading", undefined],
      ["heading", "section"],
      ["paragraph", "section"],
      ["table", "table"],
      ["list", "tree"],
      ["heading", "section"],
      ["paragraph", "section"],
    ])
    // A heading keeps what it meant beside the mark.
    expect(
      (tree.children[1] as unknown as DocumentNode).data?.cudoc,
    ).toMatchObject({ kind: "heading", embedded: { render: "section" } })
    // The mark changes nothing a renderer draws.
    expect(renderDocument(tree)).not.toContain("embedded")
  })

  it("keep a nested block's own mark", () => {
    const library = build({
      "reference.md": GEO,
      "middle.md":
        "# Middle (#middle)\n\n## Relay (#relay)\n\nBefore.\n\n```cudoc-embed\nsources: [reference.md#geo]\nselect: { depth: 5 }\nrender: { type: table, columns: [title] }\n```\n",
      "page.md": "# Page\n",
    })
    const result = resolveEmbed(
      library,
      { sources: ["middle.md#relay"] },
      { documentId: "page" },
    )
    expect(
      (result.children as unknown as DocumentNode[]).map((node) => [
        node.type,
        node.data?.cudoc?.embedded?.render,
      ]),
    ).toEqual([
      ["heading", "section"],
      ["paragraph", "section"],
      ["table", "table"],
    ])
  })

  it("read a private document and refuse a stale preparation", async () => {
    const { docs, outDir } = workspace(files)
    await collectDocuments({ sourceRoot: docs, outDir, private: ["secret.md"] })
    expect(nodeText(readExpandedDocument(outDir, "secret") as never)).toContain(
      "Hidden words",
    )
    const manifest = JSON.parse(
      fs.readFileSync(path.join(outDir, "manifest.json"), "utf8"),
    )
    const snapshot = path.join(outDir, "sources/page.json")
    const source = JSON.parse(fs.readFileSync(snapshot, "utf8"))
    source.text += "\nEdited.\n"
    fs.writeFileSync(snapshot, JSON.stringify(source))
    expect(() => readExpandedDocument(outDir, "page")).toThrow(
      /stale prepared embeds for page/,
    )
    expect(manifest.documents.length).toBe(3)
    expect(() => readExpandedDocument(outDir, "nowhere")).toThrow(
      /missing document nowhere/,
    )
  })

  it("go into a dataset only when asked, with private documents still left out", async () => {
    const { root, docs, outDir } = workspace(files)
    await collectDocuments({ sourceRoot: docs, outDir, private: ["secret.md"] })
    const read = (dir: string) =>
      JSON.parse(
        fs.readFileSync(path.join(dir, "documents/page.json"), "utf8"),
      ) as Root
    const kept = path.join(root, "kept")
    generateDataset({ inputDir: path.join(outDir, "documents"), outDir: kept })
    expect(
      walk(read(kept) as unknown as DocumentNode).some(
        (node) => node.type === "code",
      ),
    ).toBe(true)
    const expanded = path.join(root, "expanded")
    generateDataset({
      inputDir: path.join(outDir, "documents"),
      outDir: expanded,
      embeds: "expand",
    })
    const tree = read(expanded) as unknown as DocumentNode
    expect(walk(tree).some((node) => node.type === "code")).toBe(false)
    expect(nodeText(tree)).toContain("Geo basics.")
    expect(nodeText(tree)).toContain("Hidden words")
    expect(fs.existsSync(path.join(expanded, "documents/secret.json"))).toBe(
      false,
    )
    // The manifest says how each dataset read its embeds.
    const manifest = (dir: string) =>
      JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"))
    expect(manifest(kept).embeds).toBe("keep")
    expect(manifest(expanded).embeds).toBe("expand")
  })

  it("keep a document named as a directory of trees names its own files", async () => {
    const { root, docs, outDir } = workspace({
      "meta.md": "# Meta\n",
      "manifest.md": "# Manifest\n",
      "ko/a.md": "# A\n",
    })
    await collectDocuments({ sourceRoot: docs, outDir })
    const run = (options: object) =>
      generateDataset({
        inputDir: path.join(outDir, "documents"),
        outDir: path.join(root, "dataset"),
        ...options,
      }).documents.map(({ id }) => id)
    expect(run({}).sort()).toEqual(["ko/a", "manifest", "meta"])
    expect(run({ documents: ["meta"] })).toEqual(["meta"])
    expect(() => run({ documents: ["ko/a"], scopes: ["en"] })).toThrow(
      /in none of scopes: ko\/a/,
    )
  })

  it("cannot be expanded into a dataset without a library and its preparation", () => {
    const { root, docs, outDir } = workspace(files)
    buildDocuments({ sourceRoot: docs, outDir })
    expect(() =>
      generateDataset({
        inputDir: path.join(outDir, "documents"),
        outDir: path.join(root, "a"),
        embeds: "expand",
      }),
    ).toThrow(/has no embeds.json/)
    const copy = path.join(root, "loose")
    fs.cpSync(path.join(outDir, "documents"), copy, { recursive: true })
    expect(() =>
      generateDataset({
        inputDir: copy,
        outDir: path.join(root, "b"),
        embeds: "expand",
      }),
    ).toThrow(/expand needs the collected library/)
  })
})

const codes = (
  files: Record<string, string>,
  options: CheckOptions = {},
  setup: { private?: string[]; host?: "docs" } = {},
): [ReferenceIssueCode, "error" | "warning"][] =>
  checkReferences(build(files, setup), options).issues.map((issue) => [
    issue.code,
    issue.severity,
  ])

describe("severity", () => {
  const files = {
    "reference.md": GEO,
    "page.md":
      '# Page (#page)\n\n```cudoc-embed\nsources: [reference.md#geo]\nreplace:\n  - find: "gone"\n    replace: "x"\n```\n',
  }

  it("raises or lowers a code where the project says so", () => {
    expect(codes(files)).toEqual([["unmatched-embed-replacement", "warning"]])
    expect(
      codes(files, { severity: { "unmatched-embed-replacement": "error" } }),
    ).toEqual([["unmatched-embed-replacement", "error"]])
    const missing = {
      "page.md": "# Page (#page)\n\n[gone](nowhere.md)\n",
    }
    expect(codes(missing)).toEqual([["missing-document", "error"]])
    expect(
      codes(missing, { severity: { "missing-document": "warning" } }),
    ).toEqual([["missing-document", "warning"]])
  })

  it("refuses a code the checker does not know", () => {
    expect(() =>
      codes(files, {
        severity: { "no-such-code": "error" } as CheckOptions["severity"],
      }),
    ).toThrow(/unknown diagnostic code "no-such-code"/)
    expect(() =>
      codes(files, {
        severity: { "missing-anchor": "fatal" } as never,
      }),
    ).toThrow(/must be error or warning/)
  })
})

describe("private sources", () => {
  const files = {
    "secret.md": "# Secret (#secret)\n\n## Part (#part)\n\nWords.\n",
    "page.md":
      "# Page (#page)\n\n```cudoc-embed\nsources: [secret.md#part]\n```\n\n```cudoc-embed\nsources: [secret.md#part]\nrender: { type: table }\n```\n\n```cudoc-embed\nsources: [secret.md]\nrender: { type: tree }\n```\n",
  }

  it("warns when a published page copies, tabulates or lists a private document", () => {
    expect(codes(files, {}, { private: ["secret.md"] })).toEqual([
      ["private-embed-source", "warning"],
      ["private-embed-source", "warning"],
      ["private-embed-source", "warning"],
    ])
  })

  it("stays quiet on a private page, and when nothing is private", () => {
    expect(codes(files, {}, { private: ["secret.md", "page.md"] })).toEqual([])
    expect(codes(files)).toEqual([])
  })
})

describe("source rules", () => {
  const embed = (source: string, extra = "") =>
    `\`\`\`cudoc-embed\nsources: [${source}]${extra}\n\`\`\`\n`
  const files = {
    "archive/old.md": "# Old (#old)\n\nRetired.\n",
    "drafts/a.md": "# A (#a)\n\n## Part (#part)\n\nWords.\n",
    "drafts/b.md": `# B (#b)\n\n## Relay (#relay)\n\n${embed("a.md#part")}`,
    "drafts/c.md": `# C (#c)\n\n${embed("../archive/old.md")}`,
    "guide/g.md": `# G (#g)\n\n${embed("../shared/s.md")}`,
    "page.md": `# Page (#page)\n\n${embed("drafts/b.md#relay")}\n${embed("drafts/", "\nrender: { type: tree }")}\n${embed("shared/s.md")}`,
    "shared/s.md": "# S (#s)\n\nShared.\n",
  }
  const rules: CheckOptions = {
    embedSources: [
      { sources: ["drafts/**"], from: ["drafts/**"] },
      { sources: ["archive/**"] },
      { sources: ["shared/**"], from: ["drafts/**"] },
      { sources: ["shared/**"], from: ["guide/**"] },
    ],
  }

  it("reports a source on every page its content lands on, nested or listed", () => {
    const result = checkReferences(build(files), rules)
    expect(
      result.issues.map((issue) => [
        issue.documentId,
        issue.code,
        issue.reference,
      ]),
    ).toEqual([
      ["drafts/c", "excluded-embed-source", "../archive/old.md"],
      ["page", "excluded-embed-source", "drafts/b.md#relay"],
      ["page", "excluded-embed-source", "a.md#part"],
      ["page", "excluded-embed-source", "drafts/"],
      ["page", "excluded-embed-source", "drafts/"],
      ["page", "excluded-embed-source", "drafts/"],
      ["page", "excluded-embed-source", "shared/s.md"],
    ])
    const messages = result.issues.map((issue) => issue.message)
    expect(messages[0]).toBe(
      "this embed copies archive/old.md into drafts/c.md, which embedSources does not allow: sources [archive/**] may not be embedded",
    )
    expect(messages[2]).toContain("drafts/a.md into page.md")
    expect(messages[2]).toContain("nested")
    expect(messages[6]).toContain(
      "sources [shared/**] may be embedded only from [drafts/**]; sources [shared/**] may be embedded only from [guide/**]",
    )
  })

  it("matches nothing without rules, and refuses a malformed rule", () => {
    expect(codes(files)).toEqual([])
    expect(() =>
      codes(files, { embedSources: [{ from: ["x/**"] }] as never }),
    ).toThrow("embedSources[0]")
    expect(() =>
      codes(files, { embedSources: { exclude: ["x"] } as never }),
    ).toThrow("embedSources")
  })
})

describe("one tab per copy", () => {
  const TABS = [
    "# Tabs (#tabs)",
    "",
    "## Setup (#setup)",
    "",
    "> [!TAB] One",
    ">",
    "> ### First (#first)",
    ">",
    "> Inside one.",
    "",
    "> [!TAB] Two",
    ">",
    "> ### Second (#second)",
    ">",
    "> Inside two.",
    "",
    "## Plain (#plain)",
    "",
    "Outside.",
    "",
  ].join("\n")
  const embed = (body: string) => ({
    "tabs.md": TABS,
    "page.md": `# Page (#page)\n\n\`\`\`cudoc-embed\n${body}\n\`\`\`\n`,
  })
  const single: CheckOptions = { embedTabs: "single" }

  it("allows a section inside one tab, and anything by default", () => {
    expect(codes(embed("sources: [tabs.md#first]"), single)).toEqual([])
    expect(codes(embed("sources: [tabs.md#setup]"))).toEqual([])
  })

  it("reports a copy that holds a group, spans tabs, or mixes a tab with outside", () => {
    for (const body of [
      "sources: [tabs.md#setup]",
      "sources: [tabs.md#first, tabs.md#second]",
      "sources: [tabs.md#first, tabs.md#plain]",
      "sources: [tabs.md]\nselect: { depth: 3 }",
    ])
      expect(codes(embed(body), single), body).toEqual([
        ["embed-crosses-tabs", "error"],
      ])
  })

  it("leaves a table of rows alone", () => {
    expect(
      codes(
        embed(
          "sources: [tabs.md]\nselect: { depth: 3 }\nrender: { type: table }",
        ),
        single,
      ),
    ).toEqual([])
  })
})

describe("components in a copy", () => {
  const files = {
    "widget.mdx":
      "# W (#w)\n\n## Live (#live)\n\n{/* a note for authors */}\n\n<Chart data={[1]} />\n\n<Badge>new</Badge>\n",
    "page.md":
      "# Page (#page)\n\n```cudoc-embed\nsources: [widget.mdx#live]\n```\n",
  }

  it("reports a component the list does not allow, and never a comment", () => {
    const library = build(files)
    const result = checkReferences(library, { embedComponents: ["Chart"] })
    expect(result.issues.map((issue) => issue.code)).toEqual([
      "unportable-embed-component",
      "disallowed-embed-component",
    ])
    expect(result.issues[0]!.message).not.toContain("mdxFlowExpression")
    expect(result.issues[1]!.message).toContain("<Badge>")
    expect(result.issues[1]!.message).not.toContain("<Chart>")
    expect(
      checkReferences(library, { embedComponents: ["Chart", "Badge"] }).issues,
    ).toHaveLength(1)
  })

  it("renders a comment expression as nothing", () => {
    const library = build({
      "note.mdx": "# N (#n)\n\n{/* hidden */}\n\nShown.\n",
    })
    const html = renderDocument(library.documents[0]!.tree)
    expect(html).toContain("Shown.")
    expect(html).not.toContain("hidden")
  })
})

describe("callouts drawn by a site's component", () => {
  const SOURCE =
    "> [!WARNING] Before you start\n> Keep the key secret.\n\n> [!NOTE]\n> Untitled.\n"

  it("pass the type, the written title and the body, and come back as stored", () => {
    const { tree } = compileDocument(SOURCE, { host: "docs" })
    const stored = JSON.stringify(tree)
    presentDocument(tree, { host: "docs", format: "mdx" })
    const drawn = (tree.children as unknown as DocumentNode[]).map((node) => [
      node.data?.hName,
      node.data?.hProperties,
      node.children!.map((child) => nodeText(child).trim()),
    ])
    expect(drawn).toEqual([
      [
        "Infobox",
        { type: "warning", title: "Before you start" },
        ["Keep the key secret."],
      ],
      ["Infobox", { type: "note" }, ["Untitled."]],
    ])
    // Drawn once: a second run, as after splicing, changes nothing.
    const once = JSON.stringify(tree)
    presentDocument(tree, { host: "docs", format: "mdx" })
    expect(JSON.stringify(tree)).toBe(once)
    withoutPresentation(tree)
    expect(JSON.stringify(tree)).toBe(stored)
  })

  it("stay cudoc's aside on other hosts and on a Nextra .md page", () => {
    for (const target of [
      { host: "next" as const },
      { host: "nextra" as const, format: "md" as const, calloutElement: "X" },
    ]) {
      const { tree } = compileDocument(SOURCE, { host: target.host })
      presentDocument(tree, target)
      expect(tree.children[0]!.data).toMatchObject({ hName: "aside" })
    }
    expect(() => resolveCalloutElement({ name: "Box", tone: "x" })).toThrow(
      "calloutElement",
    )
  })
})

describe("addresses a copied component holds", () => {
  const files = {
    "guides/setup/source.mdx": [
      "# Source (#source)",
      "",
      "## Part (#part)",
      "",
      '<Button href="../next.md">Next</Button>',
      "",
      '<Figure src="./pic.png" caption="Picture" />',
      "",
      '<Card to="../next.md#later" id="card" />',
      "",
      '<Jump href="#part" />',
      "",
      '<Away href="https://example.com/x" />',
      "",
    ].join("\n"),
    "guides/next.md": "# Next (#next)\n\n## Later (#later)\n",
    "guides/setup/pic.png": "png",
    "page.md":
      "# Page (#page)\n\n```cudoc-embed\nsources: [guides/setup/source.mdx#part]\n```\n",
  }
  const attributes = (tree: Root) =>
    Object.fromEntries(
      walk(tree as unknown as DocumentNode)
        .filter((node) => node.type.startsWith("mdxJsx"))
        .map((node) => [
          node.name,
          Object.fromEntries(
            (node.attributes as { name: string; value: unknown }[]).map(
              (attribute) => [attribute.name, attribute.value],
            ),
          ),
        ]),
    )

  it("move with the copy as a Markdown link does, by name and by option", () => {
    const library = build(files, { componentUrlAttributes: { Card: ["to"] } })
    const copied = attributes(
      resolveEmbed(
        library,
        { sources: ["guides/setup/source.mdx#part"] },
        { documentId: "page", prefix: "embed-1" },
      ),
    )
    expect(copied).toEqual({
      Button: { href: "/guides/next" },
      Figure: { src: "/guides/setup/pic.png", caption: "Picture" },
      // Named in the options; its own id stays as written.
      Card: { to: "/guides/next#later", id: "card" },
      Jump: { href: "#embed-1-1-part" },
      Away: { href: "https://example.com/x" },
    })
    // Without the option an attribute the defaults do not name stays.
    expect(
      attributes(
        resolveEmbed(
          build(files),
          { sources: ["guides/setup/source.mdx#part"] },
          { documentId: "page" },
        ),
      ).Card,
    ).toEqual({ to: "../next.md#later", id: "card" })
  })

  it("leave a default attribute alone when its value is a name, not an address", () => {
    const named = {
      "guides/setup/source.mdx":
        '# Source (#source)\n\n## Part (#part)\n\n<Chart data="sales" />\n\n<Video src="dQw4w9WgXcQ" />\n',
      "page.md": files["page.md"],
    }
    const library = build(named)
    expect(
      attributes(
        resolveEmbed(
          library,
          { sources: ["guides/setup/source.mdx#part"] },
          { documentId: "page" },
        ),
      ),
    ).toEqual({ Chart: { data: "sales" }, Video: { src: "dQw4w9WgXcQ" } })
    expect(
      checkReferences(library, { ignore: ["unportable-embed-component"] })
        .issues,
    ).toEqual([])
  })

  it("are prepared rebased, and checked", async () => {
    const { docs, outDir } = workspace(files)
    const options = { componentUrlAttributes: { Card: ["to"] } }
    await collectDocuments({ sourceRoot: docs, outDir, ...options })
    expect(attributes(readExpandedDocument(outDir, "page")).Button).toEqual({
      href: "/guides/next",
    })
    const broken = build(
      {
        ...files,
        "guides/setup/source.mdx": files["guides/setup/source.mdx"]
          .replace('href="../next.md"', 'href="../gone.md"')
          .replace("../next.md#later", "../next.md#nowhere"),
      },
      options,
    )
    expect(
      checkReferences(broken, {
        ignore: ["unportable-embed-component"],
      }).issues.map((issue) => [issue.documentId, issue.code, issue.reference]),
    ).toEqual([
      ["guides/setup/source", "missing-document", "../gone.md"],
      ["guides/setup/source", "missing-anchor", "../next.md#nowhere"],
    ])
    expect(() =>
      build(files, { componentUrlAttributes: { Card: "to" } as never }),
    ).toThrow("componentUrlAttributes")
  })
})

describe("one section twice on a page", () => {
  const files = {
    "reference.md": GEO,
    "middle.md":
      "# Middle (#middle)\n\n## Relay (#relay)\n\n```cudoc-embed\nsources: [reference.md#geo-basics]\n```\n",
  }
  const page = (body: string) =>
    codes({ ...files, "page.md": `# Page (#page)\n\n${body}` })
  const embed = (source: string, extra = "") =>
    "```cudoc-embed\nsources: [" + source + "]" + extra + "\n```\n\n"

  it("is reported where a copy repeats an earlier copy, a nested one or the page's own", () => {
    expect(
      page(embed("reference.md#geo-basics") + embed("reference.md#geo-basics")),
    ).toEqual([["duplicate-embed-section", "warning"]])
    // Geo holds Basics, which the first copy put there.
    expect(
      page(embed("reference.md#geo-basics") + embed("reference.md#geo")),
    ).toEqual([["duplicate-embed-section", "warning"]])
    expect(
      page(embed("middle.md#relay") + embed("reference.md#geo-basics")),
    ).toEqual([["duplicate-embed-section", "warning"]])
    expect(page(embed("page.md#own") + "## Own (#own)\n\nText.\n")).toEqual([
      ["duplicate-embed-section", "warning"],
    ])
  })

  it("is quiet for different sections, and for tables", () => {
    expect(
      page(embed("reference.md#geo-basics") + embed("reference.md#geo-limits")),
    ).toEqual([])
    expect(
      page(
        embed("reference.md#geo-basics") +
          embed("reference.md#geo-basics", "\nrender: { type: table }"),
      ),
    ).toEqual([])
  })
})

describe("policies read what lands on the page", () => {
  const fence = (body: string) => "```cudoc-embed\n" + body + "\n```\n"
  const html = (library: Library, id: string) =>
    renderDocument(resolveDocumentEmbeds(library, id))
  const found = (
    files: Record<string, string>,
    options: CheckOptions,
    setup: { private?: string[] } = {},
  ) =>
    checkReferences(build(files, setup), options).issues.map((issue) => [
      issue.documentId,
      issue.code,
      issue.reference,
    ])

  it("follows a nested embed a replacement points at a private document", () => {
    const files = {
      "open.md": "# Open (#open)\n\nOPEN\n",
      "closed.md": "# Closed (#closed)\n\nSECRET\n",
      "part.md": "# Part (#part)\n\n" + fence("sources: [open.md]"),
      "page.md":
        "# Page (#page)\n\n" +
        fence(
          'sources: [part.md]\nreplace:\n  - find: "open.md"\n    replace: "closed.md"',
        ),
    }
    const setup = { private: ["closed.md"] }
    expect(html(build(files, setup), "page")).toContain("SECRET")
    expect(
      found(files, { severity: { "private-embed-source": "error" } }, setup),
    ).toEqual([["page", "private-embed-source", "closed.md"]])
  })

  it("lists a nested tree by the privacy of the page it lands on, as the renderer does", () => {
    const files = {
      "catalog/open.md": "# Open\n\nShown.\n",
      "catalog/closed.md": "# Secret\n\nHidden.\n",
      "middle.md":
        "# Middle (#middle)\n\n" +
        fence("sources: [catalog/]\nrender: { type: tree }"),
      "page.md": "# Page (#page)\n\n" + fence("sources: [middle.md]"),
    }
    const rules = { embedSources: [{ sources: ["catalog/closed.md"] }] }
    const hidden = { private: ["catalog/closed.md", "page.md"] }
    expect(html(build(files, hidden), "page")).toContain("/catalog/closed")
    expect(found(files, rules, hidden)).toEqual([
      ["page", "excluded-embed-source", "catalog/"],
    ])
    const shown = { private: ["catalog/closed.md"] }
    expect(html(build(files, shown), "page")).not.toContain("/catalog/closed")
    expect(found(files, rules, shown)).toEqual([])
  })

  it("lets a rule without from forbid a source whatever another rule allows", () => {
    const files = {
      "x.md": "# X (#x)\n\nWords.\n",
      "p.md": "# P (#p)\n\n" + fence("sources: [x.md]"),
    }
    for (const from of [undefined, []]) {
      const result = found(files, {
        embedSources: [
          { sources: ["x.md"], ...(from ? { from } : {}) },
          { sources: ["*.md"], from: ["p.md"] },
        ],
      })
      expect(result).toEqual([["p", "excluded-embed-source", "x.md"]])
    }
    expect(
      found(files, { embedSources: [{ sources: ["*.md"], from: ["p.md"] }] }),
    ).toEqual([])
  })

  it("checks the components a replaced nested embed copies", () => {
    const files = {
      "a.md": "# A (#a)\n\nPlain.\n",
      "b.mdx": "# B (#b)\n\n<Chart />\n",
      "mid.md": "# Mid (#mid)\n\n" + fence("sources: [a.md]"),
      "page.md":
        "# Page (#page)\n\n" +
        fence(
          'sources: [mid.md]\nreplace:\n  - find: "a.md"\n    replace: "b.mdx"',
        ),
    }
    expect(() => html(build(files), "page")).toThrow(
      "no portable renderer for Chart",
    )
    expect(found(files, { embedComponents: [] })).toContainEqual([
      "page",
      "disallowed-embed-component",
      "b.mdx",
    ])
  })

  it("finds a group of tabs a replacement makes, at the top and nested", () => {
    const panels = [
      "# Src (#src)",
      "",
      "## Setup (#setup)",
      "",
      "> [!PANEL] One",
      ">",
      "> First.",
      "",
      "> [!PANEL] Two",
      ">",
      "> Second.",
      "",
      "## Tabbed (#tabbed)",
      "",
      "> [!TAB] One",
      ">",
      "> First.",
      "",
      "> [!TAB] Two",
      ">",
      "> Second.",
      "",
      "## Plain (#plain)",
      "",
      "Plain.",
      "",
    ].join("\n")
    const tabs = (tree: Root) =>
      walk(tree as unknown as DocumentNode).filter(
        (node) => node.data?.cudoc?.kind === "tabs",
      ).length
    const top = {
      "src.md": panels,
      "page.md":
        "# Page (#page)\n\n" +
        fence(
          'sources: [src.md#setup]\nreplace:\n  - find: "PANEL"\n    replace: "TAB"',
        ),
    }
    expect(tabs(resolveDocumentEmbeds(build(top), "page"))).toBe(1)
    expect(codes(top, { embedTabs: "single" })).toEqual([
      ["embed-crosses-tabs", "error"],
    ])
    const nested = {
      "src.md": panels,
      "mid.md": "# Mid (#mid)\n\n" + fence("sources: [src.md#plain]"),
      "page.md":
        "# Page (#page)\n\n" +
        fence(
          'sources: [mid.md]\nreplace:\n  - find: "#plain"\n    replace: "#tabbed"',
        ),
    }
    expect(tabs(resolveDocumentEmbeds(build(nested), "page"))).toBe(1)
    expect(codes(nested, { embedTabs: "single" })).toEqual([
      ["embed-crosses-tabs", "error"],
    ])
  })

  it("counts the sections a replaced nested embed copies", () => {
    const files = {
      "a.md": "# A (#a)\n\nA.\n",
      "b.md": "# B (#b)\n\nB.\n",
      "mid.md": "# Mid (#mid)\n\n" + fence("sources: [a.md]"),
      "page.md":
        "# Page (#page)\n\n" +
        fence("sources: [b.md]") +
        "\n" +
        fence(
          'sources: [mid.md]\nreplace:\n  - find: "a.md"\n    replace: "b.md"',
        ),
    }
    expect(codes(files)).toEqual([["duplicate-embed-section", "warning"]])
  })
})

describe("a component address relative without ./", () => {
  const source = (target: string) =>
    `# Src (#src)\n\n## Part (#part)\n\n<Link href="${target}">Open</Link>\n\n[Open](${target})\n`
  const files = {
    "sub/src.mdx": source("guide/help"),
    "sub/guide/help.md": "# Help (#help)\n",
    "page.md":
      "# Page (#page)\n\n```cudoc-embed\nsources: [sub/src.mdx#part]\n```\n",
  }

  it("moves with the copy exactly as the Markdown link beside it", () => {
    const copy = walk(
      resolveEmbed(
        build(files),
        { sources: ["sub/src.mdx#part"] },
        { documentId: "page" },
      ) as unknown as DocumentNode,
    )
    const link = copy.find((node) => node.type === "link")!
    const element = copy.find((node) => node.name === "Link")!
    const href = (element.attributes as { name: string; value: unknown }[])[0]!
    expect(link.url).toBe("/sub/guide/help")
    expect(href.value).toBe(link.url)
  })

  it("is checked in the original as the Markdown link is", () => {
    const checked = (files: Record<string, string>) =>
      checkReferences(build(files), {
        ignore: ["unportable-embed-component"],
      }).issues.map((issue) => [issue.documentId, issue.code, issue.reference])
    expect(checked(files)).toEqual([])
    expect(checked({ ...files, "sub/src.mdx": source("guide/gone") })).toEqual([
      ["sub/src", "missing-document", "guide/gone"],
      ["sub/src", "missing-document", "guide/gone"],
    ])
  })
})

describe("a dotted name in a component's data", () => {
  const files = {
    "guides/setup/source.mdx":
      '# Source (#source)\n\n## Part (#part)\n\n<Chart data="metrics.cpu" />\n\n<Gauge data="1.2.0" />\n\n<Badge data="v1.2" />\n\n<Shot src="pic.png" />\n',
    "guides/setup/pic.png": "png",
    "page.md":
      "# Page (#page)\n\n```cudoc-embed\nsources: [guides/setup/source.mdx#part]\n```\n",
  }

  it("is a name, left as written in a copy and never checked", () => {
    const library = build(files)
    const values = walk(
      resolveEmbed(
        library,
        { sources: ["guides/setup/source.mdx#part"] },
        { documentId: "page" },
      ) as unknown as DocumentNode,
    )
      .filter((node) => node.type.startsWith("mdxJsx"))
      .map((node) => (node.attributes as { value: unknown }[])[0]!.value)
    expect(values).toEqual([
      "metrics.cpu",
      "1.2.0",
      "v1.2",
      "/guides/setup/pic.png",
    ])
    expect(
      checkReferences(library, { ignore: ["unportable-embed-component"] })
        .issues,
    ).toEqual([])
  })

  it("does not read an option inherited from Object for a component named after it", () => {
    const node = {
      type: "mdxJsxFlowElement",
      name: "constructor",
      attributes: [{ type: "mdxJsxAttribute", name: "href", value: "./a.md" }],
    } as unknown as DocumentNode
    expect(componentUrlAttributes(node).map((entry) => entry.value)).toEqual([
      "./a.md",
    ])
    expect(componentUrlAttributes(node, { "*": ["to"] })).toHaveLength(1)
  })
})

describe("a comment expression", () => {
  const expression = (value: string) =>
    ({ type: "mdxFlowExpression", value }) as DocumentNode

  it("is read from the start, so a comment opener inside a line comment hides nothing", () => {
    expect(isCommentExpression(expression("// /*\n42\n/* done */\n"))).toBe(
      false,
    )
    expect(isCommentExpression(expression(" /* a */ // b\n// c\n"))).toBe(true)
    expect(isCommentExpression(expression("/* a // b */\n"))).toBe(true)
    expect(isCommentExpression(expression("/* open"))).toBe(false)
    expect(isCommentExpression(expression("1 /* a */"))).toBe(false)
  })

  it("with a value fails to render without a renderer", () => {
    const { tree } = compileDocument("{// /*\n42\n/* done */\n}\n", {
      format: "mdx",
    })
    expect(() => renderDocument(tree)).toThrow("no portable renderer")
  })
})

describe("anchors select names inside an anchored source", () => {
  const files = {
    "source.md":
      "# Source (#source)\n\n## Outer (#outer)\n\n### Yes (#yes)\n\nYes.\n\n## No (#no)\n\nNo.\n",
    "page.md":
      "# Page (#page)\n\n```cudoc-embed\nsources: [source.md#outer]\nselect: { anchors: [yes, no] }\n```\n",
  }

  it("must each be inside the anchored section", () => {
    expect(() =>
      resolveEmbed(
        build(files),
        { sources: ["source.md#outer"], select: { anchors: ["yes", "no"] } },
        { documentId: "page" },
      ),
    ).toThrow("#no")
    expect(codes(files)).toEqual([["missing-embed-anchor", "error"]])
  })
})

describe("calloutElement's object form", () => {
  it("takes the props at the top level, as tabElements does", () => {
    const element = { name: "Notice", type: "kind", title: "heading" }
    expect(resolveCalloutElement(element)).toBe(element)
    expect(() =>
      resolveCalloutElement({
        name: "Notice",
        props: { type: "kind", title: "heading" },
      }),
    ).toThrow("{ name, type?, title? }")
  })
})

describe("the record preparation keeps of each block", () => {
  const fence = (body: string) => "```cudoc-embed\n" + body + "\n```\n"
  const found = (
    files: Record<string, string>,
    options: CheckOptions,
    setup: { private?: string[] } = {},
  ) =>
    checkReferences(build(files, setup), options).issues.map((issue) => [
      issue.documentId,
      issue.code,
      issue.severity,
      issue.reference,
    ])
  /** A host whose MDX takes an HTML comment, which the standalone compiler refuses. */
  const commentingHost = async (
    files: Record<string, string>,
    setup: { private?: string[] } = {},
  ) => {
    const { docs, outDir } = workspace(files)
    const library = await buildDocumentsAsync({
      sourceRoot: docs,
      outDir,
      host: "docusaurus",
      compilerId: "commenting-host",
      ...setup,
      compiler: async (source, { options }) =>
        compileDocument(source.replace(/<!--[\s\S]*?-->/g, ""), options),
    })
    return { library, docs, outDir }
  }
  const NESTED_SECRET = {
    "secret.mdx": "# Secret (#secret)\n\nSECRET_BODY\n",
    "open.mdx": "# Open (#open)\n\nOPEN_BODY\n",
    "mid.mdx":
      "# Mid (#mid)\n\n<!-- a note for authors -->\n\n" +
      fence("sources: [open.mdx]"),
    "page.mdx":
      "# Page (#page)\n\n" +
      fence(
        'sources: [mid.mdx]\nreplace:\n  - find: "open.mdx"\n    replace: "secret.mdx"',
      ),
  }
  const SECRET_POLICY: CheckOptions = {
    severity: { "private-embed-source": "error" },
    embedSources: [{ sources: ["secret.mdx"] }],
  }

  it("judges a nested source by what the host's own compiler took", async () => {
    const { library, docs, outDir } = await commentingHost(NESTED_SECRET, {
      private: ["secret.mdx"],
    })
    const prepared = await prepareEmbeds(library, outDir)
    const page = library.documents.find((doc) => doc.id === "page")!
    expect(
      renderDocument(
        expandPreparedEmbeds(structuredClone(page.tree), {
          outDir,
          documentId: "page",
          source: fs.readFileSync(path.join(docs, "page.mdx"), "utf8"),
        }),
      ),
    ).toContain("SECRET_BODY")
    expect(
      checkReferences(library, SECRET_POLICY, prepared).issues.map((issue) => [
        issue.documentId,
        issue.code,
        issue.severity,
        issue.reference,
        issue.message.includes("cannot be judged"),
      ]),
    ).toEqual([
      ["page", "private-embed-source", "error", "secret.mdx", false],
      ["page", "excluded-embed-source", "error", "secret.mdx", false],
    ])
  })

  it("refuses to pass a block it has no record of while a policy is set", async () => {
    const { library } = await commentingHost(NESTED_SECRET, {
      private: ["secret.mdx"],
    })
    const issues = checkReferences(library, SECRET_POLICY).issues
    expect(
      issues.map((issue) => [issue.documentId, issue.code, issue.reference]),
    ).toEqual([
      ["mid", "excluded-embed-source", "embed block 1"],
      ["mid", "private-embed-source", "embed block 1"],
      ["page", "excluded-embed-source", "embed block 1"],
      ["page", "private-embed-source", "embed block 1"],
    ])
    expect(issues[0]!.message).toContain(
      "cannot be judged against embedSources",
    )
    expect(issues[0]!.severity).toBe("error")
    // Without a policy there is nothing to refuse.
    expect(checkReferences(library).issues).toEqual([])
  })

  it("still judges what a block took before a source it cannot find", () => {
    const files = {
      "c.mdx": "# C (#c)\n\n<Chart />\n",
      "page.md": "# Page (#page)\n\n" + fence("sources: [c.mdx, gone.md]"),
    }
    expect(found(files, {})).toEqual([
      ["page", "missing-embed-source", "error", "gone.md"],
      ["page", "unportable-embed-component", "warning", "c.mdx"],
    ])
  })

  it("leaves a block the check already reports to that report", () => {
    const files = {
      "a.md": "# A (#a)\n\n" + fence("sources: [b.md]"),
      "b.md": "# B (#b)\n\n" + fence("sources: [a.md]"),
      "page.md": "# Page (#page)\n\n" + fence("sources: [gone.md]"),
    }
    const issues = found(files, {
      severity: { "private-embed-source": "error" },
      embedSources: [{ sources: ["x.md"] }],
    })
    expect(issues.map(([, code]) => code).sort()).toEqual([
      "cyclic-embed",
      "cyclic-embed",
      "missing-embed-source",
    ])
  })

  it("reads a stored library without embeds.json with the standalone compiler", async () => {
    const { outDir } = await commentingHost({
      "w.mdx": "# W (#w)\n\n## Live (#live)\n\n<Chart />\n",
      "page.mdx":
        "# Page (#page)\n\n" +
        fence(
          'sources: [w.mdx#live]\nreplace:\n  - find: "Live"\n    replace: "Now"',
        ),
    })
    expect(
      checkReferences(loadLibrary(outDir)).issues.map((issue) => [
        issue.documentId,
        issue.code,
        issue.reference,
      ]),
    ).toEqual([["page", "unportable-embed-component", "w.mdx#live"]])
  })

  it("refuses a preparation from another collection", async () => {
    const { library, outDir } = await commentingHost(NESTED_SECRET)
    const prepared = await prepareEmbeds(library, outDir)
    expect(() =>
      checkReferences(library, {}, { ...prepared, schemaVersion: 2 as never }),
    ).toThrow("stale prepared embeds")
    expect(() =>
      checkReferences(
        library,
        {},
        {
          ...prepared,
          sourceHashes: { ...prepared.sourceHashes, page: "changed" },
        },
      ),
    ).toThrow("stale prepared embeds")
  })

  it("reports a nested rule a replacement left with nothing to find", () => {
    const files = {
      "item.md": "# Item (#item)\n\nALPHA\n",
      "mid.md":
        "# Mid (#mid)\n\n" +
        fence(
          'sources: [item.md]\nreplace:\n  - find: "ALPHA"\n    replace: "BETA"',
        ),
      "page.md":
        "# Page (#page)\n\n" +
        fence(
          "sources: [mid.md]\nreplace:\n  - find: 'find: \"ALPHA\"'\n    replace: 'find: \"ABSENT\"'",
        ),
    }
    expect(
      renderDocument(resolveDocumentEmbeds(build(files), "page")),
    ).toContain("ALPHA")
    const result = checkReferences(build(files), {
      severity: { "unmatched-embed-replacement": "error" },
    }).issues
    expect(
      result.map((issue) => [
        issue.documentId,
        issue.code,
        issue.severity,
        issue.reference,
      ]),
    ).toEqual([["page", "unmatched-embed-replacement", "error", "ABSENT"]])
    expect(result[0]!.message).toContain("from item")
    // A nested rule as its document writes it is that document's to report.
    const broken = {
      ...files,
      "mid.md":
        "# Mid (#mid)\n\n" +
        fence(
          'sources: [item.md]\nreplace:\n  - find: "GONE"\n    replace: "BETA"',
        ),
      "page.md": "# Page (#page)\n\n" + fence("sources: [mid.md]"),
    }
    expect(found(broken, {})).toEqual([
      ["mid", "unmatched-embed-replacement", "warning", "GONE"],
    ])
  })

  it("reports a nested fence a replacement makes take two tabs", () => {
    const files = {
      "tabs.md": [
        "# Tabs (#tabs)",
        "",
        "> [!TAB] One",
        ">",
        "> ## First (#first)",
        ">",
        "> One body.",
        "",
        "> [!TAB] Two",
        ">",
        "> ## Second (#second)",
        ">",
        "> Two body.",
        "",
      ].join("\n"),
      "mid.md": "# Mid (#mid)\n\n" + fence("sources: [tabs.md#first]"),
      "page.md":
        "# Page (#page)\n\n" +
        fence(
          'sources: [mid.md]\nreplace:\n  - find: "[tabs.md#first]"\n    replace: "[tabs.md#first, tabs.md#second]"',
        ),
    }
    const html = renderDocument(resolveDocumentEmbeds(build(files), "page"))
    expect(html).toContain("One body.")
    expect(html).toContain("Two body.")
    expect(found(files, { embedTabs: "single" })).toEqual([
      ["page", "embed-crosses-tabs", "error", "tabs.md#first"],
    ])
    expect(found(files, {})).toEqual([])
  })

  it("checks the portability of what a nested embed copies, at its severity", () => {
    const files = {
      "a.md": "# A (#a)\n\nPlain.\n",
      "b.mdx": "# B (#b)\n\n<Chart />\n",
      "mid.md": "# Mid (#mid)\n\n" + fence("sources: [a.md]"),
      "page.md":
        "# Page (#page)\n\n" +
        fence(
          'sources: [mid.md]\nreplace:\n  - find: "a.md"\n    replace: "b.mdx"',
        ),
    }
    expect(() =>
      renderDocument(resolveDocumentEmbeds(build(files), "page")),
    ).toThrow("no portable renderer for Chart")
    expect(
      found(files, { severity: { "unportable-embed-component": "error" } }),
    ).toEqual([["page", "unportable-embed-component", "error", "b.mdx"]])
  })

  it("names the components a nested fence copies once per source", () => {
    const files = {
      "w.mdx":
        "# W (#w)\n\n## One (#one)\n\n<Chart />\n\n## Two (#two)\n\n<Badge />\n\n<Chart />\n",
      "mid.md":
        "# Mid (#mid)\n\n" + fence("sources: [w.mdx]\nselect: { depth: 2 }"),
      "page.md": "# Page (#page)\n\n" + fence("sources: [mid.md]"),
    }
    const issues = checkReferences(build(files), {
      embedComponents: [],
    }).issues.filter((issue) => issue.documentId === "page")
    expect(issues.map((issue) => [issue.code, issue.reference])).toEqual([
      ["unportable-embed-component", "w.mdx"],
      ["disallowed-embed-component", "w.mdx"],
    ])
    expect(issues[1]!.message).toContain("<Chart>, <Badge> out of w")
  })

  it("counts only the sections that remain after replacement", () => {
    const part =
      "# Part (#part)\n\n## Old (#old)\n\nONLY_BODY\n\n## Keep (#keep)\n\nKept.\n"
    const drop =
      'replace:\n  - find: "## Old (#old)\\n\\nONLY_BODY\\n"\n    replace: ""'
    const direct = {
      "part.md": part,
      "page.md":
        "# Page (#page)\n\n" +
        fence(`sources: [part.md]\n${drop}`) +
        "\n" +
        fence("sources: [part.md#old]"),
    }
    const html = renderDocument(resolveDocumentEmbeds(build(direct), "page"))
    expect(html.split("ONLY_BODY")).toHaveLength(2)
    expect(found(direct, {})).toEqual([])
    const nested = {
      "part.md": part,
      "mid.md": "# Mid (#mid)\n\n" + fence(`sources: [part.md]\n${drop}`),
      "page.md":
        "# Page (#page)\n\n" +
        fence("sources: [mid.md]") +
        "\n" +
        fence("sources: [part.md#old]"),
    }
    expect(found(nested, {})).toEqual([])
    // A section that stays is still counted.
    expect(
      found(
        {
          ...nested,
          "page.md":
            "# Page (#page)\n\n" +
            fence("sources: [mid.md]") +
            "\n" +
            fence("sources: [part.md#keep]"),
        },
        {},
      ),
    ).toEqual([["page", "duplicate-embed-section", "warning", "embed block 2"]])
  })

  it("records every block with collection and takes it over unchanged", async () => {
    const files = {
      "item.md": "# Item (#item)\n\nWords.\n",
      "page.md": "# Page (#page)\n\n" + fence("sources: [item.md]"),
    }
    const { docs, outDir } = workspace(files)
    const first = await collectDocuments({ sourceRoot: docs, outDir })
    const [key] = Object.keys(first.prepared.blocks)
    expect(first.prepared.schemaVersion).toBe(3)
    expect(first.prepared.provenance[key!]).toEqual({
      fences: [{ document: "page" }],
      takes: [
        {
          fence: 0,
          document: "item",
          render: "section",
          reference: "item.md",
          copy: {
            tab: null,
            tabs: false,
            components: [],
            sections: ["item", "item#item"],
          },
        },
      ],
    })
    const second = await collectDocuments(
      { sourceRoot: docs, outDir },
      { library: first.library, prepared: first.prepared },
    )
    expect(second.reusedBlocks).toBe(1)
    expect(second.prepared.provenance[key!]).toBe(
      first.prepared.provenance[key!],
    )
  })
})

describe("a component's own id", () => {
  const files = {
    "src.mdx":
      '# Src (#src)\n\n## Part (#part)\n\n<Panel id="demo" />\n\n<Button href="#demo">Go</Button>\n\n[Also](#demo)\n',
    "page.md":
      "# Page (#page)\n\n```cudoc-embed\nsources: [src.mdx#part]\n```\n",
  }

  it("is an anchor a link can land on", () => {
    expect(
      checkReferences(build(files), {
        ignore: ["unportable-embed-component"],
      }).issues,
    ).toEqual([])
  })

  it("keeps a fragment naming it inside the copy, where it stays as written", () => {
    const copy = walk(
      resolveEmbed(
        build(files),
        { sources: ["src.mdx#part"] },
        { documentId: "page" },
      ) as unknown as DocumentNode,
    )
    const value = (name: string, attribute: string) =>
      (
        copy.find((node) => node.name === name)!.attributes as {
          name: string
          value: unknown
        }[]
      ).find((entry) => entry.name === attribute)!.value
    expect(value("Panel", "id")).toBe("demo")
    expect(value("Button", "href")).toBe("#demo")
    expect(copy.find((node) => node.type === "link")!.url).toBe("#demo")
  })
})

describe("a line comment in an expression", () => {
  it("ends at every JavaScript line terminator", () => {
    for (const end of ["\n", "\r", "\r\n", " ", " "]) {
      expect(
        isCommentExpression({
          type: "mdxFlowExpression",
          value: `// line${end}42`,
        } as DocumentNode),
        JSON.stringify(end),
      ).toBe(false)
      expect(
        isCommentExpression({
          type: "mdxFlowExpression",
          value: `// line${end}// more`,
        } as DocumentNode),
      ).toBe(true)
    }
  })

  it("leaves the value after it to render", () => {
    for (const end of ["\r", " ", " "]) {
      const { tree } = compileDocument(`{// line${end}42\n}\n`, {
        format: "mdx",
      })
      expect(() => renderDocument(tree), JSON.stringify(end)).toThrow(
        "no portable renderer",
      )
    }
  })
})

describe("a component address that is only a query", () => {
  const source = (target: string) =>
    `# Src (#src)\n\n## Part (#part)\n\n<Link href="${target}">Open</Link>\n\n[Open](${target})\n`
  const files = {
    "sub/src.mdx": source("?tab=2"),
    "page.md":
      "# Page (#page)\n\n```cudoc-embed\nsources: [sub/src.mdx#part]\n```\n",
  }

  it("points at the source document in a copy, as the Markdown link does", () => {
    const copy = walk(
      resolveEmbed(
        build(files),
        { sources: ["sub/src.mdx#part"] },
        { documentId: "page" },
      ) as unknown as DocumentNode,
    )
    const link = copy.find((node) => node.type === "link")!
    const element = copy.find((node) => node.name === "Link")!
    const href = (element.attributes as { name: string; value: unknown }[])[0]!
    expect(link.url).toBe("/sub/src?tab=2")
    expect(href.value).toBe(link.url)
  })

  it("is checked as the Markdown link is", () => {
    expect(
      checkReferences(
        build({ ...files, "sub/src.mdx": source("?tab=2#gone") }),
        { ignore: ["unportable-embed-component"] },
      ).issues.map((issue) => [issue.documentId, issue.code, issue.reference]),
    ).toEqual([
      ["sub/src", "missing-anchor", "?tab=2#gone"],
      ["sub/src", "missing-anchor", "?tab=2#gone"],
    ])
  })
})

describe("a block's record against the check's own reading", () => {
  const fence = (body: string) => "```cudoc-embed\n" + body + "\n```\n"
  const found = (files: Record<string, string>, options: CheckOptions) =>
    checkReferences(build(files), options).issues.map((issue) => [
      issue.documentId,
      issue.code,
      issue.severity,
      issue.reference,
    ])

  it("judges a block preparation resolved by its record, not by tracing a cycle", async () => {
    // The host reads the replaced nested fence's `page.mdx` as `secret.mdx`,
    // which the check's own reading would follow back to the page.
    const files = {
      "secret.mdx": "# Secret (#secret)\n\nSECRET_BODY\n",
      "open.mdx": "# Open (#open)\n\nOPEN_BODY\n",
      "mid.mdx": "# Mid (#mid)\n\n" + fence("sources: [open.mdx]"),
      "page.mdx":
        "# Page (#page)\n\n" +
        fence(
          'sources: [mid.mdx]\nreplace:\n  - find: "open.mdx"\n    replace: "page.mdx"',
        ),
    }
    const { docs, outDir } = workspace(files)
    const library = await buildDocumentsAsync({
      sourceRoot: docs,
      outDir,
      host: "docusaurus",
      compilerId: "renaming-host",
      private: ["secret.mdx"],
      compiler: async (source, { options }) =>
        compileDocument(
          source.replace("sources: [page.mdx]", "sources: [secret.mdx]"),
          options,
        ),
    })
    const prepared = await prepareEmbeds(library, outDir)
    expect(
      checkReferences(
        library,
        {
          severity: { "private-embed-source": "error" },
          embedSources: [{ sources: ["secret.mdx"] }],
        },
        prepared,
      ).issues.map((issue) => [
        issue.documentId,
        issue.code,
        issue.reference,
        issue.message.includes("cannot be judged"),
      ]),
    ).toEqual([
      ["page", "private-embed-source", "secret.mdx", false],
      ["page", "excluded-embed-source", "secret.mdx", false],
    ])
  })

  describe("a component a nested copy brings", () => {
    const leaf = (imports: boolean) =>
      (imports ? 'import Chart from "./chart.jsx"\n\n' : "") +
      "# Leaf (#leaf)\n\n## Part (#part)\n\n<Chart />\n"
    const mid =
      'import Chart from "./chart.jsx"\n\n# Mid (#mid)\n\n' +
      fence("sources: [leaf.mdx#part]")
    const page = (imports: boolean) =>
      (imports ? 'import Chart from "./chart.jsx"\n\n' : "") +
      "# Page (#page)\n\n" +
      fence("sources: [mid.mdx]")

    it("is reported at the page's fence when only a document before it imports it", () => {
      for (const imported of [true, false]) {
        const issues = checkReferences(
          build({
            "leaf.mdx": leaf(imported),
            "mid.mdx": mid,
            "page.mdx": page(false),
          }),
        ).issues.filter((issue) => issue.code === "imported-embed-component")
        expect(
          issues.map((issue) => [
            issue.documentId,
            issue.reference,
            issue.position?.start.line,
          ]),
        ).toEqual([["page", "leaf.mdx#part", 3]])
        expect(issues[0]!.message).toContain("page has no such import")
        expect(issues[0]!.message).toContain("nested in what embed block 1")
      }
    })

    it("is quiet when the page imports it too", () => {
      expect(
        checkReferences(
          build({
            "leaf.mdx": leaf(true),
            "mid.mdx": mid,
            "page.mdx": page(true),
          }),
        ).issues.filter((issue) => issue.code === "imported-embed-component"),
      ).toEqual([])
    })
  })

  it("matches a rewritten nested fence's rules per source entry", () => {
    const files = {
      "leaf.md":
        "# Leaf (#leaf)\n\n## A (#a)\n\nfoo here.\n\n## B (#b)\n\nNothing.\n",
      "mid.md":
        "# Mid (#mid)\n\n" +
        fence(
          'sources: [leaf.md#a]\nreplace:\n  - find: "foo"\n    replace: "bar"',
        ),
      "page.md":
        "# Page (#page)\n\n" +
        fence(
          'sources: [mid.md]\nreplace:\n  - find: "[leaf.md#a]"\n    replace: "[leaf.md#a, leaf.md#b]"',
        ),
    }
    expect(found(files, {})).toEqual([
      ["page", "unmatched-embed-replacement", "warning", "foo"],
    ])
    // One entry's sections are matched together, as on the page's own fence.
    expect(
      found(
        {
          ...files,
          "page.md":
            "# Page (#page)\n\n" +
            fence(
              'sources: [mid.md]\nreplace:\n  - find: "sources: [leaf.md#a]"\n    replace: "sources: [leaf.md]\\nselect: { depth: 2 }"',
            ),
        },
        {},
      ),
    ).toEqual([])
  })

  it("does not let an error lowered to a warning pass a policy it left unjudged", () => {
    const files = {
      "widget.mdx": "# W (#w)\n\n<Chart />\n",
      "page.md":
        "# Page (#page)\n\n" + fence("sources: [absent.mdx, widget.mdx]"),
    }
    const issues = checkReferences(build(files), {
      embedComponents: [],
      severity: { "missing-embed-source": "warning" },
    }).issues
    expect(
      issues.map((issue) => [
        issue.code,
        issue.severity,
        issue.message.includes("cannot be judged"),
      ]),
    ).toEqual([
      ["missing-embed-source", "warning", false],
      ["disallowed-embed-component", "error", true],
    ])
  })

  describe("a nested fence a replacement breaks", () => {
    const files = {
      "ok.md": "# Ok (#ok)\n\nOK_BODY\n",
      "mid.md": "# Mid (#mid)\n\n" + fence("sources: [ok.md]"),
      "page.md":
        "# Page (#page)\n\n" +
        fence(
          'sources: [mid.md]\nreplace:\n  - find: "ok.md"\n    replace: "gone.md"',
        ),
    }
    const shown = (issues: { documentId: string; code: string }[]) =>
      issues.map((issue) => [
        issue.documentId,
        issue.code,
        (issue as { reference?: string }).reference,
        (issue as { severity?: string }).severity,
      ])

    it("is reported at the fence whose rules broke it, with no options", () => {
      const issues = checkReferences(build(files)).issues
      expect(shown(issues)).toEqual([
        ["page", "missing-embed-source", "embed block 1", "error"],
      ])
      expect(issues[0]!.message).toContain("gone.md")
      expect(issues[0]!.position?.start.line).toBe(3)
    })

    it("is reported once, in place of an unjudged policy, with options", () => {
      expect(
        shown(
          checkReferences(build(files), {
            embedComponents: [],
          }).issues,
        ),
      ).toEqual([["page", "missing-embed-source", "embed block 1", "error"]])
    })

    it("is reported when the preparation passed has no record of it", () => {
      const library = build(files)
      // What preparation would hold if it went on past the block it could
      // not resolve: everything but that block's record.
      const prepared = {
        schemaVersion: PREPARED_EMBEDS_SCHEMA_VERSION,
        configuration: library.configuration,
        sourceHashes: Object.fromEntries(
          library.documents.map((doc) => [doc.id, doc.source.hash]),
        ),
        blocks: {},
        dependencies: {},
        provenance: {},
      }
      const issues = checkReferences(
        library,
        {},
        prepared as unknown as Parameters<typeof checkReferences>[2],
      ).issues
      expect(shown(issues)).toEqual([
        ["page", "missing-embed-source", "embed block 1", "error"],
      ])
    })

    it("names a missing section after a rewritten anchor", () => {
      expect(
        shown(
          checkReferences(
            build({
              ...files,
              "page.md":
                "# Page (#page)\n\n" +
                fence(
                  'sources: [mid.md]\nreplace:\n  - find: "ok.md"\n    replace: "ok.md#absent"',
                ),
            }),
          ).issues,
        ),
      ).toEqual([["page", "missing-embed-anchor", "embed block 1", "error"]])
    })
  })

  it("leaves a policy unjudged by an error that does not say why resolution stopped", () => {
    const files = {
      "x.md": "# X (#x)\n\nWords.\n",
      "mid.md": "# Mid (#mid)\n\n" + fence("sources: [gone.md]"),
      "page.md": "# Page (#page)\n\n" + fence("sources: [x.md, mid.md]"),
    }
    const issues = checkReferences(build(files), {
      embedSources: [{ sources: ["x.md"] }],
    }).issues
    expect(
      issues.map((issue) => [
        issue.documentId,
        issue.code,
        issue.reference,
        issue.message.includes("cannot be judged"),
      ]),
    ).toEqual([
      ["mid", "missing-embed-source", "gone.md", false],
      ["page", "excluded-embed-source", "x.md", false],
      ["page", "excluded-embed-source", "embed block 1", true],
    ])
  })
})

describe("a copy's heading ids", () => {
  const fence = (body: string) => "```cudoc-embed\n" + body + "\n```\n"
  const ids = (library: Library) =>
    walk(
      resolveEmbed(
        library,
        { sources: ["leaf.mdx"] },
        { documentId: "page", prefix: "embed-1" },
      ) as unknown as DocumentNode,
    ).flatMap((node) => {
      const id =
        node.type === "heading"
          ? node.data?.hProperties?.id
          : (
              node.attributes as { name: string; value: unknown }[] | undefined
            )?.find((entry) => entry.name === "id")?.value
      return typeof id === "string" ? [id] : []
    })

  it("never take an id a component on the page carries", () => {
    const library = build({
      "leaf.mdx": "# Leaf (#leaf)\n\nWords.\n",
      "page.mdx":
        '# Page (#page)\n\n<Panel id="embed-1-1-leaf" />\n\n' +
        fence("sources: [leaf.mdx]"),
    })
    expect(ids(library)).toEqual(["embed-1-2-leaf"])
  })

  it("never take an id a component in the copy keeps", () => {
    const library = build({
      "leaf.mdx": '# Leaf (#leaf)\n\n<Panel id="embed-1-1-leaf" />\n',
      "page.mdx": "# Page (#page)\n\n" + fence("sources: [leaf.mdx]"),
    })
    expect(ids(library)).toEqual(["embed-1-2-leaf", "embed-1-1-leaf"])
  })

  describe("never take an id a later copy's component keeps", () => {
    const sources = {
      "first.mdx": "# Usage (#usage)\n\nWords.\n",
      "second.mdx": '# Second (#second)\n\n<Panel id="embed-1-1-usage" />\n',
    }
    /** Every id on the page once each fence is spliced in, in order. */
    const pageIds = (library: Library) =>
      walk(
        resolveDocumentEmbeds(library, "page") as unknown as DocumentNode,
      ).flatMap((node) => {
        const id =
          node.type === "heading"
            ? node.data?.hProperties?.id
            : (
                node.attributes as
                  { name: string; value: unknown }[] | undefined
              )?.find((entry) => entry.name === "id")?.value
        return typeof id === "string" ? [id] : []
      })
    const repeated = (ids: string[]) =>
      ids.filter((id, index) => ids.indexOf(id) !== index)

    it("in the same fence", () => {
      const ids = pageIds(
        build({
          ...sources,
          "page.mdx": "# Page (#page)\n\n" + fence("sources: [first, second]"),
        }),
      )
      expect(ids).toContain("embed-1-1-usage")
      expect(repeated(ids)).toEqual([])
    })

    it("in a separate fence after it", () => {
      const ids = pageIds(
        build({
          ...sources,
          "page.mdx":
            "# Page (#page)\n\n" +
            fence("sources: [first]") +
            "\n" +
            fence("sources: [second]"),
        }),
      )
      expect(ids).toContain("embed-1-1-usage")
      expect(repeated(ids)).toEqual([])
    })

    it("through a fence nested in a later copy", () => {
      const ids = pageIds(
        build({
          ...sources,
          "mid.mdx": "# Mid (#mid)\n\n" + fence("sources: [second]"),
          "page.mdx":
            "# Page (#page)\n\n" +
            fence("sources: [first]") +
            "\n" +
            fence("sources: [mid]"),
        }),
      )
      expect(repeated(ids)).toEqual([])
    })
  })
})
