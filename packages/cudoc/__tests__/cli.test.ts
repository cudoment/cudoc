/**
 * The `cudoc` command line: exit codes, output formats, and what each command
 * leaves on disk. `runCommand` is the whole binary but for the process
 * streams, so these run it directly with a config file of their own.
 */

import { describe, it, expect, afterEach, onTestFinished } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describeError, runCommand, USAGE } from "../src/node/command.js"
import { readPreparedEmbeds } from "../src/node/prepare-embeds.js"
import { compileFailure } from "../src/node/failures.js"
import { runDev, taskkillTree } from "../src/node/dev.js"
import { EventEmitter } from "node:events"
import { execFileSync, spawnSync } from "node:child_process"

const temporary: string[] = []
afterEach(() => {
  for (const dir of temporary.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

const project = (files: Record<string, string>, config: object = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-cli-"))
  temporary.push(root)
  const docs = path.join(root, "docs")
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(docs, name)), { recursive: true })
    fs.writeFileSync(path.join(docs, name), text)
  }
  const outDir = path.join(root, "library")
  const configFile = path.join(root, "cudoc.config.json")
  fs.writeFileSync(
    configFile,
    JSON.stringify({ sourceRoot: docs, outDir, ...config }),
  )
  return { root, docs, outDir, configFile }
}

const run = async (argv: string[]) => {
  const out: string[] = []
  const errors: unknown[] = []
  const code = await runCommand(argv, {
    out: (text) => out.push(text),
    error: (value) => errors.push(value),
  })
  return { code, out: out.join("\n"), errors: errors.map(String).join("\n") }
}

const SOURCES = {
  "a.md": "# A (#a)\n\n## Limits (#limits)\n\nSixty per minute.\n",
  "b.md": "# B (#b)\n\n```cudoc-embed\nsources: [a.md#limits]\n```\n",
}

describe("cudoc collect", () => {
  it("publishes the library and its prepared embeds", async () => {
    const { configFile, outDir, docs } = project(SOURCES)
    const result = await run(["collect", "--config", configFile])
    expect(result.code).toBe(0)
    expect(JSON.parse(result.out)).toEqual({ documentCount: 2, outDir })
    expect(() =>
      readPreparedEmbeds(
        outDir,
        "b",
        fs.readFileSync(path.join(docs, "b.md"), "utf8"),
      ),
    ).not.toThrow()
  })

  it("waits for another process that is writing the library", async () => {
    const { configFile, outDir } = project(SOURCES)
    fs.writeFileSync(`${outDir}.lock`, String(process.ppid))
    const collected = run(["collect", "--config", configFile])
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(fs.existsSync(outDir)).toBe(false)
    fs.rmSync(`${outDir}.lock`)
    expect((await collected).code).toBe(0)
    expect(fs.existsSync(path.join(outDir, "manifest.json"))).toBe(true)
  })

  it("keeps the previous output when an embed cannot resolve", async () => {
    const { configFile, outDir, docs } = project(SOURCES)
    await run(["collect", "--config", configFile])
    fs.writeFileSync(
      path.join(docs, "c.md"),
      "# C\n\n```cudoc-embed\nsources: [missing.md]\n```\n",
    )
    const result = await run(["collect", "--config", configFile])
    expect(result.code).toBe(1)
    expect(result.errors).toMatch(
      /cudoc: c\.md, embed 1: missing document missing\.md referenced from c/,
    )
    expect(() =>
      readPreparedEmbeds(
        outDir,
        "b",
        fs.readFileSync(path.join(docs, "b.md"), "utf8"),
      ),
    ).not.toThrow()
  })

  it("names every embed that cannot be prepared in one pass", async () => {
    // Nothing is published until every block resolves, so `check` never sees
    // these; collection itself has to report them all at once.
    const { configFile, outDir } = project({
      ...SOURCES,
      "c.md":
        "# C (#c)\n\n```cudoc-embed\nsources: [missing.md]\n```\n\n```cudoc-embed\nsources: [a.md#nope]\n```\n",
      "d.md": "# D (#d)\n\n```cudoc-embed\nsources: [gone.md]\n```\n",
    })
    const result = await run(["collect", "--config", configFile])
    expect(result.code).toBe(1)
    expect(result.errors).toContain("cudoc: 3 embeds could not be prepared:")
    expect(result.errors).toMatch(/ {2}c\.md, embed 1: .*missing\.md/)
    expect(result.errors).toMatch(/ {2}c\.md, embed 2: .*nope/)
    expect(result.errors).toMatch(/ {2}d\.md, embed 1: .*gone\.md/)
    expect(fs.existsSync(outDir)).toBe(false)
  })

  it("names a documents folder that does not exist, and what to do", async () => {
    // A site `cudoc init` has just set up may have no documents yet.
    const { configFile, docs, outDir } = project(SOURCES)
    fs.rmSync(docs, { recursive: true })
    // `cudoc dev` and `--watch` watch the folder before they collect, so
    // they check it first.
    for (const args of [
      ["collect", "--config", configFile],
      ["collect", "--watch", "--config", configFile],
      ["dev", "--config", configFile, "--", process.execPath, "-e", ""],
    ]) {
      const result = await run(args)
      expect(result.code).toBe(1)
      expect(result.errors).toMatch(
        /cudoc: no documents folder \/.*\/docs; create it and write the documents there, or point sourceRoot or roots at the folder that holds them$/,
      )
      expect(result.errors).not.toContain("    at ")
      expect(fs.existsSync(outDir)).toBe(false)
    }
  })
})

