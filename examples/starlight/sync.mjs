/**
 * Copies the portable fixture into the Starlight content collection.
 *
 * Starlight requires a `title` in every page's front matter, which the shared
 * fixture does not carry for `reference.md`. The copy gains one, taken from the
 * page's `#` heading, and is otherwise the fixture byte for byte; front matter
 * renders nothing, so the page reads as on every other host.
 */

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const fixtures = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../fixtures",
)
const target = "src/content/docs"
fs.mkdirSync(target, { recursive: true })
for (const name of ["portable.md", "reference.md"]) {
  const source = fs.readFileSync(path.join(fixtures, name), "utf8")
  const title = /^# (.+)$/m.exec(source)?.[1]
  const output = source.startsWith("---")
    ? source
    : `---\ntitle: ${JSON.stringify(title ?? name)}\n---\n\n${source}`
  const file = path.join(target, name)
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== output)
    fs.writeFileSync(file, output)
}
