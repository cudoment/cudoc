/**
 * Fixes: the edit a finding carries when the right text is known, written by
 * `cudoc check --fix` and offered by the language server as a quick fix.
 */

import { describe, it, expect, afterEach, onTestFinished } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { PassThrough } from "node:stream"
import { pathToFileURL } from "node:url"
import { buildDocuments } from "../src/node/library.js"
import { checkReferences, type CheckOptions } from "../src/node/check.js"
import { checkSources } from "../src/node/source-rules.js"
import { applyFixes } from "../src/node/fix.js"
import { runCommand } from "../src/node/command.js"
import { serveLanguageServer } from "../src/node/lsp.js"

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0))
    fs.rmSync(root, { recursive: true, force: true })
})

const workspace = (files: Record<string, string>) => {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-check-fix-")),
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

/** A rule that replaces every `colour` with `color`. */
const spelling: CheckOptions["rules"] = [
  {
    name: "spelling",
    source: (file) =>
      [...file.visibleText.matchAll(/colour/g)].map((match) => {
        const before = file.visibleText.slice(0, match.index)
        const line = before.split("\n").length
        const column = match.index - before.lastIndexOf("\n")
        return {
          message: "spell it color",
          reference: "colour",
          position: {
            start: { line, column },
            end: { line, column: column + 6 },
          },
          fix: { text: "color" },
        }
      }),
  },
]

describe("a finding's fix", () => {
  it("replaces the finding's own range when a rule gives no range", () => {
    const root = workspace({ "a.md": "# T\n\nThe colour.\n" })
    const [issue] = checkSources(
      { sourceRoot: path.join(root, "docs") },
      { rules: spelling },
    ).issues
    expect(issue!.fix).toEqual({
      text: "color",
      range: { start: { line: 3, column: 5 }, end: { line: 3, column: 11 } },
    })
  })

  it("is never offered for an image outside the required prefix", () => {
    // Where an address is written, decoded or escaped, is not certain
    // enough to edit, so the finding stands without a fix.
    const text = [
      "# T",
      "",
      "![a](/img/a.png) and ![example `](/img/b.png)`](/img/b.png)",
      "",
      '<img src="/img/c.png"> <img src="/&#46;&#46;/d.png">',
      "",
      "![e][e]",
      "",
      "[e]: /img/e.png",
      "",
    ].join("\n")
    const root = workspace({ "a.md": text })
    const settings = { sourceRoot: path.join(root, "docs") }
    const issues = checkSources(settings, {
      requiredAssetPrefix: "/public/",
    }).issues
    expect(issues.map((issue) => issue.code)).toEqual(
      Array.from({ length: 5 }, () => "missing-asset-prefix"),
    )
    expect(issues.map((issue) => issue.fix)).toEqual(
      Array.from({ length: 5 }, () => undefined),
    )
    const library = buildDocuments({
      ...settings,
      outDir: path.join(root, ".cudoc"),
    })
    expect(
      checkReferences(library, { requiredAssetPrefix: "/public" })
        .issues.filter((issue) => issue.code === "missing-asset-prefix")
        .map((issue) => issue.fix),
    ).toEqual(Array.from({ length: 5 }, () => undefined))
  })

  it("is known for a callout type spelled in another case under { exact }", () => {
    const root = workspace({
      "a.md":
        "# T\n\n> [!note] x\n\n> [!NOTES] y\n\n> ## [!note] A quoted heading\n",
    })
    const issues = checkSources(
      { sourceRoot: path.join(root, "docs") },
      { allowedCallouts: { exact: ["NOTE"] } },
    ).issues
    expect(issues.map((issue) => [issue.reference, issue.fix])).toEqual([
      [
        "note",
        {
          text: "NOTE",
          range: {
            start: { line: 3, column: 5 },
            end: { line: 3, column: 9 },
          },
        },
      ],
      ["NOTES", undefined],
    ])
    // The fix respells the type and leaves a callout the check allows.
    const file = path.join(root, "docs", "a.md")
    applyFixes(issues, () => file)
    // A quoted heading is no callout, and is left as written.
    expect(fs.readFileSync(file, "utf8")).toBe(
      "# T\n\n> [!NOTE] x\n\n> [!NOTES] y\n\n> ## [!note] A quoted heading\n",
    )
    expect(
      checkSources(
        { sourceRoot: path.join(root, "docs") },
        { allowedCallouts: { exact: ["NOTE"] } },
      ).issues.map((issue) => issue.reference),
    ).toEqual(["NOTES"])
  })

  it("leaves a host's own directive or container unfixed, which knows its names in one case", () => {
    const root = workspace({
      "a.md": "# T\n\n:::note Take care\nx\n:::\n",
      "b.md": "# T\n\n::: danger\nx\n:::\n",
    })
    const issues = (host: string, allowed: string[], name: string) =>
      checkSources(
        {
          sourceRoot: path.join(root, "docs"),
          host,
          syntax: { callout: "host" },
        } as never,
        { allowedCallouts: { exact: allowed } },
      )
        .issues.filter((issue) => issue.sourcePath === name)
        .map((issue) => [issue.reference, issue.fix])
    expect(issues("docusaurus", ["NOTE"], "a.md")).toEqual([
      ["note", undefined],
    ])
    expect(issues("vitepress", ["DANGER"], "b.md")).toEqual([
      ["danger", undefined],
    ])
  })

  it("needs a document for a library rule's fix", () => {
    const root = workspace({ "a.md": "# T\n" })
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
    })
    expect(() =>
      checkReferences(library, {
        rules: [
          {
            name: "file",
            library: () => [
              { message: "m", sourcePath: "x.md", fix: { text: "y" } },
            ],
          },
        ],
      }),
    ).toThrow(/a fix needs a documentId/)
  })

  it("needs a range or a position for a fix", () => {
    const root = workspace({ "a.md": "# T\n" })
    const settings = { sourceRoot: path.join(root, "docs") }
    // Placed nowhere, it would land at the start of the file on every run.
    const fix = { text: "y" }
    expect(() =>
      checkSources(settings, {
        rules: [{ name: "file", source: () => [{ message: "m", fix }] }],
      }),
    ).toThrow(/rule "file" returned a finding with a fix that has no range/)
    const library = buildDocuments({
      ...settings,
      outDir: path.join(root, ".cudoc"),
    })
    expect(() =>
      checkReferences(library, {
        rules: [
          {
            name: "whole",
            library: () => [{ message: "m", documentId: "a", fix }],
          },
        ],
      }),
    ).toThrow(/rule "whole" returned a finding with a fix that has no range/)
    // Either place will do.
    const at = { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } }
    for (const finding of [
      { message: "m", fix: { ...fix, range: at } },
      { message: "m", position: at, fix },
    ])
      expect(
        checkSources(settings, {
          cache: false,
          rules: [{ name: "file", source: () => [finding] }],
        }).issues[0]!.fix,
      ).toEqual({ text: "y", range: at })
  })
})

