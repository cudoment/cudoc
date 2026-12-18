/** Named embed presets: merging, replacing keys whole, validation and staleness. */

import { afterEach, describe, expect, it } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { buildDocuments, loadLibrary } from "../src/node/library.js"
import { checkReferences } from "../src/node/check.js"
import {
  prepareEmbeds,
  readPreparedEmbeds,
} from "../src/node/prepare-embeds.js"
import {
  parseEmbedSpec,
  resolveEmbed,
  type EmbedPresets,
} from "../src/node/resolve-embed.js"
import { nodeText } from "../src/document.js"
import { runCommand } from "../src/node/command.js"
import type { DocumentNode } from "../src/document.js"

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

const API = [
  "# API (#api)",
  "",
  "## Charge (#charge)",
  "",
  "Creates a charge.",
  "",
  "## Refund (#refund)",
  "",
  "Refunds a charge.",
  "",
].join("\n")

const PRESETS: EmbedPresets = {
  list: {
    sources: ["api.md"],
    select: { depth: 2 },
    render: { type: "table", columns: [{ header: "Name", value: "title" }] },
  },
}

const workspace = (guide: string) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-preset-"))
  dirs.push(root)
  const docs = path.join(root, "docs")
  fs.mkdirSync(docs)
  fs.writeFileSync(path.join(docs, "api.md"), API)
  fs.writeFileSync(path.join(docs, "guide.md"), guide)
  return { root, docs, outDir: path.join(root, "out") }
}

const GUIDE = "# Guide\n\n```cudoc-embed\npreset: list\n```\n"

const cells = (tree: DocumentNode, type: string) => {
  const found: string[] = []
  const walk = (node: DocumentNode) => {
    if (node.type === type) found.push(nodeText(node))
    node.children?.forEach(walk)
  }
  walk(tree)
  return found
}