describe("cudoc check", () => {
  it("reads the collected library and leaves it, prepared embeds included, as it was", async () => {
    const { configFile, outDir } = project(SOURCES)
    await run(["collect", "--config", configFile])
    const before = fs.readdirSync(outDir).sort()
    const embeds = fs.readFileSync(path.join(outDir, "embeds.json"), "utf8")
    const result = await run(["check", "--config", configFile])
    expect(result.code).toBe(0)
    expect(result.out).toMatch(/no problems found/)
    expect(fs.readdirSync(outDir).sort()).toEqual(before)
    expect(fs.readFileSync(path.join(outDir, "embeds.json"), "utf8")).toBe(
      embeds,
    )
  })

  it("needs no compiler, so a host collector's library checks with a plain config", async () => {
    // A host that cudoc cannot compile by itself: collection would refuse
    // this config without its compiler, checking must not.
    const { configFile, root } = project(SOURCES, { host: "docusaurus" })
    const { collectDocuments } = await import("../src/node/watch.js")
    const { compileDocument } = await import("../src/markdown.js")
    await collectDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, "library"),
      host: "docusaurus",
      compiler: (source, { options }) => compileDocument(source, options),
      compilerId: "test-host",
    })
    const { loadLibrary } = await import("../src/node/library.js")
    expect(loadLibrary(path.join(root, "library")).options.host).toBe(
      "docusaurus",
    )
    const result = await run(["check", "--config", configFile])
    expect(result.errors).toBe("")
    expect(result.code).toBe(0)
  })

  it("exits 1 on an error, prints JSON on request, and fails on warnings under --strict", async () => {
    const { configFile } = project({
      "a.md": "# A (#a)\n\n## Overview\n\n## Overview\n\n[bad](./missing.md)\n",
      "b.md": "# B\n\n[second](./a.md#overview-1)\n",
    })
    await run(["collect", "--config", configFile])

    const text = await run(["check", "--config", configFile])
    expect(text.code).toBe(1)
    expect(text.out).toMatch(/missing-document/)

    const json = await run([
      "check",
      "--config",
      configFile,
      "--format",
      "json",
    ])
    const parsed = JSON.parse(json.out) as {
      issues: { code: string; severity: string }[]
    }
    expect(parsed.issues.map((issue) => issue.code).sort()).toEqual([
      "missing-document",
      "unstable-anchor-link",
    ])

    const { configFile: warningsOnly } = project({
      "a.md": "# A (#a)\n\n## Overview\n\n## Overview\n",
      "b.md": "# B\n\n[second](./a.md#overview-1)\n",
    })
    await run(["collect", "--config", warningsOnly])
    expect((await run(["check", "--config", warningsOnly])).code).toBe(0)
    expect(
      (await run(["check", "--config", warningsOnly, "--strict"])).code,
    ).toBe(1)
  })

  it("judges embed policies by what the collection's preparation took", async () => {
    // The host's MDX takes an HTML comment that the standalone compiler
    // refuses, so only the preparation knows the replaced copy's sources.
    const fence = (body: string) => "```cudoc-embed\n" + body + "\n```\n"
    const check = {
      severity: { "private-embed-source": "error" },
      embedSources: [{ sources: ["secret.mdx"] }],
    }
    const { configFile, docs, outDir } = project(
      {
        "secret.mdx": "# Secret (#secret)\n\nSECRET_BODY\n",
        "open.mdx": "# Open (#open)\n\nOPEN_BODY\n",
        "mid.mdx":
          "# Mid (#mid)\n\n<!-- for authors -->\n\n" +
          fence("sources: [open.mdx]"),
        "page.mdx":
          "# Page (#page)\n\n" +
          fence(
            'sources: [mid.mdx]\nreplace:\n  - find: "open.mdx"\n    replace: "secret.mdx"',
          ),
      },
      { host: "docusaurus", private: ["secret.mdx"], check },
    )
    const { collectDocuments } = await import("../src/node/watch.js")
    const { compileDocument } = await import("../src/markdown.js")
    await collectDocuments({
      sourceRoot: docs,
      outDir,
      host: "docusaurus",
      private: ["secret.mdx"],
      compiler: (source, { options }) =>
        compileDocument(source.replace(/<!--[\s\S]*?-->/g, ""), options),
      compilerId: "commenting-host",
    })
    const result = await run([
      "check",
      "--config",
      configFile,
      "--format",
      "json",
    ])
    expect(result.code).toBe(1)
    const issues = (
      JSON.parse(result.out) as {
        issues: {
          documentId: string
          code: string
          severity: string
          reference: string
        }[]
      }
    ).issues.map((issue) => [
      issue.documentId,
      issue.code,
      issue.severity,
      issue.reference,
    ])
    expect(issues).toEqual([
      ["page", "private-embed-source", "error", "secret.mdx"],
      ["page", "excluded-embed-source", "error", "secret.mdx"],
    ])
    // A preparation from an earlier layout asks for a new collection.
    const file = path.join(outDir, "embeds.json")
    fs.writeFileSync(
      file,
      JSON.stringify({
        ...JSON.parse(fs.readFileSync(file, "utf8")),
        schemaVersion: 2,
      }),
    )
    const stale = await run(["check", "--config", configFile])
    expect(stale.code).toBe(1)
    expect(stale.errors).toMatch(/stale prepared embeds; recollect documents/)
  })

  it("checks a table column with the extractor its configuration registers", async () => {
    // A stored library carries no functions, so collection passing is not
    // enough: the check resolves the table again and needs the extractor too.
    const { root, docs, outDir } = project({
      "a.md": "# A (#a)\n\n## Limits (#limits)\n\nSixty per minute.\n",
      "b.md":
        "# B (#b)\n\n```cudoc-embed\nsources: [a.md]\nselect:\n  depth: 2\nrender:\n  type: table\n  columns:\n    - { header: Word, value: { extractor: word } }\n```\n",
    })
    const configFile = path.join(root, "cudoc.config.mjs")
    fs.writeFileSync(
      configFile,
      `export default ${JSON.stringify({ sourceRoot: docs, outDir })
        .slice(0, -1)
        .concat(
          ', extractors: { word: { version: "1", extract: (row) => ({ text: row.section.title }) } } }',
        )}\n`,
    )
    expect((await run(["collect", "--config", configFile])).code).toBe(0)
    const result = await run(["check", "--config", configFile])
    expect(result.out).not.toMatch(/not registered/)
    expect(result.code).toBe(0)
  })

  it("narrows the output and the exit code to the files --only chooses", async () => {
    const { configFile, root } = project({
      "a.md": "# A (#a)\n\nSee [b](b.md#nowhere).\n",
      "b.md": "# B (#b)\n\nSee [a](a.md#a).\n",
    })
    // --only chooses only files inside the working directory.
    const cwd = process.cwd()
    process.chdir(fs.realpathSync(root))
    onTestFinished(() => process.chdir(cwd))
    expect((await run(["collect", "--config", configFile])).code).toBe(0)
    const all = await run(["check", "--config", configFile, "--format", "json"])
    expect(all.code).toBe(1)
    // b.md links into a.md, which resolves against the whole library, and
    // the error in a.md is not b.md's.
    const b = await run([
      "check",
      "--config",
      configFile,
      "--format",
      "json",
      "--only",
      "b.md",
    ])
    expect(b.code).toBe(0)
    expect(JSON.parse(b.out)).toEqual({ ...JSON.parse(all.out), issues: [] })
    const a = await run([
      "check",
      "--config",
      configFile,
      "--only",
      "nothing.md",
      "--only",
      "a.md",
    ])
    expect(a.code).toBe(1)
    expect(a.out).toContain("missing-anchor")
    expect(a.out.split("\n").at(-1)).toBe("1 error in 1 of 2 documents")
  })

  it("selects and names the files where check.sourceRoot says they are", async () => {
    // The check may read the files from another folder than the library
    // names; --only and the annotations go by the folder it read.
    const { configFile, docs, root } = project({
      "a.md": "# A (#a)\n\nSee [b](b.md#nowhere).\n",
      "b.md": "# B (#b)\n",
    })
    expect((await run(["collect", "--config", configFile])).code).toBe(0)
    // The working directory is the real path, which a temporary folder's
    // name may not be.
    const site = fs.realpathSync(root)
    const content = path.join(site, "content")
    fs.cpSync(docs, content, { recursive: true })
    const config = JSON.parse(fs.readFileSync(configFile, "utf8"))
    fs.writeFileSync(
      configFile,
      JSON.stringify({ ...config, check: { sourceRoot: content } }),
    )
    // --only takes a path from the working directory, the site's folder.
    const cwd = process.cwd()
    const saved = process.env.GITHUB_WORKSPACE
    delete process.env.GITHUB_WORKSPACE
    process.chdir(site)
    try {
      const result = await run([
        "check",
        "--config",
        configFile,
        "--format",
        "github",
        "--only",
        "content/a.md",
      ])
      expect(result.code).toBe(1)
      expect(result.out).toContain("file=content/a.md")
    } finally {
      process.chdir(cwd)
      if (saved !== undefined) process.env.GITHUB_WORKSPACE = saved
    }
  })

  it("writes GitHub annotations with --format github", async () => {
    const { configFile, root } = project({
      "a.md": "# A (#a)\n\nSee [b](b.md).\n",
    })
    await run(["collect", "--config", configFile])
    const saved = process.env.GITHUB_WORKSPACE
    process.env.GITHUB_WORKSPACE = root
    try {
      const result = await run([
        "check",
        "--config",
        configFile,
        "--format",
        "github",
      ])
      expect(result.code).toBe(1)
      expect(result.out.split("\n")[0]).toMatch(
        /^::error file=docs\/a\.md,line=3,col=9,endLine=3,endColumn=13,title=cudoc missing-document::no document or file for b\.md\. Did you mean: a\.md$/,
      )
    } finally {
      if (saved === undefined) delete process.env.GITHUB_WORKSPACE
      else process.env.GITHUB_WORKSPACE = saved
    }
  })

  it("prints the annotations docs/check.md shows for a guide with two broken links", async () => {
    const page = fs.readFileSync(
      path.join(import.meta.dirname, "../../../docs/check.md"),
      "utf8",
    )
    const from = page.indexOf(
      "```\n",
      page.indexOf("A guide with two broken links"),
    )
    const shown = page.slice(from + 4, page.indexOf("\n```", from + 4))
    const { configFile, root } = project({
      "guide.md":
        "# Guide (#guide)\n\nSee [limits](reference.md#limit) and [setup](setup.md).\n",
      "reference.md": "# Reference (#reference)\n\n## Limits (#limits)\n",
    })
    await run(["collect", "--config", configFile])
    const saved = process.env.GITHUB_WORKSPACE
    process.env.GITHUB_WORKSPACE = root
    try {
      const result = await run([
        "check",
        "--config",
        configFile,
        "--format",
        "github",
      ])
      expect(result.code).toBe(1)
      expect(result.out.trimEnd()).toBe(shown)
      // The Korean page shows the same run.
      const ko = fs.readFileSync(
        path.join(import.meta.dirname, "../../../docs/check.ko.md"),
        "utf8",
      )
      const koFrom = ko.indexOf(
        "```\n",
        ko.indexOf("깨진 링크가 두 개인 가이드"),
      )
      expect(ko.slice(koFrom + 4, ko.indexOf("\n```", koFrom + 4))).toBe(shown)
    } finally {
      if (saved === undefined) delete process.env.GITHUB_WORKSPACE
      else process.env.GITHUB_WORKSPACE = saved
    }
  })

  it("says to collect first when there is no library", async () => {
    const { configFile } = project(SOURCES)
    const result = await run(["check", "--config", configFile])
    expect(result.code).toBe(1)
    expect(result.errors).toMatch(/collect documents before checking them/)
  })
})

