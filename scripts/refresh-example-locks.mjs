/**
 * Brings every example's and every host demo's lockfile up to date with the
 * workspace packages it links.
 *
 * An example installs from its own lockfile, and that lockfile records each
 * linked package — `../../packages/cudoc` and its siblings — with the version
 * and the dependency list npm saw when the lockfile was last written. After a
 * version bump or a dependency change in `packages/`, `npm ci` in the example
 * would install the old dependency set beside the new code. This rewrites the
 * lockfiles without installing anything, so the change is a diff to review
 * rather than a surprise in CI; `tests/integration/example-locks.test.ts`
 * fails while any of them is behind.
 */

import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

// The examples under examples/ and the host demos under demos/ link the
// packages the same way, from two levels down. The install units one level
// deeper, the retrieval tutorials under examples/rag/, link none and are left
// to their own lockfiles.
const examples = ["examples", "demos"]
  .map((parent) => path.join(ROOT, parent))
  .filter((parent) => fs.existsSync(parent))
  .flatMap((parent) =>
    fs
      .readdirSync(parent, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(parent, entry.name)),
  )
  .filter(
    (dir) =>
      fs.existsSync(path.join(dir, "package.json")) &&
      fs.existsSync(path.join(dir, "package-lock.json")),
  )

for (const dir of examples) {
  const before = fs.readFileSync(path.join(dir, "package-lock.json"), "utf8")
  execFileSync("npm", ["install", "--package-lock-only", "--ignore-scripts"], {
    cwd: dir,
    stdio: ["ignore", "ignore", "inherit"],
  })
  const after = fs.readFileSync(path.join(dir, "package-lock.json"), "utf8")
  console.log(
    `${path.relative(ROOT, dir)}: ${before === after ? "unchanged" : "updated"}`,
  )
}
