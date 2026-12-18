/**
 * Table notes: the small print under a table that explains the marks in its
 * cells, written as paragraphs starting with the mark, or as the `docs`
 * profile's `Footnote` component.
 */

import { describe, it, expect, afterEach } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { compileDocument } from "../src/markdown.js"
import { renderDocument } from "../src/render.js"
import type { DocumentNode } from "../src/document.js"
import { presentDocument, withoutPresentation } from "../src/present.js"
import { buildDocuments } from "../src/node/library.js"
import { checkReferences } from "../src/node/check.js"

const TABLE = [
  "| Field | Required |",
  "| ----- | -------- |",
  "| title | X\\*      |",
  "| image | O\\*\\*    |",
  "",
  "\\* One of `title` and `image` is required.",
  "",
  "\\*\\* Up to 5 MB.",
  "",
  "Ordinary text after the notes.",
  "",
].join("\n")

const kinds = (tree: unknown) =>
  ((tree as DocumentNode).children ?? []).map(
    (node) => node.data?.cudoc?.kind ?? node.type,
  )

/**
 * The outline of a tree's top level: a node's kind or type, and for a
 * group of notes its kind with each note's blocks.
 */
const outline = (tree: unknown) =>
  ((tree as DocumentNode).children ?? []).map((node) => {
    const kind = node.data?.cudoc?.kind ?? node.type
    return kind === "tableNote" || kind === "notes"
      ? [
          kind,
          (node.children ?? []).map((note) => [
            note.data?.cudoc?.kind,
            (note.children ?? []).map(
              (block) => block.data?.hName ?? block.type,
            ),
          ]),
        ]
      : kind
  })

/** A page of the `docs` profile, compiled as its host compiles it. */
const docs = (source: string) =>
  compileDocument(source, { format: "mdx", host: "docs" })