describe("cudoc dataset", () => {
  it("writes the dataset the config describes and prints its summary", async () => {
    const { root, configFile, outDir } = project(SOURCES)
    await run(["collect", "--config", configFile])
    const datasetConfig = path.join(root, "dataset.json")
    fs.writeFileSync(
      datasetConfig,
      JSON.stringify({
        inputDir: path.join(outDir, "documents"),
        outDir: path.join(root, "dataset"),
        library: outDir,
      }),
    )
    const result = await run(["dataset", "--config", datasetConfig])
    expect(result.code).toBe(0)
    expect(JSON.parse(result.out)).toMatchObject({ documentCount: 2 })
    expect(fs.existsSync(path.join(root, "dataset"))).toBe(true)
  })
})

describe("printed failures", () => {
  it("prints cudoc's own errors as they read and keeps the stack otherwise", () => {
    expect(describeError(new Error("cudoc: missing section: nope"))).toBe(
      "cudoc: missing section: nope",
    )
    expect(
      describeError(
        new AggregateError([], "cudoc: 2 embeds could not be prepared:"),
      ),
    ).toBe("cudoc: 2 embeds could not be prepared:")
    expect(describeError(new Error(USAGE))).toBe(USAGE)
    // A block's error names its resolver's; repeating it says nothing new.
    expect(
      describeError(
        new Error("cudoc: c.md, embed 1: missing document x", {
          cause: new Error("cudoc: missing document x"),
        }),
      ),
    ).toBe("cudoc: c.md, embed 1: missing document x")
    expect(
      describeError(
        new Error("cudoc: dataset projection failed for a.json", {
          cause: new Error("unsupported AST version", {
            cause: "missing cudocAstVersion",
          }),
        }),
      ),
    ).toBe(
      "cudoc: dataset projection failed for a.json\n  caused by: unsupported AST version\n  caused by: missing cudocAstVersion",
    )
    const fault = new TypeError("x is not a function")
    // One inside a compiler keeps its stack below the document it broke on.
    expect(
      describeError(
        new Error("cudoc: a.md: x is not a function", { cause: fault }),
      ),
    ).toBe(`cudoc: a.md: x is not a function\n  caused by: ${fault.stack}`)
    expect(describeError(fault)).toBe(fault)
    // One whose own coordinate the message repeats adds nothing either.
    const repeated = Object.assign(new Error("bad map at line 1, column 2:"), {
      linePos: [{ line: 1, col: 2 }],
    })
    expect(
      describeError(
        new Error(`cudoc: rule r: ${repeated.message}`, { cause: repeated }),
      ),
    ).toBe("cudoc: rule r: bad map at line 1, column 2:")
    // YAML's line counts from inside the front matter; only the file's shows.
    const yaml = Object.assign(
      new Error("Flow sequence is open at line 2, column 9:\n\ntags: [x\n"),
      { linePos: [{ line: 2, col: 9 }] },
    )
    expect(
      describeError(
        compileFailure(yaml, "a.md", "---\ntitle: A\ntags: [x\n---\n"),
      ),
    ).toBe(
      "cudoc: a.md:3:9: Flow sequence is open\n  caused by: Flow sequence is open:\n\ntags: [x\n",
    )
    expect(describeError("text")).toBe("text")
  })
})

