/**
 * Tables an embed derives from sections: which columns exist, where a cell's
 * text comes from, what a function extractor is handed, and what the checker
 * says when a column finds nothing.
 */

import { describe, it, expect, afterEach } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { DocumentNode } from "../src/document.js"
import { nodeText } from "../src/document.js"
import {
  buildDocuments,
  loadLibrary,
  type Library,
} from "../src/node/library.js"
import {
  parseEmbedSpec,
  resolveEmbed,
  type TableExtractor,
} from "../src/node/resolve-embed.js"
import { checkReferences } from "../src/node/check.js"
import { renderDocument } from "../src/render.js"

const temporary: string[] = []
afterEach(() => {
  for (const dir of temporary.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

const API = [
  "# Payments API (#payments)",
  "",
  "## Charge (#charge)",
  "",
  "Creates a charge.",
  "",
  "| Requirements | Note |",
  "| --- | --- |",
  "| Account | Verified |",
  "",
  "| Method | URL |",
  "| --- | --- |",
  "| POST | /v1/charges |",
  "",
  "## Refund (#refund)",
  "",
  "| Method | URL |",
  "| --- | --- |",
  "| POST | /v1/refunds |",
  "",
  "## Status (#status)",
  "",
  "No table and no paragraph before it ends.",
  "",
].join("\n")

const walk = (node: DocumentNode): DocumentNode[] => [
  node,
  ...(node.children ?? []).flatMap(walk),
]
const rowsOf = (tree: unknown) =>
  walk(tree as DocumentNode)
    .filter((n) => n.type === "tableRow")
    .map((row) =>
      (row.children ?? []).map((cell) => ({
        text: nodeText(cell).trim(),
        url: walk(cell).find((n) => n.type === "link")?.url as
          string | undefined,
        style: cell.data?.hProperties?.style as string | undefined,
      })),
    )

const build = (
  extractors?: Record<string, TableExtractor>,
  files: Record<string, string> = { "api.md": API, "index.md": "# Index\n" },
  routes?: Record<string, string>,
): Library => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-table-"))
  temporary.push(root)
  const docs = path.join(root, "docs")
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(docs, name)), { recursive: true })
    fs.writeFileSync(path.join(docs, name), content)
  }
  return buildDocuments({
    sourceRoot: docs,
    outDir: path.join(root, "library"),
    ...(extractors ? { extractors } : {}),
    ...(routes ? { routes } : {}),
  })
}

describe("cells copied from a source table", () => {
  const FORMATTED = [
    "# Guide",
    "",
    "## Charge (#charge)",
    "",
    "| Method | URL | Limit | Widget |",
    "| --- | --- | --- | --- |",
    "| `POST` | **[/v1/charges](../limits.md#charge)** | 10 | <b>x</b> |",
    "",
  ].join("\n")
  const spec = (link = "") =>
    parseEmbedSpec(
      [
        "sources: [../api/guide.md]",
        "select:",
        "  depth: 2",
        "render:",
        "  type: table",
        "  columns:",
        `    - { header: Method, value: { row: 1, column: 0 }${link} }`,
        "    - { header: URL, value: { row: 1, column: 1 } }",
        "    - { header: Limit, value: { row: 1, column: 2 } }",
        "    - { header: Widget, value: { row: 1, column: 3 } }",
        "",
      ].join("\n"),
    )
  const files = {
    "api/guide.md": FORMATTED,
    "limits.md": "# Limits\n\n## Charge (#charge)\n",
    "pages/index.md": "# Index\n",
  }

  it("keeps the cell's code, emphasis and links, with links read from the source document", () => {
    const resolved = resolveEmbed(build(undefined, files), spec(), {
      documentId: "pages/index",
    })
    const cells = walk(resolved as unknown as DocumentNode).filter(
      (n) => n.type === "tableCell",
    )
    const row = cells.slice(4)
    expect(row[0]!.children!.map((n) => n.type)).toEqual(["inlineCode"])
    expect(row[0]!.children![0]!.value).toBe("POST")
    expect(row[1]!.children!.map((n) => n.type)).toEqual(["strong"])
    // `../limits.md` from `api/guide` is the document `limits`, whatever
    // directory the page holding the table sits in.
    expect(walk(row[1]!).find((n) => n.type === "link")?.url).toBe(
      "/limits#charge",
    )
    // Plain text stays one text node, and a cell holding anything but
    // formatting, here raw HTML, stays its text as before: a table copies no
    // markup.
    expect(row[2]!.children).toEqual([{ type: "text", value: "10" }])
    expect(row[3]!.children).toEqual([{ type: "text", value: "<b>x</b>" }])
  })

  it("stays text when the column links the cell itself", () => {
    const resolved = resolveEmbed(
      build(undefined, files),
      spec(", link: section"),
      { documentId: "pages/index" },
    )
    const cells = walk(resolved as unknown as DocumentNode).filter(
      (n) => n.type === "tableCell",
    )
    expect(cells[4]!.children).toEqual([
      {
        type: "link",
        url: "/api/guide#charge",
        children: [{ type: "text", value: "POST" }],
      },
    ])
  })

  it("stays text when the column links to a parent the row does not have", () => {
    const top = [
      "## Charge (#charge)",
      "",
      "| Method |",
      "| --- |",
      "| [`POST`](#old) |",
      "",
    ].join("\n")
    const resolved = resolveEmbed(
      build(undefined, { ...files, "api/top.md": top }),
      parseEmbedSpec(
        "sources: [../api/top.md]\nselect:\n  depth: 2\nrender:\n  type: table\n  columns:\n    - { header: Method, value: { row: 1, column: 0 }, link: parent }\n",
      ),
      { documentId: "pages/index" },
    )
    const cells = walk(resolved as unknown as DocumentNode).filter(
      (n) => n.type === "tableCell",
    )
    expect(cells[1]!.children).toEqual([{ type: "text", value: "POST" }])
  })
})

