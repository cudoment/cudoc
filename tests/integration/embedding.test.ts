/**
 * Every embed shape, resolved through every host's own compiler.
 *
 * `export.test.ts` takes one host all the way to exported HTML; this takes all
 * of them through collection and embed resolution, which is the half that
 * differs per host. Embedding reads source offsets out of whatever the host
 * compiler recorded, and those are computed differently by each one: the
 * markdown-it compilers shift every offset past front matter the host strips
 * before markdown-it ever sees it. An off-by-one there replaces the wrong span
 * of a reader's page instead of failing, so each shape is asserted per host.
 *
 * Adding a shape means adding one row to `SHAPES`. It then runs on every
 * installed host, including any host added to `hosts.ts` afterwards.
 */

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, it, expect, beforeAll, afterAll } from "vitest"
import type { Root } from "mdast"
import { nodeText } from "@cudoment/cudoc/document"
import type { DocumentNode } from "@cudoment/cudoc/document"
import { buildDocumentsAsync } from "@cudoment/cudoc/node/library"
import type { Library } from "@cudoment/cudoc/node/library"
import {
  resolveEmbedAsync,
  resolveTree,
  parseEmbedSpec,
  type TreeNode,
} from "@cudoment/cudoc/node/resolve-embed"
import { HOST_CASES, FIXTURES, OPTIONS } from "./hosts.js"

const walk = (node: DocumentNode): DocumentNode[] => [
  node,
  ...(node.children ?? []).flatMap(walk),
]

/** The text of every node of a type, in document order. */
const textsOf = (nodes: DocumentNode[], type: string) =>
  nodes.filter((n) => n.type === type).map((n) => nodeText(n).trim())

type Shape = {
  name: string
  spec: string
  /** What the resolved nodes must contain, whichever host produced them. */
  expect: (nodes: DocumentNode[], text: string) => void
}

/**
 * The eleven shapes the showcase document uses, stated independently of it so a
 * failure names the shape rather than a line of fixture.
 */