describe("usage", () => {
  it("says that it ignores an option no command has", async () => {
    const { configFile } = project(SOURCES)
    await run(["collect", "--config", configFile])
    const result = await run(["check", "--config", configFile, "--strcit"])
    expect(result.code).toBe(0)
    expect(result.errors).toBe("cudoc: unknown option --strcit is ignored")
    // One another command has is known, and stays unread in silence.
    expect(
      (await run(["collect", "--config", configFile, "--strict"])).errors,
    ).toBe("")
  })

  it("says what is wrong with a configuration that exports nothing", async () => {
    const { root } = project(SOURCES)
    const file = path.join(root, "named.config.mjs")
    fs.writeFileSync(file, "export const config = {}\n")
    for (const command of ["collect", "check", "dataset"]) {
      const result = await run([command, "--config", file])
      expect(result.code).toBe(1)
      expect(result.errors).toBe(
        `Error: cudoc: ${file} has no default export object`,
      )
    }
  })

  it.each([
    [[]],
    [["publish", "--config", "x.json"]],
    [["check"]],
    [["check", "--config", "x.json", "--format", "yaml"]],
    // `dev` needs a command after `--`, and nothing else takes one.
    [["dev", "--config", "x.json"]],
    [["dev", "--config", "x.json", "--"]],
    [["collect", "--config", "x.json", "--", "next", "dev"]],
    // `--restart` belongs to dev.
    [["check", "--config", "x.json", "--restart"]],
    [["collect", "--config", "x.json", "--restart"]],
    // `--only` takes a pattern and, like `--format github`, belongs to check.
    [["check", "--config", "x.json", "--only"]],
    [["check", "--config", "x.json", "--only", "--strict"]],
    [["collect", "--config", "x.json", "--only", "a.md"]],
    [["collect", "--config", "x.json", "--format", "github"]],
  ])("rejects %j with the usage line", async (argv) => {
    const result = await run(argv)
    expect(result.code).toBe(1)
    expect(result.errors).toContain(USAGE)
  })
})