describe("applying fixes", () => {
  it("writes each fix, the same one once, and leaves an overlapping one", () => {
    const root = workspace({ "a.md": "one two three\n" })
    const file = path.join(root, "docs", "a.md")
    const issue = (column: number, length: number, text: string) => ({
      code: "custom-rule" as const,
      severity: "error" as const,
      documentId: "a",
      sourcePath: "a.md",
      message: "m",
      reference: "",
      fix: {
        text,
        range: {
          start: { line: 1, column },
          end: { line: 1, column: column + length },
        },
      },
    })
    const applied = applyFixes(
      [
        issue(5, 3, "2"),
        issue(1, 3, "1"),
        issue(1, 3, "1"),
        issue(6, 4, "x"),
        issue(14, 0, "!"),
        issue(40, 0, "?"),
      ],
      () => file,
    )
    expect(fs.readFileSync(file, "utf8")).toBe("1 2 three!\n")
    expect(applied.fixed).toHaveLength(4)
    expect(applied.skipped.map((entry) => entry.reason).sort()).toEqual([
      "another fix changes the same text; run the check again",
      "its range is not in the file",
    ])
    expect(applied.files).toEqual([file])
    // Insertions at one place: the same text once, another text not at all.
    fs.writeFileSync(file, "ab\n")
    const inserted = applyFixes(
      [issue(2, 0, "A"), issue(2, 0, "B"), issue(2, 0, "A")],
      () => file,
    )
    expect(fs.readFileSync(file, "utf8")).toBe("aAb\n")
    expect(inserted.fixed.map((entry) => entry.fix!.text)).toEqual(["A", "A"])
    expect(inserted.skipped.map((entry) => entry.reason)).toEqual([
      "another fix changes the same text; run the check again",
    ])
  })
})