describe("column definitions", () => {
  it("keeps the shorthand columns and their headers", () => {
    const library = build()
    const rows = rowsOf(
      resolveEmbed(
        library,
        parseEmbedSpec(
          "sources: [api.md]\nselect:\n  depth: 2\nrender:\n  type: table\n",
        ),
        { documentId: "index" },
      ),
    )
    expect(rows[0]!.map((c) => c.text)).toEqual(["title", "link", "summary"])
    expect(rows[1]!.map((c) => c.text)).toEqual([
      "Charge",
      "Charge",
      "Creates a charge.",
    ])
    expect(rows[1]![1]!.url).toBe("/api#charge")
    expect(rows[1]![0]!.url).toBe(undefined)
  })

  it("extracts titles, parents, first paragraphs and table cells, linking where asked", () => {
    const library = build()
    const spec = parseEmbedSpec(
      [
        "sources: [api.md]",
        "select:",
        "  depth: 2",
        "render:",
        "  type: table",
        "  columns:",
        "    - { header: API, value: parent, link: parent, minWidth: 8rem }",
        "    - { header: Operation, value: title, link: section }",
        "    - header: Method",
        "      value: { row: 1, column: 0, skipTablesWithHeaders: [Requirements] }",
        "    - header: URL",
        "      value: { row: 1, column: 1, skipTablesWithHeaders: [Requirements] }",
        "      minWidth: 120px",
        "    - { header: Description, value: summary }",
        "    - { header: Requirement, value: { table: 0, row: 1, column: 0 } }",
        "",
      ].join("\n"),
    )
    const resolved = resolveEmbed(library, spec, { documentId: "index" })
    const rows = rowsOf(resolved)
    expect(rows[0]!.map((c) => c.text)).toEqual([
      "API",
      "Operation",
      "Method",
      "URL",
      "Description",
      "Requirement",
    ])
    expect(rows[0]![0]!.style).toBe("min-width: 8rem")
    expect(rows[0]![3]!.style).toBe("min-width: 120px")
    expect(rows[0]![1]!.style).toBe(undefined)
    expect(rows[1]!.map((c) => c.text)).toEqual([
      "Payments API",
      "Charge",
      "POST",
      "/v1/charges",
      "Creates a charge.",
      "Account",
    ])
    expect(rows[1]![0]!.url).toBe("/api#payments")
    expect(rows[1]![1]!.url).toBe("/api#charge")
    // The requirements table is skipped, so the first counted table is the
    // method table; without the skip it is the requirements table.
    expect(rows[2]!.map((c) => c.text)).toEqual([
      "Payments API",
      "Refund",
      "POST",
      "/v1/refunds",
      "",
      "POST",
    ])
    // A row with nothing to extract renders empty cells rather than failing.
    expect(rows[3]!.map((c) => c.text)).toEqual([
      "Payments API",
      "Status",
      "",
      "",
      "No table and no paragraph before it ends.",
      "",
    ])
    expect(renderDocument(resolved)).toContain('style="min-width: 8rem"')
  })

  it("hands a registered extractor the row and takes its text or link", () => {
    const seen: string[] = []
    const library = build({
      reference: {
        version: "ref-v1",
        extract(row, context) {
          seen.push(
            `${row.document.id}#${row.section.anchorId} <- ${context.documentId} above ${row.parent?.title}`,
          )
          if (row.section.anchorId === "status") return undefined
          return {
            text: `${row.section.title} reference`,
            url: `/sdk/${row.section.anchorId}`,
          }
        },
      },
    })
    const rows = rowsOf(
      resolveEmbed(
        library,
        parseEmbedSpec(
          "sources: [api.md]\nselect:\n  depth: 2\nrender:\n  type: table\n  columns:\n    - { header: Reference, value: { extractor: reference } }\n",
        ),
        { documentId: "index" },
      ),
    )
    expect(rows.slice(1).map((r) => [r[0]!.text, r[0]!.url])).toEqual([
      ["Charge reference", "/sdk/charge"],
      ["Refund reference", "/sdk/refund"],
      ["", undefined],
    ])
    expect(seen[0]).toBe("api#charge <- index above Payments API")
    // The version is part of the configuration, so a changed extractor means
    // a changed library.
    const other = build({
      reference: { version: "ref-v2", extract: () => "x" },
    })
    expect(other.configuration).not.toBe(library.configuration)
    expect(() =>
      build({ reference: { version: "", extract: () => "x" } }),
    ).toThrow(/needs version, when given, to be a non-empty string/)
  })

  it("reads a cell an inner embed copied in once, as read from its own source", () => {
    // The outer section holds the inner one through an embed, whose link
    // already points from the page; reading the row must not move it again.
    const library = build(undefined, {
      "index.md": "# Index\n",
      "nested/deeper/inner.md":
        "# Inner\n\n## Track (#track)\n\n| Asset |\n| --- |\n| [Track](../../../assets/logo.png) |\n",
      "mid/outer.md":
        "# Outer\n\n## Track (#track)\n\n```cudoc-embed\nsources: [../nested/deeper/inner.md#track]\n```\n",
    })
    const cell = (source: string) =>
      rowsOf(
        resolveEmbed(
          library,
          parseEmbedSpec(
            `sources: [${source}]\nrender:\n  type: table\n  columns:\n    - { header: Asset, value: { row: 1, column: 0 } }\n`,
          ),
          { documentId: "index" },
        ),
      )[1]![0]!.url
    expect(cell("nested/deeper/inner.md#track")).toBe("../assets/logo.png")
    expect(cell("mid/outer.md#track")).toBe("../assets/logo.png")
  })

  it("points a cell's link to its own section at the source, however the cell was reached", () => {
    // An inner copy renames `#track` to its own id, which a table does not
    // hold; the link goes to the source section either way.
    const library = build(undefined, {
      "index.md": "# Index\n",
      "inner.md":
        "# Inner\n\n## Track (#track)\n\n| Link |\n| --- |\n| [Track](#track) |\n",
      "outer.md":
        "# Outer\n\n## Track (#track)\n\n```cudoc-embed\nsources: [inner.md#track]\n```\n",
      "far.md":
        "# Far\n\n## Track (#track)\n\n```cudoc-embed\nsources: [outer.md#track]\n```\n",
    })
    const cell = (source: string) =>
      rowsOf(
        resolveEmbed(
          library,
          parseEmbedSpec(
            `sources: [${source}]\nrender:\n  type: table\n  columns:\n    - { header: Link, value: { row: 1, column: 0 } }\n`,
          ),
          { documentId: "index" },
        ),
      )[1]![0]!.url
    expect(cell("inner.md#track")).toBe("/inner#track")
    expect(cell("outer.md#track")).toBe("/inner#track")
    expect(cell("far.md#track")).toBe("/inner#track")
  })

  it("points a cell's link to a component the source keeps, however the cell was reached", () => {
    // A copy keeps a component's own id, so the fragment stays as written;
    // a table that takes the cell without the component still needs the
    // source document's address.
    const library = build(undefined, {
      "index.mdx": "# Index\n",
      "inner.mdx":
        '# Inner\n\n## Panel (#panel)\n\n<Panel id="demo" />\n\n| Link |\n| --- |\n| [Open](#demo) |\n',
      "outer.mdx":
        "# Outer\n\n## Panel (#panel)\n\n```cudoc-embed\nsources: [inner.mdx#panel]\n```\n",
    })
    const cell = (source: string) =>
      rowsOf(
        resolveEmbed(
          library,
          parseEmbedSpec(
            `sources: [${source}]\nrender:\n  type: table\n  columns:\n    - { header: Link, value: { row: 1, column: 0 } }\n`,
          ),
          { documentId: "index" },
        ),
      )[1]![0]!.url
    expect(cell("inner.mdx#panel")).toBe("/inner#demo")
    expect(cell("outer.mdx#panel")).toBe("/inner#demo")
  })

  it("keeps a cell's link to an id in the same cell, however the cell was reached", () => {
    const library = build(undefined, {
      "index.mdx": "# Index\n",
      "inner.mdx":
        '# Inner\n\n## Table (#table)\n\n| Cell |\n| --- |\n| <span id="target">x</span> [jump](#target) |\n',
      "outer.mdx":
        "# Outer\n\n## Table (#table)\n\n```cudoc-embed\nsources: [inner.mdx#table]\n```\n",
    })
    for (const source of ["inner.mdx#table", "outer.mdx#table"]) {
      const table = resolveEmbed(
        library,
        parseEmbedSpec(
          `sources: [${source}]\nrender:\n  type: table\n  columns:\n    - { header: Cell, value: { row: 1, column: 0 } }\n`,
        ),
        { documentId: "index" },
      )
      const text = JSON.stringify(table)
      const id = /"id":"([^"]*)"/.exec(text)?.[1]
      const url = /"url":"([^"]*)"/.exec(text)?.[1]
      expect(id, source).toBeTruthy()
      expect(url, source).toBe(`#${id}`)
    }
  })

  it("gives a copied cell's ids a prefix no id on the page has", () => {
    // Every other prefix is taken on the page: the section the rows are read
    // from takes a free one, and the next, which the cell would take, is not.
    const pageIds = Array.from(
      { length: 15 },
      (_, n) => `embed-${2 * n + 2}-target`,
    )
    const library = build(undefined, {
      "index.mdx": `# Index\n\n${pageIds.map((id, n) => `## Heading ${n} (#${id})\n`).join("\n")}`,
      "inner.mdx":
        '# Inner\n\n## Table (#table)\n\n| Cell |\n| --- |\n| <span id="target">x</span> |\n',
    })
    const table = resolveEmbed(
      library,
      parseEmbedSpec(
        "sources: [inner.mdx#table]\nrender:\n  type: table\n  columns:\n    - { header: Cell, value: { row: 1, column: 0 } }\n",
      ),
      { documentId: "index" },
    )
    const ids = [...JSON.stringify(table).matchAll(/"id":"([^"]*)"/g)].map(
      (match) => match[1],
    )
    expect(ids).toHaveLength(1)
    expect(pageIds).not.toContain(ids[0])
  })

  it("moves a cell link's href with its url, as a markdown-it host renders the href", () => {
    const library = build(undefined, {
      "index.md": "# Index\n",
      "inner.md":
        "# Inner\n\n## Track (#track)\n\n| Link |\n| --- |\n| [Track](#track) |\n",
      "outer.md":
        "# Outer\n\n## Track (#track)\n\n```cudoc-embed\nsources: [inner.md#track]\n```\n",
    })
    // What a markdown-it host stores: the address in `href` as well.
    for (const document of library.documents)
      for (const node of walk(document.tree as unknown as DocumentNode))
        if (node.type === "link" && typeof node.url === "string")
          node.data = { ...node.data, hProperties: { href: node.url } }
    const link = walk(
      resolveEmbed(
        library,
        parseEmbedSpec(
          "sources: [outer.md#track]\nrender:\n  type: table\n  columns:\n    - { header: Link, value: { row: 1, column: 0 } }\n",
        ),
        { documentId: "index" },
      ) as unknown as DocumentNode,
    ).find((n) => n.type === "link")!
    expect(link.url).toBe("/inner#track")
    expect(link.data?.hProperties?.href).toBe("/inner#track")
  })

  it("keeps a table's links through a copy, whatever the routes", () => {
    // A's route is B's path, so a link read again as a source path would
    // name B and turn into B's route. An extractor writes its address for
    // the page the table lands on, so the copy keeps that too.
    const library = build(
      {
        to: {
          version: "1",
          extract: () => ({ text: "elsewhere", url: "/b" }),
        },
      },
      {
        "index.md": "# Index\n",
        "a.md": "# A\n\nA summary.\n",
        "b.md": "# B\n\nB summary.\n",
        "list.md":
          "# List\n\n```cudoc-embed\nsources: [a.md]\nrender:\n  type: table\n  columns: [link, { value: { extractor: to } }]\n```\n",
      },
      { a: "/b", b: "/c" },
    )
    const links = (source: string) =>
      rowsOf(
        resolveEmbed(library, parseEmbedSpec(`sources: [${source}]\n`), {
          documentId: "index",
        }),
      )
        .slice(1)
        .map((row) => row.map((cell) => cell.url))
    expect(links("list.md")).toEqual([["/b", "/b"]])
  })

  it("writes a summary as plain text, without the paragraph's raw HTML", () => {
    const library = build(undefined, {
      "api.md":
        "# A\n\n## One\n\nA <b>bold **claim**</b><br>and `<i>`\\\nmore.<!-- note -->\n",
      "index.md": "# Index\n",
    })
    const [, row] = rowsOf(
      resolveEmbed(
        library,
        parseEmbedSpec(
          "sources: [api.md]\nselect: { depth: 2 }\nrender:\n  type: table\n  columns: [summary]\n",
        ),
        { documentId: "index" },
      ),
    )
    expect(row!.map((cell) => cell.text)).toEqual([
      "A bold claim and <i> more.",
    ])
  })

  it("keeps a brace a summary holds as its reference", () => {
    const library = build(undefined, {
      "api.md": "# A\n\n## One\n\nUse it here.\n",
      "index.md": "# Index\n",
    })
    const paragraph = walk(
      library.documents.find((doc) => doc.id === "api")!
        .tree as unknown as DocumentNode,
    ).find((n) => n.type === "paragraph")!
    // As a VitePress library stores it, so that Vue does not read the brace.
    paragraph.children = [
      { type: "text", value: "Use " },
      { type: "html", value: "&#123;" },
      { type: "text", value: "id" },
      { type: "html", value: "&#125;" },
    ]
    const [, row] = rowsOf(
      resolveEmbed(
        library,
        parseEmbedSpec(
          "sources: [api.md]\nselect: { depth: 2 }\nrender:\n  type: table\n  columns: [summary]\n",
        ),
        { documentId: "index" },
      ),
    )
    expect(row!.map((cell) => cell.text)).toEqual(["Use &#123;id&#125;"])
  })

  it("refuses an extractor the collection did not register", () => {
    const library = build()
    expect(() =>
      resolveEmbed(
        library,
        parseEmbedSpec(
          "sources: [api.md#charge]\nrender:\n  type: table\n  columns:\n    - { value: { extractor: ghost } }\n",
        ),
        { documentId: "index" },
      ),
    ).toThrow(/extractor "ghost" is not registered/)
  })

  it.each([
    [
      "render:\n  type: table\n  columns: [titles]\n",
      /unknown column "titles"/,
    ],
    ["render:\n  type: table\n  columns: []\n", /non-empty/],
    [
      "render:\n  type: table\n  columns:\n    - { value: title, width: 1px }\n",
      /unknown key "width"/,
    ],
    [
      "render:\n  type: table\n  columns:\n    - { value: title, minWidth: wide }\n",
      /CSS length/,
    ],
    [
      "render:\n  type: table\n  columns:\n    - { value: title, link: page }\n",
      /link must be one of/,
    ],
    [
      "render:\n  type: table\n  columns:\n    - { value: { row: -1, column: 0 } }\n",
      /row must be a non-negative integer/,
    ],
    [
      "render:\n  type: table\n  columns:\n    - { value: { row: 1 } }\n",
      /column must be a non-negative integer/,
    ],
    [
      "render:\n  type: table\n  columns:\n    - { value: { extractor: a, row: 1 } }\n",
      /extractor must be a name and nothing else/,
    ],
    [
      "render:\n  type: table\n  columns:\n    - { header: X }\n",
      /value is required/,
    ],
    ["render:\n  type: table\n  rows: 3\n", /unknown key "rows"/],
    ["render: list\n", /"section" or a mapping/],
  ])("rejects %s", (render, message) => {
    expect(() => parseEmbedSpec(`sources: [api.md]\n${render}`)).toThrow(
      message,
    )
  })
})