describe("cudoc dev", () => {
  /** A command that runs `script` in Node with the arguments after it. */
  const node = (script: string, ...args: string[]) => [
    process.execPath,
    "-e",
    script,
    ...args,
  ]
  const waitFor = async (check: () => boolean) => {
    for (let i = 0; i < 200 && !check(); i++)
      await new Promise((resolve) => setTimeout(resolve, 25))
    expect(check()).toBe(true)
  }

  it("checks each successful collection when opted in and reports when findings clear", async () => {
    const { configFile, docs, root } = project(
      { "a.md": "# A\n\n[missing](missing.md)\n\n[other](other.md)\n" },
      { check: { severity: { "missing-document": "warning" } } },
    )
    const ready = path.join(root, "ready")
    const stop = path.join(root, "stop")
    const out: string[] = []
    const errors: unknown[] = []
    const code = runCommand(
      [
        "dev",
        "--config",
        configFile,
        "--check",
        "--",
        ...node(
          `const fs = require("fs"); fs.writeFileSync(process.argv[1], ""); setInterval(() => fs.existsSync(process.argv[2]) && process.exit(0), 20)`,
          ready,
          stop,
        ),
      ],
      { out: (text) => out.push(text), error: (error) => errors.push(error) },
    )
    try {
      await waitFor(
        () =>
          fs.existsSync(ready) &&
          out.some((s) => s.includes("missing-document")),
      )
      expect(out.join("\n")).toMatch(/warning\s+missing-document/)
      fs.writeFileSync(
        path.join(docs, "a.md"),
        "# A\n\n[missing](missing.md)\n",
      )
      await waitFor(() =>
        out.some((s) =>
          s.includes("0 new, 1 resolved; errors: 0, warnings: 1"),
        ),
      )
      expect(out.filter((s) => s.includes("missing-document"))).toHaveLength(1)
      fs.writeFileSync(
        path.join(docs, "a.md"),
        "# A\n\nExtra text.\n\n[missing](missing.md)\n",
      )
      await waitFor(() =>
        out.some((s) =>
          s.includes("1 new, 1 resolved; errors: 0, warnings: 1"),
        ),
      )
      expect(out.filter((s) => s.includes("missing-document"))).toHaveLength(2)
      fs.writeFileSync(path.join(docs, "a.md"), "# A\n")
      await waitFor(() =>
        out.some((s) =>
          s.includes("0 new, 1 resolved; errors: 0, warnings: 0"),
        ),
      )
      expect(errors).toEqual([])
    } finally {
      fs.writeFileSync(stop, "")
      expect(await code).toBe(0)
    }
  })

  it("reports check errors without stopping the server", async () => {
    const { configFile, root } = project(
      { "a.md": "# A\n" },
      { check: { anchorPattern: "[" } },
    )
    const ready = path.join(root, "ready")
    const stop = path.join(root, "stop")
    const errors: unknown[] = []
    const code = runCommand(
      [
        "dev",
        "--config",
        configFile,
        "--check",
        "--",
        ...node(
          `const fs = require("fs"); fs.writeFileSync(process.argv[1], ""); setInterval(() => fs.existsSync(process.argv[2]) && process.exit(0), 20)`,
          ready,
          stop,
        ),
      ],
      { out: () => {}, error: (error) => errors.push(error) },
    )
    try {
      await waitFor(() => fs.existsSync(ready) && errors.length > 0)
    } finally {
      fs.writeFileSync(stop, "")
      expect(await code).toBe(0)
    }
  })

  it("restarts the command after each later successful pass and ends only when the command itself exits", async () => {
    const { configFile, docs, root } = project({ "a.md": "# A\n" })
    const starts = path.join(root, "starts")
    const stop = path.join(root, "stop")
    const out: string[] = []
    const errors: unknown[] = []
    // Each start appends its process id; the command lives until `stop`
    // exists, and exits 7 then. Stopped by a signal, it exits by itself.
    const code = runCommand(
      [
        "dev",
        "--config",
        configFile,
        "--restart",
        "--",
        ...node(
          `const fs = require("fs"); fs.appendFileSync(process.argv[1], process.pid + "\\n"); setInterval(() => fs.existsSync(process.argv[2]) && process.exit(7), 20)`,
          starts,
          stop,
        ),
      ],
      { out: (text) => out.push(text), error: (error) => errors.push(error) },
    )
    const started = () =>
      fs.existsSync(starts)
        ? fs.readFileSync(starts, "utf8").split("\n").filter(Boolean)
        : []
    const alive = (pid: number) => {
      try {
        process.kill(pid, 0)
        return true
      } catch {
        return false
      }
    }
    try {
      await waitFor(() => started().length === 1)
      const first = Number(started()[0])
      // The first pass starts the command and does not restart it.
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(started()).toHaveLength(1)

      fs.writeFileSync(path.join(docs, "a.md"), "# A\n\nChanged.\n")
      await waitFor(() => started().length === 2)
      // The earlier command is gone before the next one runs.
      expect(alive(first)).toBe(false)
      expect(
        out.some((line) => line.startsWith("cudoc dev: restarting ")),
      ).toBe(true)
      fs.writeFileSync(path.join(docs, "a.md"), "# A\n\nChanged again.\n")
      await waitFor(() => started().length === 3)
      expect(new Set(started()).size).toBe(3)
      expect(errors).toEqual([])
    } finally {
      fs.writeFileSync(stop, "")
      // The last command's own exit is the end, with its own code.
      expect(await code).toBe(7)
    }
  })

  it("passes a signal to a restarted command and ends with its exit", async () => {
    const { configFile, docs, root } = project({ "a.md": "# A\n" })
    const config = JSON.parse(fs.readFileSync(configFile, "utf8"))
    const starts = path.join(root, "starts")
    const signals = new EventEmitter()
    const code = runDev(
      config,
      node(
        `require("fs").appendFileSync(process.argv[1], "x"); setInterval(() => {}, 1000)`,
        starts,
      ),
      {
        restart: true,
        signals: signals as unknown as NodeJS.Process,
        onError: () => {},
      },
    )
    const count = () =>
      fs.existsSync(starts) ? fs.readFileSync(starts, "utf8").length : 0
    await waitFor(() => count() === 1)
    fs.writeFileSync(path.join(docs, "a.md"), "# A\n\nChanged.\n")
    await waitFor(() => count() === 2)
    signals.emit("SIGTERM")
    // The restarted command ends by the signal, and nothing starts again.
    expect(await code).toBe(143)
    expect(count()).toBe(2)
  })

  it.skipIf(process.platform === "win32")(
    "kills a process below the command that ignores SIGTERM before it starts the command again",
    async () => {
      const { configFile, docs, root } = project({ "a.md": "# A\n" })
      const config = JSON.parse(fs.readFileSync(configFile, "utf8"))
      const pids = path.join(root, "pids")
      const signals = new EventEmitter()
      // `sh` ends on SIGTERM; the server it started does not.
      const server = `process.on("SIGTERM", () => {}); require("fs").appendFileSync(${JSON.stringify(pids)}, process.pid + "\\n"); setInterval(() => {}, 1000)`
      const code = runDev(
        config,
        ["sh", "-c", `"${process.execPath}" -e '${server}' & wait`],
        {
          restart: true,
          stopGrace: 300,
          signals: signals as unknown as NodeJS.Process,
          onError: () => {},
        },
      )
      const started = () =>
        fs.existsSync(pids)
          ? fs
              .readFileSync(pids, "utf8")
              .split("\n")
              .filter(Boolean)
              .map(Number)
          : []
      const alive = (pid: number) => {
        try {
          process.kill(pid, 0)
          return true
        } catch {
          return false
        }
      }
      try {
        await waitFor(() => started().length === 1)
        // The command stays in this process's group, as the terminal's
        // foreground, so closing the terminal reaches it.
        const group = (pid: number) =>
          execFileSync("ps", ["-o", "pgid=", "-p", String(pid)], {
            encoding: "utf8",
          }).trim()
        expect(group(started()[0]!)).toBe(group(process.pid))
        fs.writeFileSync(path.join(docs, "a.md"), "# A\n\nChanged.\n")
        await waitFor(() => started().length === 2)
        expect(alive(started()[0]!)).toBe(false)
      } finally {
        for (const pid of started())
          try {
            process.kill(pid, "SIGKILL")
          } catch {
            // Gone.
          }
        signals.emit("SIGTERM")
        await code
      }
    },
  )

  it("stops the command and every process below it with taskkill on Windows", async () => {
    const { configFile, docs, root } = project({ "a.md": "# A\n" })
    const config = JSON.parse(fs.readFileSync(configFile, "utf8"))
    const starts = path.join(root, "starts")
    const signals = new EventEmitter()
    const calls: [string, readonly string[]][] = []
    // Stands in for taskkill: records the call and ends the process.
    const spawnSync = ((file: string, args: readonly string[]) => {
      calls.push([file, args])
      process.kill(Number(args.at(-1)), "SIGKILL")
      return { status: 0 }
    }) as unknown as typeof import("node:child_process").spawnSync
    const code = runDev(
      config,
      node(
        `require("fs").appendFileSync(process.argv[1], process.pid + "\\n"); setInterval(() => {}, 1000)`,
        starts,
      ),
      {
        restart: true,
        signals: signals as unknown as NodeJS.Process,
        onError: () => {},
        processes: { platform: "win32", spawnSync },
      },
    )
    const started = () =>
      fs.existsSync(starts)
        ? fs.readFileSync(starts, "utf8").split("\n").filter(Boolean)
        : []
    await waitFor(() => started().length === 1)
    fs.writeFileSync(path.join(docs, "a.md"), "# A\n\nChanged.\n")
    await waitFor(() => started().length === 2)
    expect(calls).toEqual([["taskkill", ["/T", "/F", "/PID", started()[0]]]])
    signals.emit("SIGTERM")
    expect(await code).toBe(143)
    // A taskkill that fails, the process already gone, says so.
    expect(
      taskkillTree(1, {
        platform: "win32",
        spawnSync: (() => ({
          status: 128,
        })) as unknown as typeof import("node:child_process").spawnSync,
      }),
    ).toBe(false)
  })

  /**
   * Runs a restartable command that records its pid, changes a document,
   * and returns what the run ended with, the pids started and the errors.
   */
  const failedRestart = async (processes: object) => {
    const { configFile, docs, root } = project({ "a.md": "# A\n" })
    const config = JSON.parse(fs.readFileSync(configFile, "utf8"))
    const starts = path.join(root, "starts")
    const errors: unknown[] = []
    const code = runDev(
      config,
      node(
        `require("fs").appendFileSync(process.argv[1], process.pid + "\\n"); setInterval(() => {}, 1000)`,
        starts,
      ),
      {
        restart: true,
        stopGrace: 200,
        signals: new EventEmitter() as unknown as NodeJS.Process,
        onError: (error) => errors.push(error),
        processes: processes as never,
      },
    )
    const started = () =>
      fs.existsSync(starts)
        ? fs.readFileSync(starts, "utf8").split("\n").filter(Boolean)
        : []
    await waitFor(() => started().length === 1)
    fs.writeFileSync(path.join(docs, "a.md"), "# A\n\nChanged.\n")
    const ended = await code
    const first = Number(started()[0])
    // The command it could not stop is killed by its handle on the way out.
    await waitFor(() => {
      try {
        process.kill(first, 0)
        return false
      } catch {
        return true
      }
    })
    return { ended, started: started(), errors: errors.map(String) }
  }

  it("fails the restart, starting nothing, when taskkill cannot stop the command on Windows", async () => {
    const calls: unknown[] = []
    const result = await failedRestart({
      platform: "win32",
      spawnSync: (file: string, args: string[], options: object) => {
        calls.push(options)
        return { status: null }
      },
    })
    expect(result.ended).toBe(1)
    expect(result.started).toHaveLength(1)
    expect(result.errors[0]).toMatch(/taskkill failed/)
    // taskkill gets the time a stop gets, and no longer.
    expect(calls).toEqual([expect.objectContaining({ timeout: 200 })])
  })

  it.skipIf(process.platform === "win32")(
    "fails the restart, starting nothing, when ps cannot list the command's processes",
    async () => {
      const result = await failedRestart({
        platform: process.platform,
        spawnSync: () => ({ status: 1 }),
        execFileSync: () => {
          throw new Error("no ps")
        },
      })
      expect(result.ended).toBe(1)
      expect(result.started).toHaveLength(1)
      expect(result.errors[0]).toMatch(/ps could not list/)
    },
  )

  it("passes on the terminal closing", async () => {
    const { configFile, root } = project(SOURCES)
    const config = JSON.parse(fs.readFileSync(configFile, "utf8"))
    const ready = path.join(root, "ready")
    const signals = new EventEmitter()
    const code = runDev(
      config,
      node(
        `process.on("SIGHUP", () => process.exit(3)); require("fs").writeFileSync(process.argv[1], ""); setInterval(() => {}, 1000)`,
        ready,
      ),
      { signals: signals as unknown as NodeJS.Process, onError: () => {} },
    )
    await waitFor(() => fs.existsSync(ready))
    expect(signals.listenerCount("SIGHUP")).toBe(1)
    signals.emit("SIGHUP")
    expect(await code).toBe(3)
    expect(signals.listenerCount("SIGHUP")).toBe(0)
  })

  it("does not restart without the flag", async () => {
    const { configFile, docs, root } = project({ "a.md": "# A\n" })
    const starts = path.join(root, "starts")
    const stop = path.join(root, "stop")
    const out: string[] = []
    const passes = () =>
      out.filter((line) => /^cudoc dev: \d+ documents/.test(line)).length
    const code = runCommand(
      [
        "dev",
        "--config",
        configFile,
        "--",
        ...node(
          `const fs = require("fs"); fs.appendFileSync(process.argv[1], "x"); setInterval(() => fs.existsSync(process.argv[2]) && process.exit(0), 20)`,
          starts,
          stop,
        ),
      ],
      { out: (text) => out.push(text), error: () => {} },
    )
    try {
      await waitFor(() => fs.existsSync(starts))
      await new Promise((resolve) => setTimeout(resolve, 300))
      const before = passes()
      expect(before).toBeGreaterThan(0)
      fs.writeFileSync(path.join(docs, "a.md"), "# A\n\nChanged.\n")
      // The change was collected, which with the flag would restart.
      await waitFor(() => passes() > before)
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(fs.readFileSync(starts, "utf8")).toBe("x")
    } finally {
      fs.writeFileSync(stop, "")
      expect(await code).toBe(0)
    }
  })

  it("starts the command once the library exists, hands it its arguments unread and exits with its code", async () => {
    const { configFile, outDir, root } = project(SOURCES)
    const seen = path.join(root, "seen.json")
    const result = await run([
      "dev",
      "--config",
      configFile,
      "--",
      ...node(
        `const fs = require("fs")
        fs.writeFileSync(process.argv[1], JSON.stringify({
          args: process.argv.slice(2),
          library: fs.existsSync(process.argv[2]),
        }))
        process.exit(3)`,
        seen,
        path.join(outDir, "manifest.json"),
        "--format",
        "yaml",
        "--config",
      ),
    ])
    expect(result.code).toBe(3)
    expect(result.out).toMatch(
      /^cudoc dev: 2 documents, 2 compiled, 0 reused, \d+ ms$/,
    )
    expect(JSON.parse(fs.readFileSync(seen, "utf8"))).toEqual({
      args: [
        path.join(outDir, "manifest.json"),
        "--format",
        "yaml",
        "--config",
      ],
      library: true,
    })
  })

  it("starts nothing and fails when the first collection fails", async () => {
    const { configFile, root } = project({
      "b.md": "# B\n\n```cudoc-embed\nsources: [missing.md]\n```\n",
    })
    const started = path.join(root, "started")
    const result = await run([
      "dev",
      "--config",
      configFile,
      "--",
      ...node(`require("fs").writeFileSync(process.argv[1], "")`, started),
    ])
    expect(result.code).toBe(1)
    expect(result.errors).toContain("missing.md")
    expect(fs.existsSync(started)).toBe(false)
  })

  it("starts nothing when the first collection fails, even if a change queued another that succeeds", async () => {
    const { configFile, docs, root } = project({
      "b.md": "# B\n\n```cudoc-embed\nsources: [missing.md]\n```\n",
    })
    const config = JSON.parse(fs.readFileSync(configFile, "utf8"))
    const started = path.join(root, "started")
    const errors: unknown[] = []
    const { compileDocument } = await import("../src/markdown.js")
    let fixed = false
    const code = await runDev(
      {
        ...config,
        // The first compile fixes the document and waits past the debounce,
        // so the change queues a pass behind the first, which still fails.
        // Should the watch event come late, this is the plain first-failure
        // case above, which passes the same way.
        compiler: async (source: string, { options }: { options: object }) => {
          if (!fixed) {
            fixed = true
            await new Promise((resolve) => setTimeout(resolve, 200))
            fs.writeFileSync(path.join(docs, "b.md"), "# B\n")
            await new Promise((resolve) => setTimeout(resolve, 600))
          }
          return compileDocument(source, options)
        },
        compilerId: "test-slow",
      },
      node(`require("fs").writeFileSync(process.argv[1], "")`, started),
      { onError: (error) => errors.push(error) },
    )
    expect(code).toBe(1)
    expect(errors.length).toBeGreaterThan(0)
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(fs.existsSync(started)).toBe(false)
  })

  it("does not collect again for the check cache it writes under a source root", async () => {
    const { configFile, docs, root } = project({ "a.md": "# A\n\nTODO\n" })
    const config = JSON.parse(fs.readFileSync(configFile, "utf8"))
    const ready = path.join(root, "ready")
    const stop = path.join(root, "stop")
    let passes = 0
    let checks = 0
    const code = runDev(
      config,
      node(
        `const fs = require("fs")
        fs.writeFileSync(process.argv[1], "")
        setInterval(() => fs.existsSync(process.argv[2]) && process.exit(0), 20)`,
        ready,
        stop,
      ),
      {
        onPass: () => passes++,
        onError: () => {},
        check: {
          // A finding with a fix, which the cache never keeps, so each
          // check writes the file again.
          options: {
            cache: path.join(docs, "check-cache.json"),
            rules: [
              {
                name: "todo",
                source: (file) =>
                  file.text.includes("TODO")
                    ? [
                        {
                          message: "todo",
                          position: {
                            start: { line: 3, column: 1 },
                            end: { line: 3, column: 5 },
                          },
                          fix: { text: "DONE" },
                        },
                      ]
                    : [],
              },
            ],
          },
          onResult: () => checks++,
        },
      },
    )
    try {
      await waitFor(() => fs.existsSync(ready) && checks > 0)
      // A late event for the files written before the watch began may
      // start one more pass; the cache's own writes start none.
      await new Promise((resolve) => setTimeout(resolve, 1000))
      const settled = passes
      await new Promise((resolve) => setTimeout(resolve, 1500))
      expect(settled).toBeLessThanOrEqual(2)
      expect(passes).toBe(settled)
    } finally {
      fs.writeFileSync(stop, "")
      expect(await code).toBe(0)
    }
  })

  it("keeps the command running on the last good library when a later pass fails", async () => {
    const { configFile, docs, root } = project(SOURCES)
    const config = JSON.parse(fs.readFileSync(configFile, "utf8"))
    const ready = path.join(root, "ready")
    const stop = path.join(root, "stop")
    const errors: unknown[] = []
    const passes: number[] = []
    const code = runDev(
      config,
      node(
        `const fs = require("fs")
        fs.writeFileSync(process.argv[1], "")
        setInterval(() => fs.existsSync(process.argv[2]) && process.exit(0), 20)`,
        ready,
        stop,
      ),
      {
        onPass: (pass) => passes.push(pass.documentCount),
        onError: (error) => errors.push(error),
      },
    )
    await waitFor(() => fs.existsSync(ready))
    const manifest = path.join(config.outDir, "manifest.json")
    const published = fs.readFileSync(manifest, "utf8")
    fs.writeFileSync(
      path.join(docs, "b.md"),
      "# B\n\n```cudoc-embed\nsources: [a.md#gone]\n```\n",
    )
    await waitFor(() => errors.length > 0)
    // The failed pass left the last good library as it was, and stopped
    // nothing: the command is still waiting.
    expect(fs.readFileSync(manifest, "utf8")).toBe(published)
    expect(passes.length).toBeGreaterThan(0)
    expect(passes.every((count) => count === 2)).toBe(true)
    expect(fs.existsSync(stop)).toBe(false)
    fs.writeFileSync(stop, "")
    expect(await code).toBe(0)
  })

  it("passes SIGINT and SIGTERM on to the command and stops listening when it exits", async () => {
    const { configFile, root } = project(SOURCES)
    const config = JSON.parse(fs.readFileSync(configFile, "utf8"))
    const ready = path.join(root, "ready")
    const got = path.join(root, "got")
    const signals = new EventEmitter()
    const code = runDev(
      config,
      node(
        `const fs = require("fs")
        const got = []
        for (const signal of ["SIGINT", "SIGTERM"])
          process.on(signal, () => {
            got.push(signal)
            fs.writeFileSync(process.argv[2], got.join(" "))
            if (signal === "SIGTERM") process.exit(7)
          })
        fs.writeFileSync(process.argv[1], "")
        setInterval(() => {}, 1000)`,
        ready,
        got,
      ),
      { signals: signals as unknown as NodeJS.Process, onError: () => {} },
    )
    await waitFor(() => fs.existsSync(ready))
    expect(signals.listenerCount("SIGINT")).toBe(1)
    signals.emit("SIGINT")
    await waitFor(() => fs.existsSync(got))
    signals.emit("SIGTERM")
    expect(await code).toBe(7)
    expect(fs.readFileSync(got, "utf8")).toBe("SIGINT SIGTERM")
    expect(signals.listenerCount("SIGINT")).toBe(0)
    expect(signals.listenerCount("SIGTERM")).toBe(0)
  })

  /** A `ps` without the `lstart` column, as BusyBox has. */
  const busybox = {
    platform: process.platform,
    spawnSync,
    execFileSync: (file: string, args: string[]) => {
      if (args.some((arg) => arg.includes("lstart")))
        throw new Error("ps: bad -o argument 'lstart'")
      return execFileSync(file, args, { encoding: "utf8" })
    },
  }

  it.skipIf(process.platform === "win32")(
    "fails the restart, starting nothing, with a ps that cannot say when a process started",
    async () => {
      const result = await failedRestart(busybox)
      expect(result.ended).toBe(1)
      expect(result.started).toHaveLength(1)
      expect(result.errors[0]).toMatch(/ps could not list/)
    },
  )

  for (const [name, processes] of [
    ["", undefined],
    [" with a ps that cannot say when a process started", busybox],
  ] as const)
    it.skipIf(process.platform === "win32")(
      `passes a signal on to the processes the command started too, which a shell does not${name}`,
      async () => {
        const { configFile, root } = project(SOURCES)
        const config = JSON.parse(fs.readFileSync(configFile, "utf8"))
        const pidFile = path.join(root, "server.pid")
        const signals = new EventEmitter()
        // `sh` waits on a server it started and passes no signal on to it.
        const server = `require("fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000)`
        const code = runDev(
          config,
          ["sh", "-c", `"${process.execPath}" -e '${server}' & wait`],
          {
            signals: signals as unknown as NodeJS.Process,
            onError: () => {},
            ...(processes ? { processes } : {}),
          },
        )
        await waitFor(() => fs.existsSync(pidFile))
        const pid = Number(fs.readFileSync(pidFile, "utf8"))
        signals.emit("SIGTERM")
        await code
        const alive = () => {
          try {
            process.kill(pid, 0)
            return true
          } catch {
            return false
          }
        }
        await waitFor(() => !alive())
      },
    )
})