describe("cudoc check --fix", () => {
  const configWith = (root: string, check: string) => {
    const file = path.join(root, "cudoc.config.mjs")
    fs.writeFileSync(
      file,
      `export default { sourceRoot: ${JSON.stringify(path.join(root, "docs"))}, outDir: ${JSON.stringify(path.join(root, "library"))}, check: ${check} }\n`,
    )
    return file
  }
  const run = async (argv: string[]) => {
    const out: string[] = []
    const errors: string[] = []
    const code = await runCommand(argv, {
      out: (text) => out.push(text),
      error: (value) => errors.push(String(value)),
    })
    return { code, out: out.join("\n"), errors: errors.join("\n") }
  }
  const check = `{ requiredAssetPrefix: "/public/", forbiddenHosts: ["bad.example"], rules: [{ name: "spelling", source: (f) => [...f.visibleText.matchAll(/colour/g)].map((m) => { const before = f.visibleText.slice(0, m.index); const line = before.split("\\n").length; const column = m.index - before.lastIndexOf("\\n"); return { message: "color", position: { start: { line, column }, end: { line, column: column + 6 } }, fix: { text: "color" } } }) }] }`

  it("writes the fixes into the files and reports what it changed and what is left", async () => {
    const root = workspace({
      "a.md":
        "# A\n\n![x](/img/x.png) in colour\n\n[bad](https://bad.example)\n",
      "b.md": "# B\n\nNothing to fix.\n",
    })
    const config = configWith(root, check)
    const result = await run(["check", "--config", config, "--source", "--fix"])
    expect(fs.readFileSync(path.join(root, "docs", "a.md"), "utf8")).toBe(
      "# A\n\n![x](/img/x.png) in color\n\n[bad](https://bad.example)\n",
    )
    expect(result.out).toContain("fixed 1 issue in 1 file")
    expect(result.out).toMatch(/docs\/a\.md:3:\d+ +custom-rule \(spelling\)/)
    expect(result.out).toContain('"color"')
    // What has no fix is reported as before, and fails the check.
    // A report row is location, severity and code; the fixed one is gone.
    expect(result.out).toMatch(/^\s+3:1\s+error\s+missing-asset-prefix/m)
    expect(result.out).toMatch(/^\s+5:1\s+error\s+forbidden-host/m)
    expect(result.out).not.toMatch(
      /^\s+\d+:\d+\s+(?:error|warning)\s+custom-rule/m,
    )
    expect(result.code).toBe(1)
    // Nothing is left to fix the second time.
    const again = await run([
      "check",
      "--config",
      config,
      "--source",
      "--fix",
      "--format",
      "json",
    ])
    const json = JSON.parse(again.out)
    expect(json.fixed).toEqual([])
    expect(json.notFixed).toEqual([])
    expect(json.issues.map((issue: { code: string }) => issue.code)).toEqual([
      "missing-asset-prefix",
      "forbidden-host",
    ])
  })

  it("leaves a file that changed since collection for the next collection", async () => {
    const root = workspace({ "a.md": "# A\n\nThe colour.\n" })
    const config = configWith(root, check)
    expect((await run(["collect", "--config", config])).code).toBe(0)
    fs.writeFileSync(path.join(root, "docs", "a.md"), "# A\n\nEdited colour.\n")
    const result = await run(["check", "--config", config, "--fix"])
    expect(result.out).toContain("fixed 0 issues in 0 files")
    expect(result.out).toContain(
      "not fixed, the file changed since it was collected; collect again",
    )
    expect(fs.readFileSync(path.join(root, "docs", "a.md"), "utf8")).toBe(
      "# A\n\nEdited colour.\n",
    )
    // The JSON result names the fix left and why, as the text does.
    const json = JSON.parse(
      (await run(["check", "--config", config, "--fix", "--format", "json"]))
        .out,
    )
    expect(json.fixed).toEqual([])
    expect(json.notFixed).toEqual([
      {
        issue: expect.objectContaining({
          code: "custom-rule",
          fix: expect.objectContaining({ text: "color" }),
        }),
        reason: "the file changed since it was collected; collect again",
      },
    ])
    expect(json.issues).toEqual([json.notFixed[0].issue])
    expect(json.recollect).toBe(false)
    // Collected again, the fix lands, and the library no longer holds the
    // text the file has: the report says to collect before building.
    expect((await run(["collect", "--config", config])).code).toBe(0)
    const fixed = await run(["check", "--config", config, "--fix"])
    expect(fixed.code).toBe(0)
    expect(fs.readFileSync(path.join(root, "docs", "a.md"), "utf8")).toBe(
      "# A\n\nEdited color.\n",
    )
    expect(fixed.out.split("\n").at(-1)).toBe(
      "cudoc check --fix: the fixed files differ from the collected library; collect again before building",
    )
    expect(result.out).not.toMatch(/collect again before building/)
  })

  it("says to collect again in JSON, and gives the fix summary beside GitHub annotations", async () => {
    const root = workspace({ "a.md": "# A\n\nThe colour.\n" })
    const config = configWith(root, check)
    expect((await run(["collect", "--config", config])).code).toBe(0)
    const json = JSON.parse(
      (await run(["check", "--config", config, "--fix", "--format", "json"]))
        .out,
    )
    expect(json.fixed).toHaveLength(1)
    expect(json.recollect).toBe(true)
    fs.writeFileSync(path.join(root, "docs", "a.md"), "# A\n\nThe colour.\n")
    expect((await run(["collect", "--config", config])).code).toBe(0)
    fs.writeFileSync(path.join(root, "docs", "a.md"), "# A\n\nA colour.\n")
    const github = await run([
      "check",
      "--config",
      config,
      "--fix",
      "--format",
      "github",
    ])
    // The annotations stay alone on stdout; the summary goes to stderr.
    expect(github.out).toMatch(/^::error /)
    expect(github.out).not.toContain("fixed 0 issues")
    expect(github.errors).toContain("fixed 0 issues in 0 files")
    expect(github.errors).toContain(
      "not fixed, the file changed since it was collected; collect again",
    )
    // Under --source the files are what was read: nothing to collect.
    const source = JSON.parse(
      (
        await run([
          "check",
          "--config",
          config,
          "--source",
          "--fix",
          "--format",
          "json",
        ])
      ).out,
    )
    expect(source.fixed).toHaveLength(1)
    expect(source.recollect).toBe(false)
  })

  it("finds the fixes again rather than taking them from the cache", async () => {
    const root = workspace({
      "a.md": "# A\n\nThe colour.\n",
      "c.md": "# C\n\n[bad](https://bad.example)\n",
    })
    // The rule finds nothing until the test turns it on, past the cache:
    // only a check that reads again sees it.
    const state = globalThis as unknown as Record<string, boolean>
    state.cudocFixTestOn = false
    onTestFinished(() => {
      delete state.cudocFixTestOn
    })
    const config = configWith(
      root,
      `{ forbiddenHosts: ["bad.example"], rules: [{ name: "spelling", source: (f) => !globalThis.cudocFixTestOn ? [] : [...f.text.matchAll(/colour/g)].map((m) => { const before = f.text.slice(0, m.index); const line = before.split("\\n").length; const column = m.index - before.lastIndexOf("\\n"); return { message: "color", position: { start: { line, column }, end: { line, column: column + 6 } }, fix: { text: "color" } } }) }] }`,
    )
    const json = async (argv: string[]) =>
      JSON.parse(
        (await run([...argv, "--config", config, "--format", "json"])).out,
      )
    expect(
      (await json(["check", "--source"])).issues.map(
        (issue: { code: string }) => issue.code,
      ),
    ).toEqual(["forbidden-host"])
    state.cudocFixTestOn = true
    // The cache still answers a check; --fix reads every document again.
    expect((await json(["check", "--source"])).issues).toHaveLength(1)
    // c.md's entry, same document and path, given a fix of its own.
    const cacheFile = path.join(root, "library.check-cache.json")
    const cache = JSON.parse(fs.readFileSync(cacheFile, "utf8"))
    for (const set of cache.sets)
      for (const issues of Object.values(set.documents) as {
        documentId: string
        fix?: unknown
      }[][])
        for (const issue of issues)
          if (issue.documentId === "c")
            issue.fix = {
              text: "XXXXX",
              range: {
                start: { line: 1, column: 1 },
                end: { line: 1, column: 4 },
              },
            }
    fs.writeFileSync(cacheFile, JSON.stringify(cache))
    // A check does not take that entry either.
    expect(
      (await json(["check", "--source"])).issues.map(
        (issue: { fix?: { text: string } }) => issue.fix?.text,
      ),
    ).not.toContain("XXXXX")
    fs.writeFileSync(cacheFile, JSON.stringify(cache))
    const fixed = await json(["check", "--source", "--fix"])
    expect(fixed.fixed).toHaveLength(1)
    expect(fs.readFileSync(path.join(root, "docs", "a.md"), "utf8")).toBe(
      "# A\n\nThe color.\n",
    )
    expect(fs.readFileSync(path.join(root, "docs", "c.md"), "utf8")).toBe(
      "# C\n\n[bad](https://bad.example)\n",
    )
  })

  it("writes only a document the configuration lists, and never through a link", async () => {
    const root = workspace({ "a.md": "The colour.\n" })
    const docs = path.join(root, "docs")
    // A file that is no document, with the same text, which a manifest
    // edited to name it would otherwise send the fix to.
    fs.writeFileSync(path.join(docs, "settings.json"), "The colour.\n")
    const config = configWith(root, check)
    expect((await run(["collect", "--config", config])).code).toBe(0)
    const manifestFile = path.join(root, "library", "manifest.json")
    const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"))
    manifest.documents[0].sourcePath = "settings.json"
    fs.writeFileSync(manifestFile, JSON.stringify(manifest))
    await run(["check", "--config", config, "--fix"])
    expect(fs.readFileSync(path.join(docs, "settings.json"), "utf8")).toBe(
      "The colour.\n",
    )
    // A document that is a hard link to a file elsewhere; collection
    // refuses a symbolic one, and applyFixes skips both.
    const linked = workspace({})
    const outside = path.join(linked, "outside.md")
    const shared = path.join(linked, "shared.md")
    fs.writeFileSync(outside, "The colour.\n")
    fs.writeFileSync(shared, "The colour.\n")
    fs.mkdirSync(path.join(linked, "docs"))
    fs.linkSync(shared, path.join(linked, "docs", "hard.md"))
    const result = await run([
      "check",
      "--config",
      configWith(linked, check),
      "--source",
      "--fix",
    ])
    expect(result.out).toContain("fixed 0 issues in 0 files")
    expect(result.out).toContain("not fixed, the file is a link")
    expect(fs.readFileSync(shared, "utf8")).toBe("The colour.\n")
    const soft = path.join(linked, "soft.md")
    fs.symlinkSync(outside, soft)
    const applied = applyFixes(
      [
        {
          code: "custom-rule",
          severity: "error",
          documentId: "soft",
          sourcePath: "soft.md",
          message: "m",
          reference: "",
          fix: {
            text: "color",
            range: {
              start: { line: 1, column: 5 },
              end: { line: 1, column: 11 },
            },
          },
        },
      ],
      () => soft,
    )
    expect(applied.skipped.map((entry) => entry.reason)).toEqual([
      "the file is a link, which a fix does not write through",
    ])
    expect(fs.readFileSync(outside, "utf8")).toBe("The colour.\n")
  })

  it("leaves a file that changed while --source read the others", async () => {
    const root = workspace({
      "a.md": "# A\n\nThe colour.\n",
      "b.md": "# B\n\nThe colour.\n",
    })
    const a = path.join(root, "docs", "a.md")
    // Reading b.md, after a.md, edits a.md, as an editor may meanwhile.
    const config = configWith(
      root,
      `{ cache: false, rules: [{ name: "spelling", source: (f) => { if (f.id === "b") globalThis.cudocFixTestEdit(); return [...f.text.matchAll(/colour/g)].map((m) => { const before = f.text.slice(0, m.index); const line = before.split("\\n").length; const column = m.index - before.lastIndexOf("\\n"); return { message: "color", position: { start: { line, column }, end: { line, column: column + 6 } }, fix: { text: "color" } } }) } }] }`,
    )
    const state = globalThis as unknown as Record<string, () => void>
    state.cudocFixTestEdit = () =>
      fs.writeFileSync(a, "# A\n\nNow: the colour.\n")
    onTestFinished(() => {
      delete state.cudocFixTestEdit
    })
    const result = await run(["check", "--config", config, "--source", "--fix"])
    expect(result.out).toContain("fixed 1 issue in 1 file")
    expect(fs.readFileSync(a, "utf8")).toBe("# A\n\nNow: the colour.\n")
    expect(fs.readFileSync(path.join(root, "docs", "b.md"), "utf8")).toBe(
      "# B\n\nThe color.\n",
    )
  })

  it("says when --source has no rule to run", async () => {
    const root = workspace({ "a.md": "# A\n" })
    const result = await run([
      "check",
      "--config",
      configWith(root, "{}"),
      "--source",
    ])
    expect(result.code).toBe(0)
    expect(result.out).toMatch(
      /^cudoc check --source: check sets no content rule and no source rule, so nothing was checked\n/,
    )
  })

  it("is for check alone", async () => {
    const root = workspace({ "a.md": "# A\n" })
    const config = configWith(root, "{}")
    const result = await run(["collect", "--config", config, "--fix"])
    expect(result.code).toBe(1)
    expect(result.errors).toMatch(/Usage:/)
  })
})

