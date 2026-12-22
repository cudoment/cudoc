/**
 * The content rules' cache: a document whose text and settings are unchanged
 * is not read again, and any change to either reads it anew.
 */

import { describe, it, expect, afterEach } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { buildDocuments } from "../src/node/library.js"
import { checkReferences, type CheckOptions } from "../src/node/check.js"
import { checkSources } from "../src/node/source-rules.js"
import { runCommand } from "../src/node/command.js"

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0))
    fs.rmSync(root, { recursive: true, force: true })
})

const workspace = (files: Record<string, string>) => {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-check-cache-")),
  )
  roots.push(root)
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, "docs", name)), {
      recursive: true,
    })
    fs.writeFileSync(path.join(root, "docs", name), text)
  }
  return root
}

/** A source rule that counts the documents it reads. */
const counting = () => {
  const read: string[] = []
  const rule = {
    name: "todo",
    source: (file: { sourcePath: string; text: string }) => {
      read.push(file.sourcePath)
      return file.text.includes("TODO") ? [{ message: "todo" }] : []
    },
  }
  return { read, rule }
}

describe("the source-stage cache", () => {
  const files = {
    "a.md": "# A\n\nTODO\n\n[x](https://bad.example)\n",
    "b.md": "# B\n\nDone.\n",
  }

  it("reads only what changed, and the same issues either way", () => {
    const root = workspace(files)
    const settings = { sourceRoot: path.join(root, "docs") }
    const cache = path.join(root, "check-cache.json")
    const { read, rule } = counting()
    const options: CheckOptions = {
      cache,
      forbiddenHosts: ["bad.example"],
      rules: [rule],
    }
    const first = checkSources(settings, options)
    expect(read).toEqual(["a.md", "b.md"])
    expect(fs.existsSync(cache)).toBe(true)
    const again = checkSources(settings, options)
    expect(read).toEqual(["a.md", "b.md"])
    expect(again).toEqual(first)
    // A severity is applied after the cache, so changing one reads nothing.
    expect(
      checkSources(settings, {
        ...options,
        severity: { "forbidden-host": "warning" },
      }).issues.map((issue) => issue.severity),
    ).toEqual(["warning", "error"])
    expect(read).toEqual(["a.md", "b.md"])
    // An edit reads that document again.
    fs.writeFileSync(path.join(root, "docs", "b.md"), "# B\n\nTODO too\n")
    expect(checkSources(settings, options).issues).toHaveLength(3)
    expect(read).toEqual(["a.md", "b.md", "b.md"])
  })

  it("reads everything again when an option or a rule changes", () => {
    const root = workspace(files)
    const settings = { sourceRoot: path.join(root, "docs") }
    const cache = path.join(root, "check-cache.json")
    const { read, rule } = counting()
    checkSources(settings, { cache, rules: [rule] })
    expect(read).toHaveLength(2)
    checkSources(settings, {
      cache,
      rules: [rule],
      forbiddenHosts: ["bad.example"],
    })
    expect(read).toHaveLength(4)
    // The same rule with another body is another rule.
    const changed = {
      name: "todo",
      source: (file: { sourcePath: string; text: string }) => {
        read.push(file.sourcePath)
        return file.text.includes("TODO") ? [{ message: "a todo" }] : []
      },
    }
    const issues = checkSources(settings, {
      cache,
      rules: [changed],
      forbiddenHosts: ["bad.example"],
    }).issues
    expect(read).toHaveLength(6)
    expect(issues.find((issue) => issue.code === "custom-rule")!.message).toBe(
      "a todo",
    )
    // So is the same body under another severity.
    checkSources(settings, {
      cache,
      rules: [{ ...changed, severity: "warning" }],
      forbiddenHosts: ["bad.example"],
    })
    expect(read).toHaveLength(8)
    // And other host settings, the options as they were.
    checkSources(
      { ...settings, syntax: { callout: "off" } },
      {
        cache,
        rules: [{ ...changed, severity: "warning" }],
        forbiddenHosts: ["bad.example"],
      },
    )
    expect(read).toHaveLength(10)
    // And another cacheKey, which a caller changes with what its rules
    // close over; the same key again reads nothing.
    const keyed = {
      cache,
      rules: [{ ...changed, severity: "warning" as const }],
      forbiddenHosts: ["bad.example"],
      cacheKey: "a",
    }
    checkSources({ ...settings, syntax: { callout: "off" } }, keyed)
    expect(read).toHaveLength(12)
    checkSources({ ...settings, syntax: { callout: "off" } }, keyed)
    expect(read).toHaveLength(12)
  })

  it("serves the files and the library alike, and keeps two settings", () => {
    const root = workspace(files)
    const settings = { sourceRoot: path.join(root, "docs") }
    const cache = path.join(root, "check-cache.json")
    const library = buildDocuments({
      ...settings,
      outDir: path.join(root, ".cudoc"),
    })
    const { read, rule } = counting()
    const options = { cache, rules: [rule] }
    // The same documents under the same settings are found once.
    checkSources(settings, options)
    checkReferences(library, options)
    expect(read).toHaveLength(2)
    // Two settings in turn, as a check of the files and of a library with
    // other options may be, do not undo each other.
    const off = { ...settings, syntax: { callout: "off" as const } }
    checkSources(off, options)
    expect(read).toHaveLength(4)
    checkSources(settings, options)
    checkSources(off, options)
    expect(read).toHaveLength(4)
    expect(JSON.parse(fs.readFileSync(cache, "utf8")).sets).toHaveLength(2)
    // A third pushes out the one used longest ago.
    checkSources({ ...settings, syntax: { link: "off" as const } }, options)
    checkSources(off, options)
    expect(read).toHaveLength(6)
    checkSources(settings, options)
    expect(read).toHaveLength(8)
  })

  it("reads everything again when the site's markdown-it changes", () => {
    const root = workspace(files)
    const settings = {
      sourceRoot: path.join(root, "docs"),
      host: "vitepress" as const,
    }
    const { read, rule } = counting()
    const options = { cache: path.join(root, "cache.json"), rules: [rule] }
    checkSources(settings, options)
    checkSources(settings, options)
    expect(read).toHaveLength(2)
    // A markdown-it installed beside the documents is the one read now,
    // and what the one before found, or a fallback without one, is not
    // what it finds.
    const own = path.join(root, "node_modules", "markdown-it")
    fs.mkdirSync(own, { recursive: true })
    fs.writeFileSync(
      path.join(own, "package.json"),
      '{"name":"markdown-it","version":"0.0.0","main":"index.js"}',
    )
    fs.writeFileSync(
      path.join(own, "index.js"),
      `module.exports = require(${JSON.stringify(require.resolve("markdown-it"))})\n`,
    )
    checkSources(settings, options)
    expect(read).toHaveLength(4)
    checkSources(settings, options)
    expect(read).toHaveLength(4)
  })

  it("keeps the two settings used last, not the two written first", () => {
    const root = workspace(files)
    const settings = { sourceRoot: path.join(root, "docs") }
    const { read, rule } = counting()
    const options = { cache: path.join(root, "recent.json"), rules: [rule] }
    const a = settings
    const b = { ...settings, syntax: { callout: "off" as const } }
    const c = { ...settings, syntax: { link: "off" as const } }
    checkSources(a, options)
    checkSources(b, options)
    // A again, found in the cache: it is now the one used last.
    checkSources(a, options)
    expect(read).toHaveLength(4)
    // C pushes out B, used longest ago, and A is still found.
    checkSources(c, options)
    checkSources(a, options)
    expect(read).toHaveLength(6)
  })

  it("starts over from another version's cache, and refuses a file it did not write or a cache that is no path", () => {
    const root = workspace(files)
    const settings = { sourceRoot: path.join(root, "docs") }
    const cache = path.join(root, "check-cache.json")
    fs.writeFileSync(
      cache,
      JSON.stringify({
        format: "cudoc-check-cache",
        version: "0.0.1",
        sets: [{ settings: "x", documents: {} }],
      }),
    )
    const { read, rule } = counting()
    checkSources(settings, { cache, rules: [rule] })
    expect(read).toHaveLength(2)
    expect(JSON.parse(fs.readFileSync(cache, "utf8")).sets).toHaveLength(1)
    expect(
      fs.readdirSync(root).filter((name) => name.endsWith(".tmp")),
    ).toEqual([])
    // A document, even one that looks like a cache, or any file that is
    // not a cache, is left as it is.
    const document = path.join(root, "docs", "a.md")
    const shaped = path.join(root, "docs", "c.md")
    fs.writeFileSync(shaped, '{"version":"1","sets":[]}')
    const other = path.join(root, "notes.txt")
    fs.writeFileSync(other, "not json")
    const lookalike = path.join(root, "lookalike.json")
    fs.writeFileSync(lookalike, '{"version":"1","sets":[]}')
    for (const [file, refusal] of [
      [document, /is a document's file/],
      [shaped, /is a document's file/],
      [other, /is a file the cache did not write/],
      [lookalike, /is a file the cache did not write/],
    ] as const) {
      const before = fs.readFileSync(file, "utf8")
      expect(() =>
        checkSources(settings, { cache: file, rules: [rule] }),
      ).toThrow(refusal)
      expect(fs.readFileSync(file, "utf8")).toBe(before)
    }
    expect(() =>
      checkSources(settings, { cache: path.join(root, "docs"), rules: [rule] }),
    ).toThrow(/cannot be read/)
    expect(() =>
      checkSources(settings, {
        cache: 1 as unknown as string,
        rules: [rule],
      }),
    ).toThrow(/cache must be the path of a file, or false/)
    expect(() =>
      checkSources(settings, {
        cache,
        cacheKey: 1 as unknown as string,
        rules: [rule],
      }),
    ).toThrow(/cacheKey must be a string/)
  })

  it("refuses a cacheKey that is no string from a configuration too", async () => {
    const root = workspace(files)
    const file = path.join(root, "cudoc.config.mjs")
    fs.writeFileSync(
      file,
      `export default { sourceRoot: ${JSON.stringify(path.join(root, "docs"))}, outDir: ${JSON.stringify(path.join(root, "library"))}, check: { forbiddenHosts: ["bad.example"], cacheKey: 42 } }\n`,
    )
    const errors: string[] = []
    const code = await runCommand(["check", "--config", file, "--source"], {
      out: () => {},
      error: (error) => errors.push(String(error)),
    })
    expect(code).toBe(1)
    expect(errors.join("\n")).toMatch(/cacheKey must be a string/)
    // Also where no cache is read: --fix, and a cache turned off.
    errors.length = 0
    expect(
      await runCommand(["check", "--config", file, "--source", "--fix"], {
        out: () => {},
        error: (error) => errors.push(String(error)),
      }),
    ).toBe(1)
    expect(errors.join("\n")).toMatch(/cacheKey must be a string/)
    expect(() =>
      checkSources(
        { sourceRoot: path.join(root, "docs") },
        { cache: false, cacheKey: 1 as unknown as string },
      ),
    ).toThrow(/cacheKey must be a string/)
  })

  it("keeps no finding that carries a fix, and takes no entry that holds one", () => {
    const root = workspace({ "a.md": "# A\n\nTODO\n" })
    const settings = { sourceRoot: path.join(root, "docs") }
    const cache = path.join(root, "check-cache.json")
    const read: string[] = []
    const rule = {
      name: "todo",
      source: (file: { sourcePath: string; text: string }) => {
        read.push(file.sourcePath)
        return [
          {
            message: "todo",
            position: {
              start: { line: 3, column: 1 },
              end: { line: 3, column: 5 },
            },
            fix: { text: "DONE" },
          },
        ]
      },
    }
    const options = { cache, rules: [rule] }
    expect(checkSources(settings, options).issues[0]!.fix).toBeDefined()
    checkSources(settings, options)
    // Read each time: the finding's fix is never taken from the file.
    expect(read).toHaveLength(2)
    const stored = JSON.parse(fs.readFileSync(cache, "utf8"))
    expect(stored.format).toBe("cudoc-check-cache")
    expect(Object.keys(stored.sets[0].documents)).toEqual([])
  })

  it("is kept beside the library by the command, unless turned off", async () => {
    const root = workspace(files)
    const outDir = path.join(root, "library")
    let written = 0
    // A new file each time: a module once imported is not read again.
    const config = (check: string) => {
      const file = path.join(root, `cudoc.config.${++written}.mjs`)
      fs.writeFileSync(
        file,
        `export default { sourceRoot: ${JSON.stringify(path.join(root, "docs"))}, outDir: ${JSON.stringify(outDir)}, check: ${check} }\n`,
      )
      return file
    }
    let out = ""
    const run = (argv: string[]) =>
      runCommand(argv, { out: (text) => (out += text), error: () => {} })
    expect(
      await run([
        "check",
        "--config",
        config('{ forbiddenHosts: ["bad.example"], cache: false }'),
        "--source",
      ]),
    ).toBe(1)
    expect(fs.existsSync(`${outDir}.check-cache.json`)).toBe(false)
    // The rule counts the documents it reads in a global, which the
    // configuration module shares with this test.
    const reads = "cudocCacheTestReads"
    const state = globalThis as unknown as Record<string, number>
    state[reads] = 0
    const file = config(
      `{ forbiddenHosts: ["bad.example"], rules: [{ name: "todo", source: (file) => (globalThis.${reads}++, file.text.includes("TODO") ? [{ message: "todo" }] : []) }] }`,
    )
    expect(await run(["check", "--config", file, "--source"])).toBe(1)
    expect(fs.existsSync(`${outDir}.check-cache.json`)).toBe(true)
    expect(state[reads]).toBe(2)
    // Collection replaces the library directory and leaves the cache be.
    expect(await run(["collect", "--config", file])).toBe(0)
    expect(fs.existsSync(`${outDir}.check-cache.json`)).toBe(true)
    // The library's check finds what the files' check kept: the rule's
    // finding is there and the rule read nothing.
    out = ""
    expect(await run(["check", "--config", file, "--format", "json"])).toBe(1)
    expect(state[reads]).toBe(2)
    expect(
      JSON.parse(out).issues.map((issue: { code: string }) => issue.code),
    ).toEqual(expect.arrayContaining(["custom-rule", "forbidden-host"]))
    delete state[reads]
  })

  it("reads everything again when the configuration file changes, for rules that close over it", async () => {
    const root = workspace(files)
    const outDir = path.join(root, "library")
    // The rule's source is the same text either way: only the constant it
    // closes over, in the configuration file, differs.
    const config = (name: string, word: string) => {
      const file = path.join(root, name)
      fs.writeFileSync(
        file,
        [
          `const word = ${JSON.stringify(word)}`,
          "const rule = (needle) => ({ name: 'word', source: (file) => file.text.includes(needle) ? [{ message: needle }] : [] })",
          `export default { sourceRoot: ${JSON.stringify(path.join(root, "docs"))}, outDir: ${JSON.stringify(outDir)}, check: { rules: [rule(word)] } }`,
          "",
        ].join("\n"),
      )
      return file
    }
    const found = async (file: string) => {
      let out = ""
      await runCommand(
        ["check", "--config", file, "--source", "--format", "json"],
        { out: (text) => (out += text), error: () => {} },
      )
      return JSON.parse(out).issues.map(
        (issue: { sourcePath: string; message: string }) =>
          `${issue.sourcePath}: ${issue.message}`,
      )
    }
    expect(await found(config("todo.mjs", "TODO"))).toEqual(["a.md: TODO"])
    expect(fs.existsSync(`${outDir}.check-cache.json`)).toBe(true)
    expect(await found(config("done.mjs", "Done"))).toEqual(["b.md: Done"])
  })
})
