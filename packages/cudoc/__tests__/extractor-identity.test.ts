/** What identifies an extractor in the library configuration. */

import { afterEach, describe, expect, it } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { buildDocuments } from "../src/node/library.js"
import {
  prepareEmbeds,
  readPreparedEmbeds,
} from "../src/node/prepare-embeds.js"
import { rowExtractor, type TableExtractor } from "../src/node/resolve-embed.js"

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

const workspace = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-extractor-"))
  dirs.push(root)
  const docs = path.join(root, "docs")
  fs.mkdirSync(docs)
  fs.writeFileSync(path.join(docs, "a.md"), "# A\n\n## One\n\nText.\n")
  fs.writeFileSync(
    path.join(docs, "index.md"),
    "# Index\n\n```cudoc-embed\nsources: [a.md]\nselect: { depth: 2 }\nrender:\n  type: table\n  columns:\n    - { header: X, value: { extractor: x } }\n```\n",
  )
  const helper = path.join(root, "helper.mjs")
  fs.writeFileSync(helper, "export const prefix = 'a'\n")
  return { root, docs, helper, outDir: path.join(root, "out") }
}

const configuration = (
  dirOf: ReturnType<typeof workspace>,
  extractor: TableExtractor,
) =>
  buildDocuments({
    sourceRoot: dirOf.docs,
    outDir: dirOf.outDir,
    extractors: { x: extractor },
  }).configuration

describe("extractor identity", () => {
  it("needs no version: the function's source identifies it", () => {
    const space = workspace()
    const first = configuration(space, { extract: () => "one" })
    expect(configuration(space, { extract: () => "one" })).toBe(first)
    expect(configuration(space, { extract: () => "two" })).not.toBe(first)
  })

  it("keeps an explicit version as the whole identity", () => {
    const space = workspace()
    const first = configuration(space, { version: "v1", extract: () => "one" })
    expect(configuration(space, { version: "v1", extract: () => "two" })).toBe(
      first,
    )
    expect(
      configuration(space, { version: "v2", extract: () => "one" }),
    ).not.toBe(first)
    // A version that overrides also ignores the files listed.
    const listed = configuration(space, {
      version: "v1",
      sources: [space.helper],
      extract: () => "one",
    })
    fs.writeFileSync(space.helper, "export const prefix = 'b'\n")
    expect(
      configuration(space, {
        version: "v1",
        sources: [space.helper],
        extract: () => "one",
      }),
    ).toBe(listed)
  })

  it("hashes the files in sources: editing one changes the configuration and marks prepared embeds stale", async () => {
    const space = workspace()
    const extractor: TableExtractor = {
      sources: [space.helper],
      extract: () => "x",
    }
    const build = () =>
      buildDocuments({
        sourceRoot: space.docs,
        outDir: space.outDir,
        extractors: { x: extractor },
      })
    const library = build()
    await prepareEmbeds(library, space.outDir)
    const before = library.configuration
    const prepared = JSON.parse(
      fs.readFileSync(path.join(space.outDir, "embeds.json"), "utf8"),
    )
    expect(prepared.configuration).toBe(before)
    expect(build().configuration).toBe(before)

    // Editing a listed file changes the configuration, which a preparation
    // made earlier then no longer matches: `readPreparedEmbeds` calls it stale.
    fs.writeFileSync(space.helper, "export const prefix = 'b'\n")
    const edited = build()
    expect(edited.configuration).not.toBe(before)
    expect(prepared.configuration).not.toBe(edited.configuration)
    fs.writeFileSync(
      path.join(space.outDir, "embeds.json"),
      JSON.stringify(prepared),
    )
    expect(() =>
      readPreparedEmbeds(
        space.outDir,
        "index",
        fs.readFileSync(path.join(space.docs, "index.md"), "utf8"),
      ),
    ).toThrow(/stale prepared embeds/)
  })

  it("reads the caller's function in a row extractor, not the wrapper", () => {
    const space = workspace()
    const one = configuration(space, rowExtractor({ extract: () => "one" }))
    expect(configuration(space, rowExtractor({ extract: () => "one" }))).toBe(
      one,
    )
    expect(
      configuration(space, rowExtractor({ extract: () => "two" })),
    ).not.toBe(one)
    // The scope still tells a row extractor from an unscoped one.
    expect(configuration(space, { extract: () => "one" })).not.toBe(one)
  })

  it("reads the callback of a row extractor another installed copy made", () => {
    const space = workspace()
    // What rowExtractor in another copy of the package makes: the same
    // wrapper text, marked by registered symbols only.
    const copied = (callback: () => string): TableExtractor => {
      const extract = (() => callback()) as TableExtractor["extract"]
      Object.defineProperty(
        extract,
        Symbol.for("@cudoment/cudoc/row-extractor"),
        { value: true },
      )
      Object.defineProperty(
        extract,
        Symbol.for("@cudoment/cudoc/row-extractor-callback"),
        { value: callback },
      )
      return { extract }
    }
    expect(
      configuration(
        space,
        copied(() => "one"),
      ),
    ).not.toBe(
      configuration(
        space,
        copied(() => "two"),
      ),
    )
  })

  it("hashes a listed file's bytes, not the text they decode to", () => {
    const space = workspace()
    const extractor: TableExtractor = {
      sources: [space.helper],
      extract: () => "x",
    }
    // Two bytes UTF-8 decodes to the same replacement character.
    fs.writeFileSync(space.helper, Buffer.from([0x80]))
    const first = configuration(space, extractor)
    fs.writeFileSync(space.helper, Buffer.from([0x81]))
    expect(configuration(space, extractor)).not.toBe(first)
  })

  it("keeps an extractor with a version working whatever else it carries", () => {
    // A row extractor whose sources cannot even be read.
    const space = workspace()
    expect(() =>
      configuration(
        space,
        rowExtractor({
          version: "v1",
          get sources(): string[] {
            throw new Error("read")
          },
          extract: () => "x",
        }),
      ),
    ).not.toThrow()
    // `sources` as some other metadata, which a version makes unread.
    expect(() =>
      configuration(space, {
        version: "v1",
        sources: { owner: "team" } as never,
        extract: () => "x",
      }),
    ).not.toThrow()
    expect(() =>
      configuration(space, {
        sources: { owner: "team" } as never,
        extract: () => "x",
      }),
    ).toThrow(/sources, when given, to be a list of file paths/)
  })

  it("rejects a listed file that cannot be read, and a malformed extractor", () => {
    const space = workspace()
    expect(() =>
      configuration(space, {
        sources: [path.join(space.root, "missing.mjs")],
        extract: () => "x",
      }),
    ).toThrow(/extractor "x" lists the source file .*missing\.mjs/)
    expect(() =>
      configuration(space, { version: "", extract: () => "x" }),
    ).toThrow(/extractor "x" needs version, when given/)
    expect(() => configuration(space, {} as never)).toThrow(
      /extractor "x" needs an extract function/,
    )
  })
})