describe("configuration files", () => {
  it("checks with the library alone when no root is configured", async () => {
    const { root, outDir, configFile } = project(SOURCES)
    await run(["collect", "--config", configFile])
    const alone = path.join(root, "check.json")
    fs.writeFileSync(alone, JSON.stringify({ outDir }))
    const result = await run(["check", "--config", alone])
    expect(result.errors).toBe("")
    expect(result.code).toBe(0)
    expect(result.out).toMatch(/^checked \d+ references in 2 documents/)
    // A fix, a pattern and an annotation name a file, which only a root finds.
    for (const flags of [
      ["--fix"],
      ["--only", "docs/a.md"],
      ["--format", "github"],
    ]) {
      const refused = await run(["check", "--config", alone, ...flags])
      expect(refused.code).toBe(1)
      expect(refused.errors).toContain(
        "sourceRoot or a non-empty roots list is required",
      )
    }
  })

  it("reads JSON that starts with a byte order mark", async () => {
    const { configFile } = project(SOURCES)
    fs.writeFileSync(configFile, `\uFEFF${fs.readFileSync(configFile, "utf8")}`)
    expect((await run(["collect", "--config", configFile])).code).toBe(0)
  })

  it.each(["json", "mjs"])("names a missing .%s file", async (extension) => {
    const file = path.join(os.tmpdir(), `cudoc-none.${extension}`)
    expect((await run(["collect", "--config", file])).errors).toBe(
      `Error: cudoc: no configuration file at ${file}`,
    )
  })

  it("finds dataset documents whose file names are decomposed", async () => {
    const { root, outDir, configFile } = project({
      [`${"가이드".normalize("NFD")}.md`]: "# G\n",
    })
    await run(["collect", "--config", configFile])
    const dataset = path.join(root, "dataset.json")
    fs.writeFileSync(
      dataset,
      JSON.stringify({
        inputDir: path.join(outDir, "documents"),
        outDir: path.join(root, "dataset"),
        documents: ["가이드"],
        scopes: ["가이드"],
        requireVersion: false,
      }),
    )
    const result = await run(["dataset", "--config", dataset])
    expect(result.errors).toBe("")
    expect(result.code).toBe(0)
  })
})
