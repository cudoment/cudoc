/** The document a collection failed on, named in its error. */

import { afterEach, describe, expect, it } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { compileFailure, failurePlaces } from "../src/node/failures.js"
import { buildDocuments, buildDocumentsAsync } from "../src/node/library.js"
import { inAuthorStyle } from "../src/node/suggest.js"

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0))
    fs.rmSync(root, { recursive: true, force: true })
})

/** What MDX throws for an expression it cannot parse: a place and no file. */
const parseError = Object.assign(new Error("Could not parse expression"), {
  line: 3,
  column: 5,
})

describe("compileFailure", () => {
  it("names the document and the place the compiler gives", () => {
    const error = compileFailure(parseError, "guide/a.mdx")
    expect(error.message).toBe(
      "cudoc: guide/a.mdx:3:5: Could not parse expression",
    )
    expect(error.cause).toBe(parseError)
    expect(failurePlaces(error)).toEqual([
      {
        sourcePath: "guide/a.mdx",
        message: "Could not parse expression",
        line: 3,
        column: 5,
      },
    ])
  })

  it("reads the place MDX writes at the end of its message", () => {
    const error = compileFailure(
      new Error("Expected a closing tag for `<Tabs>` (3:1-3:7)"),
      "a.mdx",
    )
    expect(failurePlaces(error)).toEqual([
      expect.objectContaining({ line: 3, column: 1, endLine: 3, endColumn: 7 }),
    ])
  })

  it("names a document whose name only ends another's", () => {
    expect(
      compileFailure(new Error("cannot read data.md"), "a.md").message,
    ).toBe("cudoc: a.md: cannot read data.md")
  })

  it("counts front matter from the top of the file", () => {
    const error = Object.assign(
      new Error("Flow sequence must end with a ] at line 2, column 9:\n\ntags"),
      { linePos: [{ line: 2, col: 9 }] },
    )
    const failure = compileFailure(
      error,
      "a.md",
      "---\ntitle: A\ntags: [x\n---\n",
    )
    expect(failure.message).toBe(
      "cudoc: a.md:3:9: Flow sequence must end with a ]",
    )
    expect(failurePlaces(failure)).toEqual([
      expect.objectContaining({ line: 3, column: 9 }),
    ])
  })

  it("does not name a document twice", () => {
    expect(
      compileFailure(new Error("cudoc: a.md is odd"), "a.md").message,
    ).toBe("cudoc: a.md is odd")
  })
})

describe("a collection whose compiler refuses a document", () => {
  const options = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-failure-"))
    roots.push(root)
    fs.mkdirSync(path.join(root, "docs"))
    fs.writeFileSync(path.join(root, "docs/a.md"), "# A\n")
    return {
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      compilerId: "refuses",
    }
  }
  const refuse = () => {
    throw parseError
  }

  it("names it, with a synchronous and an asynchronous compiler", async () => {
    const message = "cudoc: a.md:3:5: Could not parse expression"
    expect(() => buildDocuments({ ...options(), compiler: refuse })).toThrow(
      message,
    )
    await expect(
      buildDocumentsAsync({ ...options(), compiler: async () => refuse() }),
    ).rejects.toThrow(message)
  })
})

describe("a correction in a page's own folder", () => {
  it.each([
    ["../login/Api#a", "docs/login/api.mdx", "../login/api#a"],
    ["../Login/api", "docs/login/api.mdx", "api"],
    ["../talk/Api.md", "docs/talk/api.md", "../talk/api.md"],
    ["Api", "docs/login/api.mdx", "api"],
  ])("writes %s as the author did", (url, target, expected) => {
    expect(inAuthorStyle(url, "docs/login/page.mdx", target)).toBe(expected)
  })
})