describe("table notes", () => {
  it("gathers the marked paragraphs after a table into its note, one note each", () => {
    const { tree } = compileDocument(TABLE, {
      format: "md",
      syntax: { tableNote: "cudoc" },
    })
    expect(outline(tree)).toEqual([
      "table",
      [
        "tableNote",
        [
          ["note", ["paragraph"]],
          ["note", ["paragraph"]],
        ],
      ],
      "paragraph",
    ])
    const html = renderDocument(tree)
    expect(html).toContain(
      '<div class="cudoc-notes cudoc-table-note">\n<div class="cudoc-note">\n<p>* One of',
    )
    expect(html).toContain(
      '<div class="cudoc-note">\n<p>** Up to 5 MB.</p>\n</div>\n</div>',
    )
  })

  it("reads nothing as a note unless asked, and not a paragraph without a mark", () => {
    expect(kinds(compileDocument(TABLE, { format: "md" }).tree)).toEqual([
      "table",
      "paragraph",
      "paragraph",
      "paragraph",
    ])
    expect(
      kinds(
        compileDocument("| a |\n| - |\n| b |\n\nNot a note.\n", {
          format: "md",
          syntax: { tableNote: "cudoc" },
        }).tree,
      ),
    ).toEqual(["table", "paragraph"])
  })

  it("reads the docs profile's Footnote as a note and joins it to the table", () => {
    const { tree } = compileDocument(
      "| a  |\n| -- |\n| b\\* |\n\n<Footnote>\\* Applies to b.</Footnote>\n",
      { format: "mdx", host: "docs", syntax: { tableNote: "both" } },
    )
    expect(kinds(tree)).toEqual(["table", "tableNote"])
    expect(renderDocument(tree)).toContain(
      '<div class="cudoc-notes cudoc-table-note">\n<div class="cudoc-note">\n<p>* Applies to b.</p>\n</div>\n</div>',
    )
  })

  it("makes a Footnote holding a list one note", () => {
    expect(outline(docs("<Footnote>\n- a\n- b\n</Footnote>\n").tree)).toEqual([
      ["notes", [["note", ["list"]]]],
    ])
  })

  it("makes a Footnote of two paragraphs one note", () => {
    expect(
      outline(docs("<Footnote>\nFirst.\n\nSecond.\n</Footnote>\n").tree),
    ).toEqual([["notes", [["note", ["paragraph", "paragraph"]]]]])
  })

  it("makes the lines a <br /> of its own breaks one paragraph of one note", () => {
    const { tree } = docs(
      "<Footnote>\n  Line one.\n  <br />\n  Line two.\n</Footnote>\n",
    )
    expect(outline(tree)).toEqual([["notes", [["note", ["paragraph"]]]]])
    const paragraph = (tree.children[0] as unknown as DocumentNode)
      .children![0]!.children![0]!
    expect(paragraph.children!.map((node) => node.value ?? node.type)).toEqual([
      "Line one.",
      "break",
      "Line two.",
    ])
  })

  it("keeps the elements and expressions MDX takes out of their paragraph in one note", () => {
    // MDX unwraps a paragraph that holds only elements and expressions, so
    // they reach the note as blocks of their own, however many there are.
    expect(
      outline(docs("<Footnote>\n<b>x</b> {1}\n</Footnote>\n").tree),
    ).toEqual([["notes", [["note", ["b", "mdxFlowExpression"]]]]])
    expect(
      outline(
        docs("<Footnote>\n<b>x</b>\n\n<i>y</i> {z} <b>w</b>\n</Footnote>\n")
          .tree,
      ),
    ).toEqual([["notes", [["note", ["b", "i", "mdxFlowExpression", "b"]]]]])
    expect(outline(docs("<Footnote>{note}</Footnote>\n").tree)).toEqual([
      ["notes", [["note", ["mdxFlowExpression"]]]],
    ])
  })

  it("keeps a paragraph that starts with &nbsp; one note, its space kept", () => {
    const { tree } = docs("<Footnote>\n&nbsp;&nbsp;1) Indented.\n</Footnote>\n")
    expect(outline(tree)).toEqual([["notes", [["note", ["paragraph"]]]]])
    expect(renderDocument(tree)).toContain(
      '<div class="cudoc-note">\n<p>\u00a0\u00a01) Indented.</p>\n</div>',
    )
  })

  it("warns about an empty Footnote and leaves it out, joining the notes around it", () => {
    for (const empty of [
      "<Footnote></Footnote>",
      "<Footnote>\n</Footnote>",
      "<Footnote> </Footnote>",
      "<Footnote>\n<br />\n</Footnote>",
    ]) {
      const { tree, diagnostics } = docs(`Text.\n\n${empty}\n`)
      expect(outline(tree)).toEqual(["paragraph"])
      expect(diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
        "EMPTY_NOTE",
      ])
      expect(diagnostics[0]!.position?.start.line).toBe(3)
    }
    expect(
      outline(
        docs(
          "<Footnote>One.</Footnote>\n<Footnote></Footnote>\n<Footnote>Two.</Footnote>\n",
        ).tree,
      ),
    ).toEqual([
      [
        "notes",
        [
          ["note", ["paragraph"]],
          ["note", ["paragraph"]],
        ],
      ],
    ])
  })

  it("groups consecutive notes after a table, after a code block and on their own", () => {
    const notes = "<Footnote>One.</Footnote>\n\n<Footnote>Two.</Footnote>\n"
    const two = [
      ["note", ["paragraph"]],
      ["note", ["paragraph"]],
    ]
    expect(outline(docs(`| a |\n| - |\n| b |\n\n${notes}`).tree)).toEqual([
      "table",
      ["tableNote", two],
    ])
    expect(outline(docs(`\`\`\`js\nx\n\`\`\`\n\n${notes}`).tree)).toEqual([
      "code",
      ["notes", two],
    ])
    const { tree } = docs(`Before.\n\n${notes}\nAfter.\n`)
    expect(outline(tree)).toEqual(["paragraph", ["notes", two], "paragraph"])
    expect(renderDocument(tree)).toContain(
      '<div class="cudoc-notes">\n<div class="cudoc-note">\n<p>One.</p>\n</div>\n<div class="cudoc-note">\n<p>Two.</p>\n</div>\n</div>',
    )
  })

  it("draws each note on the docs host with its Footnote, and takes it off again", () => {
    const { tree } = compileDocument(
      "| a  |\n| -- |\n| b\\* |\n\n<Footnote>\\* Applies to b.</Footnote>\n<Footnote>\n\\* And to c.\n\n- one\n</Footnote>\n",
      { format: "mdx", host: "docs" },
    )
    const stored = JSON.stringify(tree)
    presentDocument(tree, { host: "docs", format: "mdx" })
    const group = (tree.children as unknown as DocumentNode[])[1]!
    expect(
      group.children!.map((note) => [
        note.type,
        note.data?.hName,
        note.children!.map((child) => child.type),
      ]),
    ).toEqual([
      // A note of one paragraph is drawn as that paragraph, its words in the
      // component; one of more blocks holds them.
      ["paragraph", "Footnote", ["text"]],
      ["blockquote", "Footnote", ["paragraph", "list"]],
    ])
    presentDocument(tree, { host: "docs", format: "mdx" })
    withoutPresentation(tree)
    expect(JSON.stringify(tree)).toBe(stored)
  })
})