describe("the language server", () => {
  it("offers a finding's fix as the preferred quick fix", async () => {
    const root = workspace({ "a.md": "# A\n\nThe colour.\n" })
    const docs = path.join(root, "docs")
    const uri = pathToFileURL(path.join(docs, "a.md")).href
    const input = new PassThrough()
    const output = new PassThrough()
    const messages: {
      method?: string
      id?: number
      params?: any
      result?: any
    }[] = []
    let buffer = ""
    output.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8")
      for (;;) {
        const match = buffer.match(/^Content-Length: (\d+)\r\n\r\n/)
        if (!match) return
        const rest = Buffer.from(buffer.slice(match[0].length))
        if (rest.length < Number(match[1])) return
        messages.push(
          JSON.parse(rest.subarray(0, Number(match[1])).toString("utf8")),
        )
        buffer = rest.subarray(Number(match[1])).toString("utf8")
      }
    })
    const served = serveLanguageServer(
      {
        sourceRoot: docs,
        outDir: path.join(root, ".cudoc"),
        check: { rules: spelling },
      },
      { input, output },
    )
    const send = (message: object) => {
      const body = JSON.stringify({ jsonrpc: "2.0", ...message })
      input.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
    }
    const waitFor = async (test: () => boolean) => {
      for (let i = 0; i < 400 && !test(); i++)
        await new Promise((resolve) => setTimeout(resolve, 25))
      expect(test()).toBe(true)
    }
    const diagnostics = () =>
      messages
        .filter(
          (m) =>
            m.method === "textDocument/publishDiagnostics" &&
            m.params.uri === uri,
        )
        .at(-1)?.params.diagnostics
    try {
      send({ id: 1, method: "initialize", params: {} })
      send({ method: "initialized" })
      await waitFor(() => diagnostics()?.length === 1)
      const [diagnostic] = diagnostics()
      const ask = (id: number) =>
        send({
          id,
          method: "textDocument/codeAction",
          params: {
            textDocument: { uri },
            range: diagnostic.range,
            context: { diagnostics: [diagnostic] },
          },
        })
      ask(2)
      await waitFor(() => messages.some((m) => m.id === 2))
      expect(messages.find((m) => m.id === 2)!.result).toEqual([
        {
          title: "Fix: replace with color",
          kind: "quickfix",
          diagnostics: [diagnostic],
          isPreferred: true,
          edit: {
            changes: {
              [uri]: [
                {
                  range: {
                    start: { line: 2, character: 4 },
                    end: { line: 2, character: 10 },
                  },
                  newText: "color",
                },
              ],
            },
          },
        },
      ])
      // An edit not saved yet moves the text the fix was found in.
      send({
        method: "textDocument/didOpen",
        params: { textDocument: { uri, text: "# A\n\nThe colour.\n" } },
      })
      send({
        method: "textDocument/didChange",
        params: {
          textDocument: { uri },
          contentChanges: [{ text: "# A\n\nNew: the colour.\n" }],
        },
      })
      ask(3)
      await waitFor(() => messages.some((m) => m.id === 3))
      expect(messages.find((m) => m.id === 3)!.result).toEqual([])
    } finally {
      send({ id: 9, method: "shutdown" })
      send({ method: "exit" })
      await served
    }
  })
})

