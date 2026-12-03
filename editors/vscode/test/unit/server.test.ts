/**
 * Finding the configuration, the workspace's `@cudoment/cudoc` and the
 * configuration's compiler, as the extension does before it starts a
 * client. Runs in plain Node.js: `npm run test:unit`.
 */

import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import {
  compareVersions,
  findConfig,
  MINIMUM_VERSION,
  probeConfig,
  resolveServer,
} from "../../src/server"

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

  it("refuses a configuration that names no compiler, and says why", async () => {
    const result = await probe("export default { check: {} }\n")
    assert.equal(result.ok, false)
    assert.match(
      !result.ok ? result.reason : "",
      /cudoc\.config\.mjs names no compiler: the language server collects with the site's compiler/,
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