describe("table notes in the checker", () => {
  const roots: string[] = []
  afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true })
  })

  it("pairs every marked cell with a note and every note with a cell", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-notes-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    fs.writeFileSync(
      path.join(root, "docs", "page.md"),
      [
        "# Page",
        "",
        "| Field | Required |",
        "| ----- | -------- |",
        "| title | X\\*      |",
        "| size  | O†       |",
        "| `a*`  | wild *   |",
        "| area  | 10 m²    |",
        "| calc  | 2*3      |",
        "",
        "\\* One of them is required.",
        "",
        "\\*\\* Nobody refers to this.",
        "",
      ].join("\n"),
    )
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      syntax: { tableNote: "cudoc" },
    })
    const result = checkReferences(library)
    expect(
      result.issues.map((issue) => [
        issue.code,
        issue.reference,
        issue.position?.start.line,
      ]),
    ).toEqual([
      ["unmatched-table-note", "O†", 6],
      ["unmatched-table-note", "**", 13],
    ])
    // At the note's escape, where the author wrote it.
    expect(result.issues[1]!.position?.start.column).toBe(1)
    // A library 1.8.0 collected holds each note's paragraph in the group
    // itself, and is read the same until it is collected again.
    const unwrap = (node: DocumentNode) => {
      if (node.data?.cudoc?.kind === "tableNote")
        node.children = (node.children ?? []).flatMap((note) =>
          note.data?.cudoc?.kind === "note" ? (note.children ?? []) : [note],
        )
      node.children?.forEach(unwrap)
    }
    for (const doc of library.documents)
      unwrap(doc.tree as unknown as DocumentNode)
    expect(
      checkReferences(library).issues.map((issue) => [
        issue.code,
        issue.reference,
        issue.position?.start.line,
      ]),
    ).toEqual([
      ["unmatched-table-note", "O†", 6],
      ["unmatched-table-note", "**", 13],
    ])
  })

  it("places a mark in its own table, and takes a note under an unmarked table as a remark", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-notes-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    fs.writeFileSync(
      path.join(root, "docs", "page.md"),
      [
        "# Page",
        "",
        "| Name | Required |",
        "| ---- | -------- |",
        "| a    | X\\*      |",
        "",
        "\\* With b.",
        "",
        "| Name | Required |",
        "| ---- | -------- |",
        "| b    | X\\*      |",
        "",
        "| Plan | Quota |",
        "| ---- | ----- |",
        "| Free | 100   |",
        "",
        "\\* Subject to change.",
        "",
      ].join("\n"),
    )
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      syntax: { tableNote: "cudoc" },
    })
    expect(
      checkReferences(library).issues.map((issue) => [
        issue.reference,
        issue.position?.start.line,
      ]),
    ).toEqual([["X*", 11]])
  })

  it("reports notes no cell refers to when several marks are given, and keeps a single note a remark", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-notes-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    fs.writeFileSync(
      path.join(root, "docs", "page.md"),
      [
        "# Page",
        "",
        "| Name | Required |",
        "| ---- | -------- |",
        "| a    | X\\*      |",
        "",
        "\\* Needed.",
        "",
        "\\*\\* Nobody refers to this.",
        "",
        "| Name | Quota |",
        "| ---- | ----- |",
        "| Free | 100   |",
        "",
        "\\* Subject to change.",
        "",
        "| Name | Quota |",
        "| ---- | ----- |",
        "| Pro  | 200   |",
        "",
        "\\* Applies to apps.",
        "",
        "\\*\\* Applies to APIs.",
        "",
        "| Name | Quota |",
        "| ---- | ----- |",
        "| Max  | 9\\* 8\\*\\* |",
        "",
        "\\* One.",
        "",
        "\\*\\* Two.",
        "",
      ].join("\n"),
    )
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      syntax: { tableNote: "cudoc" },
    })
    expect(
      checkReferences(library).issues.map((issue) => [
        issue.code,
        issue.reference,
        issue.position?.start.line,
      ]),
    ).toEqual([
      ["unmatched-table-note", "**", 9],
      ["unmatched-table-note", "*", 21],
      ["unmatched-table-note", "**", 23],
    ])
  })

  it("places a note that opens with formatting, and pairs tables by their header", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-notes-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    fs.writeFileSync(
      path.join(root, "docs", "page.md"),
      [
        "# Page",
        "",
        "| Name | Quota |",
        "| ---- | ----- |",
        "| a    | 100†  |",
        "",
        "† Per day.",
        "",
        "| [Plan](https://example.com) | `Quota` |",
        "| --------------------------- | ------- |",
        "| Free                        | 100†    |",
        "",
        "\\* Read `id` from [the API](https://example.com) first.",
        "",
      ].join("\n"),
    )
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      syntax: { tableNote: "cudoc" },
    })
    // A host that drew the first table some other way leaves the tree one
    // table short of the source, so only the header tells them apart.
    const page = library.documents.find((doc) => doc.id === "page")!
    const children = page.tree.children as unknown as DocumentNode[]
    expect(children.map((node) => node.data?.cudoc?.kind ?? node.type)).toEqual(
      ["heading", "table", "tableNote", "table", "tableNote"],
    )
    children.splice(1, 2)
    expect(
      checkReferences(library).issues.map((issue) => [
        issue.reference,
        issue.position?.start.line,
        issue.position?.start.column,
      ]),
    ).toEqual([
      ["100†", 11, 33],
      ["*", 13, 1],
    ])
  })

  it("reads a line break or a list in a cell as a break between words", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-notes-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    fs.writeFileSync(
      path.join(root, "docs", "page.md"),
      [
        "# Page",
        "",
        "| Field | Required                                     |",
        "| ----- | -------------------------------------------- |",
        "| image | Required<br>- Size†: 600 px<br>- Format: PNG |",
        "",
      ].join("\n"),
    )
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      syntax: { tableNote: "cudoc" },
    })
    expect(
      checkReferences(library).issues.map((issue) => [
        issue.reference,
        issue.position?.start.line,
        issue.position?.start.column,
      ]),
    ).toEqual([["Size†", 5, 25]])
  })

  it("pairs the docs profile's Footnote numbered 1) with the mark ¹⁾, one of several in a row", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-notes-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    fs.writeFileSync(
      path.join(root, "docs", "page.mdx"),
      [
        "# Page",
        "",
        "| Module | Notes                          |",
        "| ------ | ------------------------------ |",
        "| `Talk` | Talk API¹⁾<br />Needs login    |",
        "| `User` | Login²⁾³⁾                      |",
        "",
        "<Footnote>1) Use with `User`.</Footnote>",
        "",
        "<Footnote>2) Also for Pay.</Footnote>",
        "",
        "<Footnote>3) Also for Talk.</Footnote>",
        "",
        "<Footnote>4) Nobody refers to this.</Footnote>",
        "",
      ].join("\n"),
    )
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      host: "docs",
      compilerId: "docs-notes",
      compiler: (value, context) => compileDocument(value, context.options),
    })
    const result = checkReferences(library)
    expect(
      result.issues.map((issue) => [
        issue.reference,
        issue.position?.start.line,
        issue.position?.start.column,
      ]),
    ).toEqual([["4)", 14, 11]])
    expect(result.issues[0]!.message).toContain(
      "Mark the cells it explains with ⁴⁾",
    )
  })

  it("reads a raw <br> as a break and no mark inside code", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-notes-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    fs.writeFileSync(
      path.join(root, "docs", "page.md"),
      [
        "# Page",
        "",
        "| Field | Required          |",
        "| ----- | ----------------- |",
        "| x     | X‡<br>Y           |",
        "| y     | `const char* s`†  |",
        "",
        "‡ With y.",
        "",
        "† Read only.",
        "",
      ].join("\n"),
    )
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      syntax: { tableNote: "cudoc" },
    })
    expect(checkReferences(library).issues).toEqual([])
  })

  it("checks the notes of a table a column layout rebuilds", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-notes-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    fs.writeFileSync(
      path.join(root, "docs", "page.md"),
      [
        "### Requirements",
        "",
        "| A  | >> | B   |",
        "| -- | -- | --- |",
        "| x  | y  | Y†  |",
        "",
        "\\* Unused.",
        "",
      ].join("\n"),
    )
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      syntax: { tableNote: "cudoc" },
      tableColumnLayout: [
        { section: { titles: ["Requirements"] }, columnHeaders: ["B"] },
      ],
    })
    expect(
      checkReferences(library).issues.map((issue) => [
        issue.code,
        issue.reference,
        issue.position?.start.line,
        issue.position?.start.column,
      ]),
    ).toEqual([
      ["unmatched-table-note", "Y†", 5, 13],
      ["unmatched-table-note", "*", 7, 1],
    ])
  })

  it("finds a laid-out table with a merged header among more tables than the source has", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-notes-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    // The tree holds two tables and the source one pipe table, so they pair
    // by header only, the cell merged away with >> left out; the marked word
    // also stands in the paragraph before, where it is no mark.
    fs.writeFileSync(
      path.join(root, "docs", "page.mdx"),
      [
        "### Requirements",
        "",
        "Y† is explained below.",
        "",
        "| A | >> | B |",
        "| - | -- | - |",
        "| x | y  | Y† |",
        "",
        "<table><tbody><tr><td>z</td></tr></tbody></table>",
        "",
      ].join("\n"),
    )
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      syntax: { tableNote: "cudoc" },
      tableColumnLayout: [
        { section: { titles: ["Requirements"] }, columnHeaders: ["B"] },
      ],
    })
    expect(
      checkReferences(library).issues.map((issue) => [
        issue.code,
        issue.reference,
        issue.position?.start.line,
        issue.position?.start.column,
      ]),
    ).toEqual([["unmatched-table-note", "Y†", 7, 12]])
  })

  it("reads every Footnote after a table, and places a table written as elements in turn", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-notes-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    // Each Footnote is a note of its own, and both explain the first
    // table. The second table holds the same word and no note; elements
    // have no pipe table to be found by, so it is placed after the first.
    fs.writeFileSync(
      path.join(root, "docs", "page.mdx"),
      [
        "# Page",
        "",
        "<table>",
        "  <tbody>",
        "    <tr><td>CI\\*</td><td>Agreement\\*\\*</td></tr>",
        "  </tbody>",
        "</table>",
        "",
        "<Footnote>\\* CI: on request.</Footnote>",
        "",
        "<Footnote>\\*\\* Agreement: the fields.</Footnote>",
        "",
        "<table>",
        "  <tbody>",
        "    <tr><td>CI\\*</td></tr>",
        "  </tbody>",
        "</table>",
        "",
      ].join("\n"),
    )
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      host: "docs",
      compilerId: "docs-notes",
      compiler: (value, context) => compileDocument(value, context.options),
    })
    expect(
      checkReferences(library).issues.map((issue) => [
        issue.code,
        issue.reference,
        issue.position?.start.line,
      ]),
    ).toEqual([["unmatched-table-note", "CI*", 15]])
    // 1.8.0 stored each Footnote as a group of its own holding its
    // paragraph, so the table is followed by two groups; read the same.
    const legacy = (node: DocumentNode) => {
      node.children = (node.children ?? []).flatMap((child) =>
        child.data?.cudoc?.kind === "tableNote"
          ? (child.children ?? []).map((note) => ({
              ...child,
              children:
                note.data?.cudoc?.kind === "note"
                  ? (note.children ?? [])
                  : [note],
            }))
          : [child],
      )
      node.children.forEach(legacy)
    }
    for (const doc of library.documents)
      legacy(doc.tree as unknown as DocumentNode)
    expect(
      checkReferences(library).issues.map((issue) => [
        issue.code,
        issue.reference,
        issue.position?.start.line,
      ]),
    ).toEqual([["unmatched-table-note", "CI*", 15]])
  })

  it("reads a Footnote of several blocks as one note, marked where it opens", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-notes-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    // The second paragraph starts like a note of its own, but it is the same
    // note's: no cell has to refer to it, and the empty note is gone.
    fs.writeFileSync(
      path.join(root, "docs", "page.mdx"),
      [
        "# Page",
        "",
        "| Field | Required |",
        "| ----- | -------- |",
        "| a     | X\\*      |",
        "",
        "<Footnote>",
        "\\* Needed.",
        "",
        "\\*\\* Still the same note.",
        "",
        "- And a list.",
        "</Footnote>",
        "",
        "<Footnote></Footnote>",
        "",
      ].join("\n"),
    )
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      host: "docs",
      compilerId: "docs-notes",
      compiler: (value, context) => compileDocument(value, context.options),
    })
    expect(checkReferences(library).issues).toEqual([])
  })

  it("reads a mark after bold words or a code span", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-notes-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    fs.writeFileSync(
      path.join(root, "docs", "page.md"),
      [
        "# Page",
        "",
        "| Field     | Required  |",
        "| --------- | --------- |",
        "| `id`†     | **X**\\*   |",
        "",
        "\\* One of them is required.",
        "",
        "† Read only.",
        "",
      ].join("\n"),
    )
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      syntax: { tableNote: "cudoc" },
    })
    expect(checkReferences(library).issues).toEqual([])
  })
})