describe("the language server's fixes after a failed collection", () => {
  it("offers a kept library finding's fix only while the file holds the text it was found in", async () => {
    const root = workspace({ "a.md": "# A\n\nThe colour.\n" })
    const docs = path.join(root, "docs")
    const uri = pathToFileURL(path.join(docs, "a.md")).href
    const input = new PassThrough()
    const output = new PassThrough()
    const messages: {
      method?: string
      id?: number
      params?: any
      result?: any
    }[] = []
    let buffer = ""
    output.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8")
      for (;;) {
        const match = buffer.match(/^Content-Length: (\d+)\r\n\r\n/)
        if (!match) return
        const rest = Buffer.from(buffer.slice(match[0].length))
        if (rest.length < Number(match[1])) return
        messages.push(
          JSON.parse(rest.subarray(0, Number(match[1])).toString("utf8")),
        )
        buffer = rest.subarray(Number(match[1])).toString("utf8")
      }
    })
    // A library rule: its findings stay while collection fails.
    const served = serveLanguageServer(
      {
        sourceRoot: docs,
        outDir: path.join(root, ".cudoc"),
        check: {
          rules: [
            {
              name: "spelling",
              library: (library) =>
                library.documents.flatMap((doc) => {
                  const text = doc.source?.text ?? ""
                  const at = text.indexOf("colour")
                  if (at < 0) return []
                  const before = text.slice(0, at)
                  const line = before.split("\n").length
                  const column = at - before.lastIndexOf("\n")
                  return [
                    {
                      message: "spell it color",
                      documentId: doc.id,
                      position: {
                        start: { line, column },
                        end: { line, column: column + 6 },
                      },
                      fix: { text: "color" },
                    },
                  ]
                }),
            },
          ],
        },
      },
      { input, output },
    )
    const send = (message: object) => {
      const body = JSON.stringify({ jsonrpc: "2.0", ...message })
      input.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
    }
    const waitFor = async (test: () => boolean) => {
      for (let i = 0; i < 400 && !test(); i++)
        await new Promise((resolve) => setTimeout(resolve, 25))
      expect(test()).toBe(true)
    }
    const diagnostics = () =>
      messages
        .filter(
          (m) =>
            m.method === "textDocument/publishDiagnostics" &&
            m.params.uri === uri,
        )
        .at(-1)?.params.diagnostics
    const titles = async (id: number) => {
      const [diagnostic] = diagnostics()
      send({
        id,
        method: "textDocument/codeAction",
        params: {
          textDocument: { uri },
          range: diagnostic.range,
          context: { diagnostics: [diagnostic] },
        },
      })
      await waitFor(() => messages.some((m) => m.id === id))
      return (
        messages.find((m) => m.id === id)!.result as { title: string }[]
      ).map((action) => action.title)
    }
    try {
      send({ id: 1, method: "initialize", params: {} })
      send({ method: "initialized" })
      await waitFor(() => diagnostics()?.length === 1)
      expect(await titles(2)).toEqual(["Fix: replace with color"])
      // The file changes and another stops collection: the finding stays,
      // but its fix was found in text the file no longer holds.
      fs.writeFileSync(path.join(docs, "a.md"), "# A\n\nA colour.\n")
      fs.writeFileSync(path.join(docs, "b.md"), "---\ntitle: [unclosed\n---\n")
      const failed = messages.length
      send({
        method: "textDocument/didSave",
        params: { textDocument: { uri } },
      })
      await waitFor(() =>
        messages
          .slice(failed)
          .some((m) => m.method === "window/logMessage" && m.params.type === 1),
      )
      expect(diagnostics()).toHaveLength(1)
      expect(await titles(3)).toEqual([])
    } finally {
      send({ id: 9, method: "shutdown" })
      send({ method: "exit" })
      await served
    }
  })
})

