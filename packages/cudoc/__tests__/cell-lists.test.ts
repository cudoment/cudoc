/** Lists inside table cells: what a cell's own text says once it is a list. */

import { describe, it, expect } from "vitest"
import { compileDocument } from "../src/markdown.js"
import { renderDocument } from "../src/render.js"

describe("table cell lists", () => {
  it.each(["md", "mdx"] as const)(
    "reads an escaped pipe in code as a plain cell does in %s",
    (format) => {
      const row = "`a\\|b` **`c\\|d`** `e\\\\\\|f` g\\|h"
      const cell = (text: string) => {
        const { tree } = compileDocument(`| A |\n| - |\n| ${text} |\n`, {
          format,
        })
        return renderDocument(tree).match(/<td>([\s\S]*)<\/td>/)![1]!
      }
      const plain = cell(row)
      expect(plain).toContain("<code>a|b</code>")
      for (const list of [
        `- ${row}<br />- x`,
        `1. ${row}<br />2. x`,
        `- x<br />-- ${row}`,
      ])
        expect(cell(list)).toContain(plain)
    },
  )
})
