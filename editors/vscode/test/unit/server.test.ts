/**
 * Finding the configuration, the workspace's `@cudoment/cudoc` and the
 * configuration's compiler, as the extension does before it starts a
 * client. Runs in plain Node.js: `npm run test:unit`.
 */

import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import os from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { pathToFileURL } from "node:url"
import {
  compareVersions,
  findConfig,
  MINIMUM_VERSION,
  probeConfig,
  resolveServer,
  startsWithoutCompiler,
} from "../../src/server"

const extensionRoot = path.resolve(__dirname, "../../..")
const repository = path.resolve(extensionRoot, "../..")
const strict = Boolean(process.env.CUDOC_STRICT)

const made: string[] = []
after(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true })
})

/** A folder holding the given files, as path: text. */
const folder = (files: Record<string, string>) => {
  const dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-vscode-")),
  )
  made.push(dir)
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), text)
  }
  return dir
}

/** An installed `@cudoment/cudoc` of the given version. */
const installed = (version: string, bin: unknown = { cudoc: "cli.js" }) => ({
  "node_modules/@cudoment/cudoc/package.json": JSON.stringify({
    name: "@cudoment/cudoc",
    version,
    bin,
    exports: { "./package.json": "./package.json" },
  }),
  "node_modules/@cudoment/cudoc/cli.js": "",
})

describe("the configuration file", () => {
  it("is found relative to the folder, and only as a file", () => {
    const dir = folder({
      "cudoc.config.mjs": "export default {}",
      "site/lsp.mjs": "export default {}",
      "folder.mjs/x": "",
    })
    assert.equal(
      findConfig(dir, "cudoc.config.mjs"),
      path.join(dir, "cudoc.config.mjs"),
    )
    assert.equal(
      findConfig(dir, "site/lsp.mjs"),
      path.join(dir, "site/lsp.mjs"),
    )
    assert.equal(findConfig(dir, "missing.mjs"), undefined)
    assert.equal(findConfig(dir, "folder.mjs"), undefined)
  })
})

describe("the language server", () => {
  it("compares versions by their numbers", () => {
    assert.equal(compareVersions("1.10.0", "1.9.9"), 1)
    assert.equal(compareVersions("1.2.0", "1.2.0"), 0)
    assert.equal(compareVersions("1.2.0-beta.1", "1.2.0"), 0)
    assert.equal(compareVersions("0.99.0", "1.0.0"), -1)
  })

  it("runs the cudoc command of the package installed beside the configuration", () => {
    const dir = folder({
      ...installed(MINIMUM_VERSION),
      "site/cudoc.config.mjs": "export default {}",
    })
    assert.deepEqual(resolveServer(path.join(dir, "site/cudoc.config.mjs")), {
      ok: true,
      bin: path.join(dir, "node_modules/@cudoment/cudoc/cli.js"),
      version: MINIMUM_VERSION,
    })
  })

  it("refuses a release older than the one the extension needs", () => {
    const dir = folder({
      ...installed("1.1.0"),
      "cudoc.config.mjs": "",
    })
    const result = resolveServer(path.join(dir, "cudoc.config.mjs"))
    assert.equal(result.ok, false)
    assert.match(
      !result.ok ? result.reason : "",
      new RegExp(`1\\.1\\.0 is installed.*needs ${MINIMUM_VERSION} or later`),
    )
  })

  it("says how to install it when it is missing", () => {
    const dir = folder({ "cudoc.config.mjs": "" })
    const result = resolveServer(path.join(dir, "cudoc.config.mjs"))
    assert.equal(result.ok, false)
    assert.match(
      !result.ok ? result.reason : "",
      /not installed.*npm install --save-dev @cudoment\/cudoc/,
    )
  })

  it("reads a bin given as a string", () => {
    const dir = folder({
      ...installed("2.0.0", "cli.js"),
      "cudoc.config.mjs": "",
    })
    const result = resolveServer(path.join(dir, "cudoc.config.mjs"))
    assert.equal(
      result.ok && result.bin,
      path.join(dir, "node_modules/@cudoment/cudoc/cli.js"),
    )
  })
})

