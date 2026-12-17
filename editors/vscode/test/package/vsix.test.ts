/**
 * What `cudoc.vsix` carries: the bundle, the manifest, the icon and the
 * three texts the Marketplace shows, nothing from this machine and nothing else.
 * `npm run test:package` packages it first.
 */

import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import zlib from "node:zlib"
import { describe, it } from "node:test"

const extensionRoot = path.resolve(__dirname, "../../..")
const repository = path.resolve(extensionRoot, "../..")
const vsix = path.join(extensionRoot, "cudoc.vsix")

/** Every entry of a zip archive, read from its central directory. */
function unzip(file: string): Map<string, Buffer> {
  const data = fs.readFileSync(file)
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  assert.ok(end >= 0, `${file} is not a zip archive`)
  const count = data.readUInt16LE(end + 10)
  let at = data.readUInt32LE(end + 16)
  const entries = new Map<string, Buffer>()
  for (let index = 0; index < count; index++) {
    assert.equal(data.readUInt32LE(at), 0x02014b50)
    const method = data.readUInt16LE(at + 10)
    const size = data.readUInt32LE(at + 20)
    const nameLength = data.readUInt16LE(at + 28)
    const extraLength = data.readUInt16LE(at + 30)
    const commentLength = data.readUInt16LE(at + 32)
    const local = data.readUInt32LE(at + 42)
    const name = data.toString("utf8", at + 46, at + 46 + nameLength)
    const start =
      local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28)
    const raw = data.subarray(start, start + size)
    entries.set(name, method === 8 ? zlib.inflateRawSync(raw) : raw)
    at += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

describe("cudoc.vsix", () => {
  assert.ok(fs.existsSync(vsix), "cudoc.vsix is missing: run npm run package")
  const entries = unzip(vsix)

  it("carries the bundle, the icon and the Marketplace texts, and nothing else", () => {
    assert.deepEqual([...entries.keys()].sort(), [
      "[Content_Types].xml",
      "extension.vsixmanifest",
      "extension/LICENSE.txt",
      "extension/changelog.md",
      "extension/dist/extension.js",
      "extension/images/icon.png",
      "extension/package.json",
      "extension/readme.md",
    ])
  })

  it("holds no path of the machine that packaged it", () => {
    const local = [repository, os.homedir(), "/Users/", "/home/runner/"]
    for (const [name, content] of entries) {
      const text = content.toString("utf8")
      for (const fragment of local)
        assert.ok(!text.includes(fragment), `${name} holds ${fragment}`)
      assert.doesNotMatch(
        text,
        /sourceMappingURL/,
        `${name} names a source map`,
      )
    }
  })

  it("names the publisher, version, engine and repository", () => {
    const manifest = JSON.parse(
      entries.get("extension/package.json")!.toString("utf8"),
    ) as Record<string, unknown>
    const source = JSON.parse(
      fs.readFileSync(path.join(extensionRoot, "package.json"), "utf8"),
    ) as Record<string, unknown>
    assert.equal(manifest.name, "cudoc")
    assert.equal(manifest.publisher, "cudoment")
    assert.equal(manifest.version, source.version)
    assert.equal(manifest.license, "MIT")
    assert.equal(manifest.main, "./dist/extension.js")
    assert.deepEqual(manifest.engines, { vscode: "^1.91.0" })
    assert.deepEqual(manifest.repository, {
      type: "git",
      url: "https://github.com/cudoment/cudoc",
      directory: "editors/vscode",
    })
    assert.deepEqual(manifest.capabilities, {
      untrustedWorkspaces: {
        supported: false,
        description:
          "cudoc runs the workspace's own configuration module and its host compiler.",
      },
      virtualWorkspaces: false,
    })
    const vsixManifest = entries.get("extension.vsixmanifest")!.toString("utf8")
    assert.match(vsixManifest, /Id="cudoc"/)
    assert.match(vsixManifest, /Publisher="cudoment"/)
    assert.match(vsixManifest, new RegExp(`Version="${source.version}"`))
  })

  it("shows the icon and the banner on the Marketplace page", () => {
    const icon = entries.get("extension/images/icon.png")!
    assert.equal(icon.readUInt32BE(0), 0x89504e47, "the icon is not a PNG")
    assert.ok(icon.readUInt32BE(16) >= 128, "the icon is narrower than 128px")
    const vsixManifest = entries.get("extension.vsixmanifest")!.toString("utf8")
    assert.match(
      vsixManifest,
      /Type="Microsoft\.VisualStudio\.Services\.Icons\.Default" Path="extension\/images\/icon\.png"/,
    )
    assert.match(vsixManifest, /Branding\.Color" Value="#111111"/)
  })

  it("links only to absolute addresses from the README", () => {
    // vsce resolves a relative link against the repository root, not this
    // folder, so a relative link would break on the Marketplace page.
    const readme = entries.get("extension/readme.md")!.toString("utf8")
    for (const [, target] of readme.matchAll(/\]\(([^)\s]+)\)/g))
      assert.match(target!, /^https:\/\//, `relative link ${target}`)
  })

  it("bundles the language client instead of requiring it at run time", () => {
    const bundle = entries.get("extension/dist/extension.js")!.toString("utf8")
    assert.doesNotMatch(bundle, /require\(["']vscode-languageclient/)
    assert.match(bundle, /require\(["']vscode["']\)/)
  })
})