describe("empty cells in the checker", () => {
  it("names the column, the row and what was expected", () => {
    const library = build(
      { reference: { version: "v1", extract: () => undefined } },
      {
        "api.md": API,
        "index.md":
          "# Index (#index)\n\n```cudoc-embed\nsources: [api.md]\nselect:\n  depth: 2\nrender:\n  type: table\n  columns:\n    - { header: Method, value: { row: 1, column: 0, skipTablesWithHeaders: [Requirements] } }\n    - { header: Note, value: { table: 0, row: 1, column: 5 } }\n    - { value: summary }\n    - { header: Ref, value: { extractor: reference } }\n    - { header: Ghost, value: { extractor: ghost } }\n```\n",
      },
    )
    const result = checkReferences(library)
    const empty = result.issues.filter((i) => i.code === "empty-embed-cell")
    expect(empty.every((i) => i.severity === "warning")).toBe(true)
    expect(empty.map((i) => i.message)).toEqual([
      'column 2 "Note" is empty for the row from api#charge: expected column 5 of row 1 in table 0 of api#charge, found 2 cells',
      'column 4 "Ref" is empty for the row from api#charge: extractor "reference" returned nothing for api#charge',
      'column 2 "Note" is empty for the row from api#refund: expected column 5 of row 1 in table 0 of api#refund, found 2 cells',
      'column 3 "summary" is empty for the row from api#refund: expected a paragraph in api#refund, found none',
      'column 4 "Ref" is empty for the row from api#refund: extractor "reference" returned nothing for api#refund',
      'column 1 "Method" is empty for the row from api#status: expected table 0 in api#status, found 0 tables after skipping those headed "Requirements"',
      'column 2 "Note" is empty for the row from api#status: expected table 0 in api#status, found 0 tables',
      'column 4 "Ref" is empty for the row from api#status: extractor "reference" returned nothing for api#status',
    ])
    // The unregistered extractor is a configuration error, once per row.
    const invalid = result.issues.filter((i) => i.code === "invalid-embed-spec")
    expect(invalid).toHaveLength(3)
    expect(invalid[0]!.message).toMatch(/extractor "ghost" is not registered/)
    expect(empty[0]!.position?.start.line).toBe(4)
  })
})