describe("embed presets", () => {
  it("merges a preset into the fence: the fence's keys replace the preset's whole", () => {
    expect(parseEmbedSpec("preset: list", PRESETS)).toEqual(PRESETS.list)
    expect(
      parseEmbedSpec("preset: list\nselect: { depth: 3 }", PRESETS),
    ).toEqual({ ...PRESETS.list, select: { depth: 3 } })
    // `render` is replaced as a whole: the preset's columns do not survive.
    expect(
      parseEmbedSpec("preset: list\nrender: { type: table }", PRESETS).render,
    ).toEqual({ type: "table" })
    expect(
      parseEmbedSpec("preset: list\nsources: [other.md]", PRESETS).sources,
    ).toEqual(["other.md"])
    // The preset is copied, never shared with the spec it produced.
    const spec = parseEmbedSpec("preset: list", PRESETS)
    spec.select!.depth = 9
    expect(PRESETS.list!.select).toEqual({ depth: 2 })
  })

  it("rejects an unknown preset, a malformed name and a fence that still lacks sources", () => {
    expect(() => parseEmbedSpec("preset: nope", PRESETS)).toThrow(
      'cudoc: unknown embed preset "nope". Known presets: list',
    )
    expect(() => parseEmbedSpec("preset: nope")).toThrow(
      "No embedPresets are configured",
    )
    expect(() => parseEmbedSpec("preset: [a]", PRESETS)).toThrow(
      /preset must be the name/,
    )
    expect(() => parseEmbedSpec("preset: bare", { bare: {} })).toThrow(
      /sources must be a non-empty string array/,
    )
    // The prototype's own names are not presets.
    expect(() => parseEmbedSpec("preset: toString", PRESETS)).toThrow(
      /unknown embed preset/,
    )
  })

  it("resolves a preset fence to what the written-out fence resolves to", () => {
    const { docs, outDir } = workspace(GUIDE)
    const library = buildDocuments({
      sourceRoot: docs,
      outDir,
      embedPresets: PRESETS,
    })
    const written =
      "sources: [api.md]\nselect: { depth: 2 }\nrender:\n  type: table\n  columns:\n    - { header: Name, value: title }\n"
    const viaPreset = resolveEmbed(
      library,
      parseEmbedSpec("preset: list", library.embedPresets),
      { documentId: "guide", prefix: "e" },
    )
    const direct = resolveEmbed(library, parseEmbedSpec(written), {
      documentId: "guide",
      prefix: "e",
    })
    expect(JSON.stringify(viaPreset)).toBe(JSON.stringify(direct))
    expect(cells(viaPreset as never, "tableCell")).toEqual([
      "Name",
      "Charge",
      "Refund",
    ])
    // A spec given to resolveEmbed in code names a preset the same way.
    const given = resolveEmbed(
      library,
      { preset: "list" },
      {
        documentId: "guide",
        prefix: "e",
      },
    )
    expect(JSON.stringify(given)).toBe(JSON.stringify(direct))
  })

  it("prepares and checks preset fences, and reports an unknown one as an invalid embed", async () => {
    const { docs, outDir } = workspace(GUIDE)
    const library = buildDocuments({
      sourceRoot: docs,
      outDir,
      embedPresets: PRESETS,
    })
    const prepared = await prepareEmbeds(library, outDir)
    expect(Object.keys(prepared.blocks)).toHaveLength(1)
    expect(checkReferences(library).issues).toEqual([])

    const bad = workspace("# Guide\n\n```cudoc-embed\npreset: nope\n```\n")
    const broken = buildDocuments({
      sourceRoot: bad.docs,
      outDir: bad.outDir,
      embedPresets: PRESETS,
    })
    const issues = checkReferences(broken).issues
    expect(issues.map((issue) => issue.code)).toEqual(["invalid-embed-spec"])
    expect(issues[0]!.message).toContain('unknown embed preset "nope"')
  })

  it("enters the configuration hash: changing a preset marks prepared embeds stale", async () => {
    const { docs, outDir } = workspace(GUIDE)
    const collect = (presets: EmbedPresets) =>
      buildDocuments({ sourceRoot: docs, outDir, embedPresets: presets })
    const first = collect(PRESETS)
    const prepared = await prepareEmbeds(first, outDir)
    const guide = fs.readFileSync(path.join(docs, "guide.md"), "utf8")
    expect(() => readPreparedEmbeds(outDir, "guide", guide)).not.toThrow()

    // The same presets, with their keys written in another order, are the same.
    const reordered = collect({
      list: {
        render: {
          columns: [{ value: "title", header: "Name" }],
          type: "table",
        },
        select: { depth: 2 },
        sources: ["api.md"],
      },
    })
    expect(reordered.configuration).toBe(first.configuration)

    const changed = collect({
      list: { ...PRESETS.list, select: { depth: 3 } },
    })
    expect(changed.configuration).not.toBe(first.configuration)
    expect(collect({}).configuration).not.toBe(first.configuration)
    // The preparation made under the old presets no longer matches.
    fs.writeFileSync(path.join(outDir, "embeds.json"), JSON.stringify(prepared))
    expect(() => readPreparedEmbeds(outDir, "guide", guide)).toThrow(
      /stale prepared embeds/,
    )
  })

  it("is stored with the library, so a loaded library resolves a preset fence", () => {
    const { docs, outDir } = workspace(GUIDE)
    buildDocuments({ sourceRoot: docs, outDir, embedPresets: PRESETS })
    const loaded = loadLibrary(outDir)
    expect(loaded.embedPresets).toEqual(PRESETS)
    expect(checkReferences(loaded).issues).toEqual([])
  })

  it("is checked by the presets the library was collected with, not a configuration changed since", async () => {
    const { root, docs, outDir } = workspace(GUIDE)
    const config = (name: string, presets: EmbedPresets) => {
      const file = path.join(root, name)
      fs.writeFileSync(
        file,
        `export default ${JSON.stringify({ sourceRoot: docs, outDir, embedPresets: presets })}\n`,
      )
      return file
    }
    const run = async (argv: string[]) => {
      let out = ""
      const code = await runCommand(argv, {
        out: (text) => (out += text),
        error: () => {},
      })
      return { code, out }
    }
    const collected = config("collected.mjs", PRESETS)
    expect((await run(["collect", "--config", collected])).code).toBe(0)
    // The preset is changed and nothing collected again: what the site
    // publishes is still the collected embed, which is what is checked.
    const changed = config("changed.mjs", {
      list: { ...PRESETS.list, sources: ["missing.md"] },
    })
    const checked = await run([
      "check",
      "--config",
      changed,
      "--format",
      "json",
    ])
    expect(JSON.parse(checked.out).issues).toEqual([])
    expect(checked.code).toBe(0)
  })

  it("validates the presets when they are registered", () => {
    const { docs, outDir } = workspace(GUIDE)
    const build = (embedPresets: unknown) =>
      buildDocuments({ sourceRoot: docs, outDir, embedPresets } as never)
    expect(() => build([])).toThrow(/embedPresets must map names/)
    expect(() => build({ a: "x" })).toThrow(/preset "a" must be a mapping/)
    expect(() => build({ a: { colums: [] } })).toThrow(
      /preset "a": unknown key "colums"/,
    )
    expect(() => build({ a: { select: { depht: 2 } } })).toThrow(
      /preset "a" is not valid: unknown selection "depht"/,
    )
    expect(() =>
      build({ a: { render: { type: "tree" }, select: { depth: 1 } } }),
    ).toThrow(/preset "a" is not valid: select does not apply to a tree/)
  })
})
