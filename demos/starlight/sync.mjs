/**
 * Copies the shared demo documents into the Starlight content collection,
 * as `../content/sync.mjs` does for every demo, under `handbook/`, since the
 * starter's splash page already holds the collection's `index`.
 *
 * Starlight requires a `title` in every page's front matter. A copied page
 * without one gains it, taken from its `#` heading, and is otherwise the
 * shared document byte for byte; the shared content itself is not changed.
 */

import fs from "node:fs"
import path from "node:path"
import { syncContent } from "../content/sync.mjs"

const target = path.resolve("src/content/docs/handbook")
const written = syncContent(target)

for (const name of written.filter((file) => file.endsWith(".md"))) {
  const file = path.join(target, name)
  const source = fs.readFileSync(file, "utf8")
  const front = /^---\n([\s\S]*?)\n---\n/.exec(source)
  if (front && /^title:/m.test(front[1])) continue
  const title = /^# (.+)$/m.exec(source)?.[1] ?? path.basename(name, ".md")
  const line = `title: ${JSON.stringify(title)}`
  fs.writeFileSync(
    file,
    front
      ? `---\n${line}\n${source.slice(4)}`
      : `---\n${line}\n---\n\n${source}`,
  )
}

console.log(`demo content: ${written.length} files written to ${target}`)