describe("the language server's callout actions", () => {
  it("offers a case respelling in a [!type] marker only, not in a host's directive", async () => {
    const root = workspace({
      "a.md": "# A\n\n:::note Take care\nx\n:::\n\n> [!note] Also\n> y\n",
    })
    const docs = path.join(root, "docs")
    const uri = pathToFileURL(path.join(docs, "a.md")).href
    const input = new PassThrough()
    const output = new PassThrough()
    const messages: {
      method?: string
      id?: number
      params?: any
      result?: any
    }[] = []
    let buffer = ""
    output.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8")
      for (;;) {
        const match = buffer.match(/^Content-Length: (\d+)\r\n\r\n/)
        if (!match) return
        const rest = Buffer.from(buffer.slice(match[0].length))
        if (rest.length < Number(match[1])) return
        messages.push(
          JSON.parse(rest.subarray(0, Number(match[1])).toString("utf8")),
        )
        buffer = rest.subarray(Number(match[1])).toString("utf8")
      }
    })
    const served = serveLanguageServer(
      {
        sourceRoot: docs,
        outDir: path.join(root, ".cudoc"),
        host: "docusaurus",
        syntax: { callout: "both" },
        check: { allowedCallouts: { exact: ["NOTE"] } },
      } as never,
      { input, output },
    )
    const send = (message: object) => {
      const body = JSON.stringify({ jsonrpc: "2.0", ...message })
      input.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
    }
    const waitFor = async (test: () => boolean) => {
      for (let i = 0; i < 400 && !test(); i++)
        await new Promise((resolve) => setTimeout(resolve, 25))
      expect(test()).toBe(true)
    }
    const diagnostics = () =>
      messages
        .filter(
          (m) =>
            m.method === "textDocument/publishDiagnostics" &&
            m.params.uri === uri,
        )
        .at(-1)?.params.diagnostics
    try {
      send({ id: 1, method: "initialize", params: {} })
      send({ method: "initialized" })
      await waitFor(() => diagnostics()?.length === 2)
      const titles: string[][] = []
      for (const [index, diagnostic] of (
        diagnostics() as { range: unknown }[]
      ).entries()) {
        const id = 10 + index
        send({
          id,
          method: "textDocument/codeAction",
          params: {
            textDocument: { uri },
            range: diagnostic.range,
            context: { diagnostics: [diagnostic] },
          },
        })
        await waitFor(() => messages.some((m) => m.id === id))
        titles.push(
          (
            messages.find((m) => m.id === id)!.result as { title: string }[]
          ).map((action) => action.title),
        )
      }
      // The directive keeps its name; the marker gets the respelling.
      expect(titles).toEqual([[], ["Fix: replace with NOTE"]])
    } finally {
      send({ id: 99, method: "shutdown" })
      send({ method: "exit" })
      await served
    }
  })
})
