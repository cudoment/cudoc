/**
 * `createLayoutTable` on a table normalization finished: its line breaks
 * are mdast `break` nodes and its `<ul>`/`<ol>` lowered elements, which a
 * site that lays out its tables on screen, after normalization, hands it.
 */

import { describe, it, expect } from "vitest"
import type { Table } from "mdast"
import type { MdxJsxTextElement } from "mdast-util-mdx-jsx"
import { compileDocument } from "../src/markdown.js"
import type { DocumentNode } from "../src/document.js"
import {
  createLayoutTable,
  resolveSplitOptions,
  resolveTableComponents,
} from "../src/internal/transforms/table-column-layout/index.js"

/** The normalized table of a one-row MDX table with `cell` in its second column. */
const tableWith = (cell: string): Table => {
  const { tree } = compileDocument(
    `| Method | Prerequisites |\n| --- | --- |\n| GET | ${cell} |\n`,
    { format: "mdx" },
  )
  return tree.children[0] as Table
}

/** Each cell of the laid-out body row, as the types and names it holds. */
const bodyCells = (table: Table) => {
  const layout = createLayoutTable({
    table,
    components: resolveTableComponents(),
    columnIndex: 1,
    split: resolveSplitOptions({ minItems: 4, columns: 2 }),
    spanAttribute: "colSpan",
  })
  const body = layout.children[1] as unknown as MdxJsxTextElement
  const row = body.children[0] as unknown as MdxJsxTextElement
  return (row.children as unknown as MdxJsxTextElement[]).map((cell) =>
    (cell.children as unknown as DocumentNode[]).map((node) =>
      node.type === "text"
        ? node.value
        : node.data?.hName
          ? [
              node.data.hName,
              node.data.hProperties?.start,
              (node.children ?? []).filter((item) => item.data?.hName === "li")
                .length,
            ]
          : node.type,
    ),
  )
}

describe("createLayoutTable after normalization", () => {
  it("splits a cell at its mdast line breaks and keeps them between lines", () => {
    const table = tableWith("a<br />b<br />c<br />d")
    const cell = (table.children[1]!.children[1]!.children ?? []).map(
      (node) => node.type,
    )
    expect(cell).toContain("break")
    expect(bodyCells(table)).toEqual([
      ["GET"],
      ["a", "break", "b"],
      ["c", "break", "d"],
    ])
  })

  it("splits a cell's lowered list into a list per column, numbered on", () => {
    expect(
      bodyCells(tableWith("<ul><li>a</li><li>b</li><li>c</li><li>d</li></ul>")),
    ).toEqual([["GET"], [["ul", undefined, 2]], [["ul", undefined, 2]]])
    expect(
      bodyCells(
        tableWith(
          '<ol start="2"><li>a</li><li>b</li><li>c</li><li>d</li><li>e</li></ol>',
        ),
      ),
    ).toEqual([["GET"], [["ol", "2", 3]], [["ol", "5", 2]]])
  })

  it("splits a cell mixing breaks and a lowered list, and keeps a reversed list whole", () => {
    expect(
      bodyCells(tableWith("a<br />b<br /><ul><li>c</li><li>d</li></ul>")),
    ).toEqual([["GET"], ["a", "break", "b"], [["ul", undefined, 2]]])
    expect(
      bodyCells(
        tableWith("<ol reversed><li>a</li><li>b</li><li>c</li><li>d</li></ol>"),
      ),
    ).toEqual([["GET"], [["ol", undefined, 4]]])
  })

  it("keeps a list's id on its first column alone, and a list with item values whole", () => {
    const ids = (table: Table) => {
      const layout = createLayoutTable({
        table,
        components: resolveTableComponents(),
        columnIndex: 1,
        split: resolveSplitOptions({ minItems: 4, columns: 2 }),
        spanAttribute: "colSpan",
      })
      const body = layout.children[1] as unknown as MdxJsxTextElement
      const row = body.children[0] as unknown as MdxJsxTextElement
      return (row.children as unknown as MdxJsxTextElement[])
        .slice(1)
        .map((cell) =>
          (cell.children as unknown as DocumentNode[]).map(
            (node) => node.data?.hProperties?.id,
          ),
        )
    }
    expect(
      ids(
        tableWith(
          '<ol id="steps"><li>a</li><li>b</li><li>c</li><li>d</li></ol>',
        ),
      ),
    ).toEqual([["steps"], [undefined]])
    // An item's own number moves every one after it, which a column cannot
    // know, so the list stays in one column.
    expect(
      bodyCells(
        tableWith(
          '<ol id="steps"><li value="10">a</li><li>b</li><li>c</li><li>d</li></ol>',
        ),
      ),
    ).toEqual([["GET"], [["ol", undefined, 4]]])
  })

  it("leaves a cell with too few lines whole", () => {
    expect(bodyCells(tableWith("a<br />b"))).toEqual([
      ["GET"],
      ["a", "break", "b"],
    ])
  })
})