describe("relative embed links", () => {
  it("keeps a Markdown route when a relative filename would name a different source", () => {
    const library = build(
      undefined,
      {
        "page.md": "# Page",
        "reference.md": "# Reference\n\n## Charge (#charge)",
        "api.md": "# Other",
      },
      { page: "/docs/page", reference: "/docs/api.md", api: "/docs/other" },
    )
    const tree = resolveEmbed(
      { ...library, embedLinks: "relative" },
      parseEmbedSpec(
        "sources: [reference.md#charge]\nrender: {type: table, columns: [link]}",
      ),
      { documentId: "page" },
    )
    expect(rowsOf(tree)[1]![0]!.url).toBe("/docs/api.md#charge")
  })

  it.each([
    ["/docs//page", "/docs/api/item"],
    ["/docs/page", "/docs//api/item"],
  ])("keeps empty URL segments from %s to %s", (page, api) => {
    const library = build(undefined, undefined, { index: page, api })
    const tree = resolveEmbed(
      { ...library, embedLinks: "relative" },
      parseEmbedSpec(
        "sources: [api.md#charge]\nrender: {type: table, columns: [link]}",
      ),
      { documentId: "index" },
    )
    const url = rowsOf(tree)[1]![0]!.url!
    expect(url).not.toMatch(/^\//)
    expect(new URL(url, "https://example.org" + page).pathname).toBe(api)
  })

  it("persists the link mode and invalidates a previous collection", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-links-"))
    temporary.push(root)
    const sourceRoot = path.join(root, "docs")
    fs.mkdirSync(sourceRoot)
    fs.writeFileSync(path.join(sourceRoot, "page.md"), "# Page")
    const options = { sourceRoot, outDir: path.join(root, "library") }
    const previous = buildDocuments(options)
    const library = buildDocuments({
      ...options,
      previous,
      embedLinks: "relative",
    })
    expect(library.configuration).not.toBe(previous.configuration)
    expect(loadLibrary(options.outDir).embedLinks).toBe("relative")
    expect(() =>
      buildDocuments({ ...options, embedLinks: "bad" as "relative" }),
    ).toThrow(/embedLinks/)
  })

  it("resolves nested links from the final route, preserving absolute links and assets", () => {
    const library = build(
      undefined,
      {
        "page.md": "# Page",
        "nested.md":
          "# Nested\n\n~~~cudoc-embed\nsources: [src/api.md#charge]\n~~~",
        "src/api.md":
          "# API\n\n## Charge (#charge)\n\n[guide](guide.md?x=1#help) [public](/docs/ko/open) [self](#charge) [else](#outside) ![asset](img.png)\n\n## Outside (#outside)",
        "src/guide.md": "# Guide",
      },
      {
        page: "/docs/ko/app/page",
        "src/api": "/docs/ko/app",
        "src/guide": "/docs/ko/start/",
      },
    )
    const result = resolveEmbed(
      { ...library, embedLinks: "relative" },
      parseEmbedSpec("sources: [nested.md]"),
      { documentId: "page" },
    )
    const nodes = walk(result as unknown as DocumentNode)
    expect(nodes.filter((n) => n.type === "link").map((n) => n.url)).toEqual([
      "../start/?x=1#help",
      "/docs/ko/open",
      expect.stringMatching(/^#.+charge$/),
      "../app#outside",
    ])
    expect(nodes.find((n) => n.type === "image")?.url).toBe("/src/img.png")
  })

  it("keeps only inline formatting, lets whole-cell links win and never mutates the extractor result", () => {
    const nodes = [
      {
        type: "link",
        url: "?v=1#charge",
        children: [{ type: "inlineCode", value: "GET" }],
      },
    ]
    const library = build({
      inline: { version: "1", extract: () => ({ text: "GET", nodes }) },
      nested: {
        version: "1",
        extract: () => ({
          text: "nested",
          nodes: [{ type: "link", url: "/outer", children: nodes }],
        }),
      },
      empty: { version: "1", extract: () => ({ text: "empty", nodes: [] }) },
      url: {
        version: "1",
        extract: () => ({ text: "GET", nodes, url: "/docs/explicit" }),
      },
      raw: {
        version: "1",
        extract: () => ({
          text: "fallback",
          nodes: [{ type: "html", value: "<b>" }],
        }),
      },
    })
    const result = resolveEmbed(
      { ...library, embedLinks: "relative" },
      parseEmbedSpec(
        [
          "sources: [api.md#charge]",
          "render:",
          "  type: table",
          "  columns:",
          "    - {value: {extractor: inline}}",
          "    - {value: {extractor: inline}, link: parent}",
          "    - {value: {extractor: url}, link: section}",
          "    - {value: {extractor: raw}}",
          "    - {value: title, link: document}",
          "    - {value: {extractor: nested}}",
          "    - {value: {extractor: empty}}",
        ].join("\n"),
      ),
      { documentId: "index" },
    )
    const row = rowsOf(result)[1]!
    expect(row.map((c) => c.url)).toEqual([
      "./api?v=1#charge",
      "./api#payments",
      "/docs/explicit",
      undefined,
      "./api",
      undefined,
      undefined,
    ])
    expect(row.slice(5).map((c) => c.text)).toEqual(["nested", "empty"])
    expect(row[3]!.text).toBe("fallback")
    expect(
      walk(result as unknown as DocumentNode).filter(
        (n) => n.type === "inlineCode",
      ),
    ).toHaveLength(1)
    expect(nodes[0]!.url).toBe("?v=1#charge")
  })
})
