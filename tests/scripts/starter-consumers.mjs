/**
 * Builds each starter under `starters/` from the packed packages.
 *
 * A starter is a site to open in StackBlitz: a site as `cudoc init`
 * leaves it, installing cudoc from npm, since StackBlitz cannot reach a
 * `file:` link. Before a release is on npm, this check copies each starter,
 * points its cudoc dependencies at the packed tarballs (every other cudoc
 * package the install pulls in is overridden with its tarball too), installs
 * it, runs its `build` script and looks for the example's sentence in the
 * page that embeds it. What StackBlitz itself does with the starter, a
 * WebContainer install and a development server that shows a changed
 * source, is checked by hand before the release and again on the published
 * one. Set `CUDOC_KEEP_STARTERS=1` to keep the copies for a look afterwards.
 */

import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const PACKAGES_DIR = path.join(ROOT, "packages")
const STARTERS_DIR = path.join(ROOT, "starters")
const ENV = {
  ...process.env,
  CUDOC_SKIP_BROWSER_DOWNLOAD: "1",
  NEXT_TELEMETRY_DISABLED: "1",
}

/** What each starter's build writes the embedding page to, and what it shows. */
const PAGES = {
  next: {
    page: ".next/server/app/guide.html",
    sentence: "Requests are limited to ten per second.",
  },
}

function run(command, args, cwd) {
  try {
    return execFileSync(command, args, {
      cwd,
      encoding: "utf8",
      env: ENV,
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 256 * 1024 * 1024,
    })
  } catch (error) {
    throw new Error(
      `${[command, ...args].join(" ")} failed in ${cwd}:\n${`${error.stdout ?? ""}${error.stderr ?? ""}`.slice(-6000)}`,
    )
  }
}

function pack(destination) {
  const tarballs = {}
  for (const entry of fs.readdirSync(PACKAGES_DIR)) {
    const dir = path.join(PACKAGES_DIR, entry)
    const manifestFile = path.join(dir, "package.json")
    if (!fs.existsSync(manifestFile)) continue
    const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"))
    if (manifest.private) continue
    const printed = JSON.parse(
      run(
        "npm",
        ["pack", "--json", "--pack-destination", destination, dir],
        ROOT,
      ),
    )
    const [packed] = Array.isArray(printed) ? printed : Object.values(printed)
    tarballs[manifest.name] = path.join(destination, packed.filename)
  }
  return tarballs
}

const workspace = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-starters-")),
)
console.log(`building the starters in ${workspace}`)
try {
  const tarballs = pack(workspace)
  const starters = fs.readdirSync(STARTERS_DIR)
  // Every starter this script knows has to be there, and only those.
  const missing = Object.keys(PAGES).filter((name) => !starters.includes(name))
  if (missing.length)
    throw new Error(
      `starters/ lacks ${missing.join(", ")}, which this script checks`,
    )
  for (const name of starters) {
    const expected = PAGES[name]
    if (!expected)
      throw new Error(`starters/${name} has no page to check in this script`)
    const site = path.join(workspace, name)
    fs.cpSync(path.join(STARTERS_DIR, name), site, {
      recursive: true,
      filter: (source) =>
        !/[/\\](?:node_modules|\.next|\.cudoc)(?:[/\\]|$)/.test(source),
    })
    const manifestFile = path.join(site, "package.json")
    const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"))
    for (const dependency of Object.keys(manifest.dependencies))
      if (tarballs[dependency])
        manifest.dependencies[dependency] = `file:${tarballs[dependency]}`
    manifest.overrides = Object.fromEntries(
      Object.entries(tarballs)
        .filter(([dependency]) => !manifest.dependencies[dependency])
        .map(([dependency, file]) => [dependency, `file:${file}`]),
    )
    fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`)
    run("npm", ["install", "--no-audit", "--no-fund"], site)
    run("npm", ["run", "build"], site)
    const page = path.join(site, expected.page)
    if (
      !fs.existsSync(page) ||
      !fs.readFileSync(page, "utf8").includes(expected.sentence)
    )
      throw new Error(
        `starters/${name}: ${expected.page} lacks the embedded sentence`,
      )
    console.log(`starters/${name}: builds, and ${expected.page} embeds`)
  }
} finally {
  if (process.env.CUDOC_KEEP_STARTERS) console.log(`kept ${workspace}`)
  else fs.rmSync(workspace, { recursive: true, force: true })
}