const SHAPES: Shape[] = [
  {
    name: "a whole document",
    spec: "sources: [reference.md]\nrender: section\n",
    expect: (nodes, text) => {
      expect(text).toContain("Deep reference")
      // Everything the source has, not just its first section.
      expect(text).toContain("Retry")
      expect(text).toContain("Glossary")
    },
  },
  {
    name: "one section with its children",
    spec: "sources: [reference.md#limits]\n",
    expect: (_nodes, text) => {
      expect(text).toContain("Retry")
      expect(text).toContain("Backoff")
      expect(text).not.toContain("Glossary")
    },
  },
  {
    name: "one section without its children",
    spec: "sources: [reference.md]\nselect:\n  anchors: [limits]\n  includeChildren: false\nrender: section\n",
    expect: (_nodes, text) => {
      expect(text).not.toContain("Retry")
      expect(text).not.toContain("Backoff")
    },
  },
  {
    name: "a section chosen by title",
    spec: "sources: [reference.md]\nselect:\n  titles: [Authentication]\nrender: section\n",
    expect: (_nodes, text) => {
      expect(text).toContain("Authentication")
      expect(text).not.toContain("Glossary")
    },
  },
  {
    name: "a heading summary table",
    spec: "sources: [reference.md]\nselect:\n  depth: 2\nrender:\n  type: table\n",
    expect: (nodes) => {
      const rows = nodes.filter((n) => n.type === "tableRow")
      // A header row plus one per second-level heading in the source.
      expect(rows.length).toBeGreaterThan(1)
      const body = rows.slice(1).map((row) => nodeText(row))
      expect(body.join(" ")).toContain("Limits")
      expect(body.join(" ")).toContain("Authentication")
    },
  },
  {
    name: "a summary table with named columns",
    spec: "sources: [reference.md]\nselect:\n  depth: 2\nrender:\n  type: table\n  columns: [title, summary]\n",
    expect: (nodes) => {
      const header = nodes.find((n) => n.type === "tableRow")!
      expect(
        textsOf(header.children ?? [], "tableCell").map((t) => t.toLowerCase()),
      ).toEqual(["title", "summary"])
    },
  },
  {
    name: "an extracted table with column definitions",
    spec: "sources: [reference.md]\nselect:\n  titles: [Limits, Scopes]\nrender:\n  type: table\n  columns:\n    - { header: Section, value: title, link: section, minWidth: 10rem }\n    - { header: Part of, value: parent, link: parent }\n    - { header: First field, value: { row: 1, column: 0 } }\n",
    expect: (nodes) => {
      const rows = nodes.filter((n) => n.type === "tableRow")
      const cells = (row: DocumentNode) => row.children ?? []
      expect(textsOf(cells(rows[0]!), "tableCell")).toEqual([
        "Section",
        "Part of",
        "First field",
      ])
      // The width travels on the header cell, where every renderer reads it.
      expect(cells(rows[0]!)[0]!.data?.hProperties?.style).toBe(
        "min-width: 10rem",
      )
      const body = rows.slice(1).map((row) => textsOf(cells(row), "tableCell"))
      expect(body.map((row) => [row[0], row[2]])).toEqual([
        ["Limits", "window"],
        ["Scopes", "read:doc"],
      ])
      // The heading above Limits is the document title, which Docusaurus
      // lifts out of the tree; every host keeps the one above Scopes.
      expect(["Deep reference", ""]).toContain(body[0]![1])
      expect(body[1]![1]).toBe("Authentication")
      // The section link points into the source document, not at a copy.
      const link = walk(cells(rows[1]!)[0]!).find((n) => n.type === "link")
      expect(String(link?.url)).toMatch(/#limits$/)
      const parent = walk(cells(rows[2]!)[1]!).find((n) => n.type === "link")
      expect(parent?.url).toBe("./reference#authentication")
      // A copied cell keeps its formatting: `read:doc` is code in the source.
      expect(cells(rows[2]!)[2]!.children?.map((n) => n.type)).toEqual([
        "inlineCode",
      ])
      expect(cells(rows[1]!)[2]!.children?.map((n) => n.type)).toEqual(["text"])
    },
  },
  {
    name: "a heading tree",
    spec: "sources: [reference.md]\nrender:\n  type: tree\n  headings: 2\n  print: 2\n",
    expect: (nodes) => {
      const outer = nodes.find((n) => n.data?.cudoc?.kind === "tree")!
      expect(outer.data?.hProperties).toEqual({
        className: ["cudoc-tree"],
        "data-cudoc-print": 2,
      })
      // Every item with children folds them in a details whose summary is
      // its line; the document's own, at the first level, starts open.
      const folds = nodes.filter((n) => n.data?.hName === "details")
      const lines = folds.map((fold) => nodeText(fold.children![0]!))
      expect(lines).toEqual([
        "Deep reference · Sections here exist to be selected, summarized and rewritten by the showcase document.",
        expect.stringMatching(/^Limits · /),
        expect.stringMatching(/^Authentication · Send an access token/),
      ])
      expect(folds.map((fold) => fold.data?.hProperties?.open)).toEqual([
        true,
        undefined,
        undefined,
      ])
      // The leaves, in document order under their headings.
      const leaves = nodes
        .filter((n) => n.type === "listItem" && n.data?.hProperties)
        .map((n) => nodeText(n).split(" · ")[0])
      expect(leaves).toEqual(["Retry", "Backoff", "Scopes", "Glossary"])
      // A line links to its node in the source document.
      const link = nodes.find(
        (n) => n.type === "link" && nodeText(n) === "Backoff",
      )
      expect(String(link?.url)).toMatch(/reference#backoff$/)
    },
  },
  {
    name: "a literal replacement",
    spec: 'sources: [reference.md#limits]\nreplace:\n  - find: "**original**"\n    replace: "_adapted_"\n',
    expect: (nodes, text) => {
      expect(text).toContain("adapted")
      expect(text).not.toContain("original")
      // Replacement recompiles the source, so the emphasis is a real node.
      expect(nodes.some((n) => n.type === "emphasis")).toBe(true)
    },
  },
  {
    name: "a regular-expression replacement",
    spec: 'sources: [reference.md#backoff]\nreplace:\n  - find: "up to `\\\\d+s`"\n    replace: "up to the configured ceiling"\n    regex: true\n',
    expect: (_nodes, text) => {
      expect(text).toContain("up to the configured ceiling")
      expect(text).not.toMatch(/\d+s/)
    },
  },
  {
    name: "a source path relative to the root",
    spec: "sources: [/reference.md#scopes]\nrender: section\n",
    expect: (_nodes, text) => {
      expect(text).toContain("Scopes")
    },
  },
]

/**
 * The fixtures as written, and as an editor on Windows saves them. markdown-it
 * reads `\r\n` as one character and remark as two, so each host's offsets
 * are tried against a file where the two counts differ.
 */
const ENDINGS = [
  { label: "", ending: "\n" },
  { label: " with \\r\\n line endings", ending: "\r\n" },
]

for (const host of HOST_CASES)
  for (const { label, ending } of ENDINGS) {
    const suite = host.compiler ? describe : describe.skip
    suite(`${host.name}: embed shapes${label}`, () => {
      let workspace: string
      let library: Library

      beforeAll(async () => {
        workspace = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-embed-"))
        const source = path.join(workspace, "docs")
        fs.mkdirSync(source)
        for (const name of ["showcase.md", "reference.md"])
          fs.writeFileSync(
            path.join(source, name),
            fs
              .readFileSync(path.join(FIXTURES, name), "utf8")
              .replace(/\n/g, ending),
          )
        fs.mkdirSync(path.join(source, "names"))
        for (const [name, text] of Object.entries({
          "linking.md":
            "# Linking\n\n## Links (#links)\n\n[Space](./my%20page.md) and [Korean](./설치.md)\n",
          "my page.md": "# Mine\n",
          "설치.md": "# 설치\n",
        }))
          fs.writeFileSync(
            path.join(source, "names", name),
            text.replace(/\n/g, ending),
          )
        const compile = await host.compiler!()
        library = await buildDocumentsAsync({
          ...OPTIONS,
          embedLinks: "relative",
          extractors: {
            paragraph: {
              version: "1",
              extract(row) {
                const paragraph = row.section.tree.children.find(
                  (n) => n.type === "paragraph",
                )
                return paragraph
                  ? {
                      text: nodeText(paragraph as DocumentNode),
                      nodes: paragraph.children,
                    }
                  : undefined
              },
            },
          },
          sourceRoot: source,
          outDir: path.join(workspace, "library"),
          host: host.host,
          compilerId: `${host.name}-embedding`,
          async compiler(text, context) {
            return compile(text, {
              ...context,
              options: { ...context.options, format: "md" },
            })
          },
        })
      }, 60_000)

      afterAll(() => fs.rmSync(workspace, { recursive: true, force: true }))

      for (const shape of SHAPES)
        it(`resolves ${shape.name}`, async () => {
          // Replacement recompiles a slice of Markdown through the host's own
          // compiler, which may be async, so this is the same entry point
          // `prepareEmbeds` uses rather than the synchronous one.
          const resolved = await resolveEmbedAsync(
            library,
            parseEmbedSpec(shape.spec),
            { documentId: "showcase", prefix: "case-" },
          )
          const nodes = walk(resolved as unknown as DocumentNode)
          shape.expect(nodes, nodes.map((n) => nodeText(n)).join(" "))
        })

      it("copies inline formatting and moves a source fragment once", async () => {
        const before = JSON.stringify(library.documents)
        const table = await resolveEmbedAsync(
          library,
          parseEmbedSpec(
            "sources: [/reference]\nselect: { titles: [Limits, Retry, Backoff] }\nrender:\n  type: table\n  columns:\n    - {header: Text, value: {extractor: paragraph}}\n",
          ),
          { documentId: "showcase" },
        )
        const nodes = walk(table as unknown as DocumentNode)
        expect(textsOf(nodes, "strong")).toContain("original")
        expect(textsOf(nodes, "inlineCode")).toContain("30s")
        for (const id of ["limits", "glossary"]) {
          const link = nodes.find(
            (n) => n.type === "link" && n.url === "./reference#" + id,
          )
          expect(link).toBeDefined()
          if (link?.data?.hProperties?.href)
            expect(link.data.hProperties.href).toBe(link.url)
        }
        expect(JSON.stringify(library.documents)).toBe(before)
      })

      it("titles a whole document by the page's own heading", async () => {
        // Docusaurus wraps that heading in a header element; the first
        // section under it is not the document's title.
        const table = await resolveEmbedAsync(
          library,
          parseEmbedSpec(
            "sources: [reference.md]\nrender: { type: table, columns: [title] }\n",
          ),
          { documentId: "showcase" },
        )
        expect(
          textsOf(walk(table as unknown as DocumentNode), "tableCell"),
        ).toEqual(["title", "Deep reference"])
      })

      it("reaches a document whose file name an address encodes", async () => {
        const copied = await resolveEmbedAsync(
          library,
          parseEmbedSpec("sources: [names/linking.md#links]\n"),
          { documentId: "showcase" },
        )
        const urls = walk(copied as unknown as DocumentNode)
          .filter((n) => n.type === "link")
          .map((n) => decodeURI(String(n.url)))
          // A markdown-it host puts a permalink in the heading.
          .filter((url) => !url.startsWith("#"))
          // Routes differ in their base and suffix from host to host.
          .map((url) => url.replace(/^\.?\//, "").replace(/\.html$/, ""))
        // Astro serves a slug of the name.
        expect(urls).toEqual([
          host.name === "starlight" ? "names/my-page" : "names/my page",
          "names/설치",
        ])
      })

      it("leaves the source document untouched", async () => {
        const before = JSON.stringify(
          library.documents.find((d) => d.id === "reference")!.tree,
        )
        await resolveEmbedAsync(
          library,
          parseEmbedSpec(
            'sources: [reference.md#limits]\nreplace:\n  - find: "**original**"\n    replace: "_adapted_"\n',
          ),
          { documentId: "showcase", prefix: "case-" },
        )
        const after = JSON.stringify(
          library.documents.find((d) => d.id === "reference")!.tree,
        )

        expect(after).toBe(before)
      })

      it("reports a source range for every anchor an embed can target", () => {
        // Replacement recompiles a slice of the original Markdown, so a host
        // whose compiler loses offsets fails here rather than silently embedding
        // the wrong span.
        const reference = library.documents.find((d) => d.id === "reference")!
        const anchors = walk(reference.tree as unknown as DocumentNode)
          .filter((n) => n.type === "heading")
          .map((n) => n.data?.hProperties?.id)
          .filter((id): id is string => typeof id === "string")

        expect(anchors.length).toBeGreaterThan(0)
        for (const anchor of anchors) {
          const range = reference.source.sections[anchor]
          expect(range, `no source range for #${anchor}`).toBeDefined()
          expect(range!.end).toBeGreaterThan(range!.start)
          expect(
            reference.source.text.slice(range!.start, range!.end),
          ).not.toBe("")
        }
      })

      it("starts every section's range at its heading's line", () => {
        // A range measured in other text than the file's starts mid-line, and
        // a replace rule then rewrites a span that is not the section.
        const reference = library.documents.find((d) => d.id === "reference")!
        const text = reference.source.text
        for (const [anchor, range] of Object.entries(
          reference.source.sections,
        )) {
          expect(text.slice(range.start), `#${anchor}`).toMatch(/^#{1,6} /)
          expect([undefined, "\n"], `#${anchor}`).toContain(
            text[range.start - 1],
          )
        }
      })
    })
  }

/**
 * Sections whose heading sits inside another block. The remark hosts record
 * such a heading after the block's marks, the markdown-it hosts from the
 * start of its line, so what a rule rewrites is cut differently per host and
 * has to come out as the section that was collected on each.
 */
const NESTED = [
  "# Nested",
  "",
  "- ## Shallow (#shallow)",
  "",
  "  Alpha",
  "",
  "1. Step",
  "",
  "   - ## Deep (#deep)",
  "",
  "     Alpha",
  "",
  "* ## Wide (#wide)",
  "",
  "    Alpha",
  "",
  "- ## Listed (#listed)",
  "",
  "  Alpha",
  "",
  "  - Step one",
  "",
  "    Details of step one.",
  "",
  // A heading on a later line of the item, indented past its content: the
  // code below is four past the item's column, not the heading's.
  "- Item",
  "",
  "   ## Later (#later)",
  "",
  "  Alpha",
  "",
  "      code()",
  "",
  // An item that starts with a blank line: its content starts one column
  // past the marker, so the paragraph indented three past that is the
  // item's, not code.
  "-",
  "  ## Bare (#bare)",
  "",
  "  Alpha",
  "",
  "     Indented three.",
  "",
  // The same inside an item of an ordered list: the marker alone is the
  // last mark on its line, so its column is read past the number's.
  "1. -",
  "     ## Bare nested (#barenested)",
  "",
  "     Alpha",
  "",
  "        Indented three.",
  "",
  "> ## Quote (#quote)",
  ">",
  "> Alpha",
  ">",
  "> ## Next (#next)",
  "",
].join("\n")

const shapeOf = (node: DocumentNode): unknown => [
  node.type,
  ...(node.children ?? []).map(shapeOf),
]

for (const host of HOST_CASES)
  for (const { label, ending } of ENDINGS) {
    const suite = host.compiler ? describe : describe.skip
    suite(`${host.name}: replacement inside other blocks${label}`, () => {
      let workspace: string
      let library: Library

      beforeAll(async () => {
        workspace = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-nested-"))
        const source = path.join(workspace, "docs")
        fs.mkdirSync(source)
        fs.writeFileSync(
          path.join(source, "nested.md"),
          NESTED.replace(/\n/g, ending),
        )
        fs.writeFileSync(path.join(source, "page.md"), "# Page\n")
        const compile = await host.compiler!()
        library = await buildDocumentsAsync({
          ...OPTIONS,
          sourceRoot: source,
          outDir: path.join(workspace, "library"),
          host: host.host,
          compilerId: `${host.name}-nested`,
          async compiler(text, context) {
            return compile(text, {
              ...context,
              options: { ...context.options, format: "md" },
            })
          },
        })
      }, 60_000)

      afterAll(() => fs.rmSync(workspace, { recursive: true, force: true }))

      const resolve = (id: string, rules = "") =>
        resolveEmbedAsync(
          library,
          parseEmbedSpec(`sources: [nested.md#${id}]\n${rules}`),
          { documentId: "page", prefix: "case-" },
        )

      it.each([
        "shallow",
        "deep",
        "wide",
        "listed",
        "later",
        "bare",
        "barenested",
      ])(
        "rewrites the list item section #%s into the section it copies without rules",
        async (id) => {
          const plain = await resolve(id)
          const replaced = await resolve(
            id,
            "replace:\n  - find: Alpha\n    replace: Beta\n",
          )
          expect(shapeOf(replaced as unknown as DocumentNode)).toEqual(
            shapeOf(plain as unknown as DocumentNode),
          )
          expect(nodeText(replaced as unknown as DocumentNode)).toContain(
            "Beta",
          )
        },
      )

      it("refuses the quoted section, whose `>` stays in its text", async () => {
        await expect(
          resolve("quote", "replace:\n  - find: Alpha\n    replace: Beta\n"),
        ).rejects.toThrow("nested#quote starts inside a quote")
      })
    })
  }

/**
 * A tree over folders: `X.md` above the folder `X/`, a folder's `index.md`
 * standing for it, and a folder nothing stands for passed through. The
 * hierarchy is read from library paths, which each host derives from the
 * same files, and the lines from what each host compiled.
 */
const FOLDERS: Record<string, string> = {
  "index.md": "# Home\n",
  "guide/index.md": "# Guide\n\nGuide summary.\n",
  "guide/install.md": "# Install\n\nInstall summary.\n",
  "notes/Alpha.md": "# Alpha\n\nAlpha summary.\n",
  "notes/Alpha/Beta.md": "# Beta\n\nBeta summary.\n",
  "notes/archive/Old.md": "# Old\n\nOld summary.\n",
}

/** The outline as `level title: summary` lines, depth first. */
const outline = (nodes: TreeNode[]): string[] =>
  nodes.flatMap((node) => [
    `${node.level} ${node.cells.map((cell) => cell.text).join(": ")}`,
    ...outline(node.children),
  ])

for (const host of HOST_CASES) {
  const suite = host.compiler ? describe : describe.skip
  suite(`${host.name}: trees over folders`, () => {
    let workspace: string
    let library: Library

    beforeAll(async () => {
      workspace = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-tree-"))
      const source = path.join(workspace, "docs")
      for (const [name, text] of Object.entries(FOLDERS)) {
        fs.mkdirSync(path.dirname(path.join(source, name)), { recursive: true })
        fs.writeFileSync(path.join(source, name), text)
      }
      const compile = await host.compiler!()
      library = await buildDocumentsAsync({
        ...OPTIONS,
        sourceRoot: source,
        outDir: path.join(workspace, "library"),
        host: host.host,
        compilerId: `${host.name}-tree`,
        async compiler(text, context) {
          return compile(text, {
            ...context,
            options: { ...context.options, format: "md" },
          })
        },
      })
    }, 60_000)

    afterAll(() => fs.rmSync(workspace, { recursive: true, force: true }))

    it("nests documents by folder and sorts each level by title", () => {
      const nodes = resolveTree(
        library,
        parseEmbedSpec("sources: [/]\nrender: { type: tree }\n"),
        { documentId: "index" },
      )
      expect(outline(nodes)).toEqual([
        "1 Alpha: Alpha summary.",
        "2 Beta: Beta summary.",
        "1 Guide: Guide summary.",
        "2 Install: Install summary.",
        "1 Old: Old summary.",
      ])
      expect(nodes.map((node) => node.sourcePath)).toEqual([
        "notes/Alpha.md",
        "guide/index.md",
        "notes/archive/Old.md",
      ])
    })

    it("starts below a folder, in the order given", async () => {
      const resolved = await resolveEmbedAsync(
        library,
        parseEmbedSpec(
          "sources: [/notes/]\nrender:\n  type: tree\n  order: [Old, ...]\n",
        ),
        { documentId: "index", prefix: "case-" },
      )
      const summaries = walk(resolved as unknown as DocumentNode)
        .filter((n) => n.type === "listItem")
        .map((n) => nodeText(n).split(" · ")[0])
      expect(summaries).toEqual(["Old", "Alpha", "Beta"])
      expect(resolved.data?.cudocDependencies).toEqual([
        "notes/Alpha",
        "notes/Alpha/Beta",
        "notes/archive/Old",
      ])
    })
  })
}

describe("embed shape coverage", () => {
  it("exercises every shape the showcase document uses", () => {
    // The fixture is what the built-site tier asserts on, so the two must not
    // drift: a shape added there without a row here would go unchecked per host.
    const fixture = fs.readFileSync(path.join(FIXTURES, "showcase.md"), "utf8")
    const blocks = fixture.match(/```cudoc-embed\n[\s\S]*?```/g) ?? []

    expect(blocks).toHaveLength(SHAPES.length)
  })
})