describe("the configuration probe", () => {
  const probe = (text: string, extra: Record<string, string> = {}) => {
    const dir = folder({ "cudoc.config.mjs": text, ...extra })
    return probeConfig(process.execPath, path.join(dir, "cudoc.config.mjs"))
  }

  it("accepts a default export with a compiler, from the configuration's folder", async () => {
    assert.deepEqual(
      await probe(
        'import { compile } from "./compile.mjs"\nconsole.log("loading")\nexport default { compilerId: "x", compiler: compile }\n',
        { "compile.mjs": "export const compile = () => ({})\n" },
      ),
      { ok: true },
    )
  })

  it("accepts a configuration without a compiler whose host collects without one", async () => {
    // The Next.js guide's configuration, and a plain Markdown site's.
    for (const text of [
      'export default { sourceRoot: "docs", outDir: ".cudoc/documents", host: "next", syntax: {}, check: { assetDirs: ["public"] } }\n',
      'export default { sourceRoot: "docs", host: "markdown", check: { ignore: ["unused-asset"] } }\n',
    ])
      assert.deepEqual(await probe(text), { ok: true }, text)
  })

  it("refuses a configuration that names neither host nor compiler, and says how to name one", async () => {
    // A check-only file, as a site whose own script collects gives
    // `cudoc check`, reads the same as a plain Markdown site's without host.
    for (const text of [
      'export default { sourceRoot: "docs", outDir: ".cudoc/documents", check: { assetDirs: ["static"] } }\n',
      'export default { sourceRoot: "docs", host: "", check: {} }\n',
    ]) {
      const result = await probe(text)
      assert.equal(result.ok, false, text)
      assert.equal(
        !result.ok ? result.reason : "",
        'cudoc.config.mjs names neither host nor compiler: add host: "markdown" if the site is plain Markdown, or the compiler and compilerId the site collects with, as each host guide\'s cudoc.config.mjs has them',
        text,
      )
    }
  })

  it("refuses a configuration without a compiler whose host needs one, and says why", async () => {
    const result = await probe(
      'export default { host: "docusaurus", check: {} }\n',
    )
    assert.equal(result.ok, false)
    assert.match(
      !result.ok ? result.reason : "",
      /cudoc\.config\.mjs names no compiler, and its host docusaurus collects only with the site's compiler: give cudoc\.configPath a module/,
    )
  })

  it("refuses a module without a default export, or one that fails", async () => {
    const none = await probe("export const compiler = () => ({})\n")
    assert.match(!none.ok ? none.reason : "", /has no default export object/)
    const failing = await probe('throw new Error("no host here")\n')
    assert.match(
      !failing.ok ? failing.reason : "",
      /cannot be imported: no host here/,
    )
  })

  it("answers even when the module leaves something running", async () => {
    assert.deepEqual(
      await probe(
        "setInterval(() => {}, 1000)\nexport default { compiler() {} }\n",
      ),
      { ok: true },
    )
  })

  it("names a Node.js that cannot be run", async () => {
    const dir = folder({ "cudoc.config.mjs": "export default {}" })
    const result = await probeConfig(
      path.join(dir, "no-node"),
      path.join(dir, "cudoc.config.mjs"),
    )
    assert.match(
      !result.ok ? result.reason : "",
      /cannot be run.*cudoc\.nodePath/,
    )
  })
})

describe("a configuration without a compiler", () => {
  /** Every value of the core's `Host` type, read from its source. */
  const hosts = () => {
    const source = fs.readFileSync(
      path.join(repository, "packages/cudoc/src/document.ts"),
      "utf8",
    )
    const union = source.match(/export type Host =([^]*?)\nexport /)?.[1]
    const names = [...(union ?? "").matchAll(/"([^"]+)"/g)].map(
      (match) => match[1]!,
    )
    assert.ok(names.includes("markdown"), "no Host type in document.ts")
    return names
  }

  /**
   * Where the extension answers differently from the collector, on purpose.
   * Every value not listed has to get the collector's answer, and a listed
   * one fails once the collector's answer changes.
   */
  const differences: {
    hosts: unknown[]
    collector: boolean
    extension: boolean
    why: string
  }[] = [
    {
      hosts: [undefined, null, ""],
      collector: true,
      extension: false,
      why: "a file without host may be a check-only file beside a site that collects with its own compiler",
    },
  ]

  it("is judged as the collector judges it, for no host and every host, but for the listed difference", async (t) => {
    // The probe cannot import this check, so it is held here to the answer
    // of the collector this repository builds, the one `cudoc lsp` runs.
    let watch: string
    try {
      watch = createRequire(path.join(repository, "package.json")).resolve(
        "@cudoment/cudoc/node/watch",
      )
    } catch {
      const message =
        "@cudoment/cudoc is not built: run npm run build at the repository root first"
      if (strict) assert.fail(`${message}; CUDOC_STRICT is set, so this fails`)
      t.skip(message)
      return
    }
    const { collectDocuments } = await import(pathToFileURL(watch).href)
    const dir = folder({ "docs/.gitkeep": "" })
    for (const host of [undefined, null, "", ...hosts()]) {
      let collected = true
      try {
        await collectDocuments({
          sourceRoot: path.join(dir, "docs"),
          outDir: path.join(dir, "out"),
          ...(host === undefined ? {} : { host }),
        })
      } catch (error) {
        if (!/requires its host compiler/.test(String(error))) throw error
        collected = false
      }
      const name = `host ${JSON.stringify(host)}`
      const difference = differences.find((entry) => entry.hosts.includes(host))
      if (!difference) {
        assert.equal(startsWithoutCompiler(host), collected, name)
        continue
      }
      assert.equal(
        collected,
        difference.collector,
        `${name}: the collector's answer changed, so the listed difference (${difference.why}) is out of date`,
      )
      assert.equal(startsWithoutCompiler(host), difference.extension, name)
    }
  })
})
