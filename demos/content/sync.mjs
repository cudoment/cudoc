#!/usr/bin/env node
/**
 * Copies the shared demo documents into a demo's content folder before it
 * collects and builds: the Northlight handbook from
 * `examples/export/showcase/` (English only, drafts left out) and the
 * feature tour generated from `tour/`. The copies are ignored by Git; the
 * sources stay where they are, so the export showcase and every demo read
 * the same handbook.
 *
 *   node ../content/sync.mjs <content folder> [--limits <file>]
 *
 * runs from the demo's directory. `--limits` names a Markdown file, in the
 * demo, whose text closes the tour under "What this host does differently".
 * Only the files this script writes are replaced, so a page the demo keeps
 * in the same folder, such as its host syntax page, stays.
 */

import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { buildTour } from "./tour.mjs"

export const HANDBOOK = path.resolve(
  import.meta.dirname,
  "../../examples/export/showcase",
)

/** The handbook files a demo publishes, relative to the handbook. */
export function handbookFiles() {
  return fs
    .readdirSync(HANDBOOK, { recursive: true })
    .map((file) => String(file).split(path.sep).join("/"))
    .filter(
      (file) =>
        (file.endsWith(".md") &&
          !file.endsWith(".ko.md") &&
          !path.posix.basename(file).startsWith("draft-")) ||
        /^assets\/[^/]+\.(?:png|svg|jpe?g)$/.test(file),
    )
    .sort()
}

/** The tour's file name in the content folder. */
export const TOUR_FILE = "tour.md"

/** The list of files a run wrote, kept in the content folder for the next. */
const WRITTEN = ".demo-content.json"

/**
 * Writes the handbook and the tour into `target`, replacing what an earlier
 * run wrote there, and returns the files written.
 */
export function syncContent(target, { limits } = {}) {
  const files = handbookFiles()
  // What an earlier run wrote, listed in the folder, goes first, so a file
  // the handbook no longer has is not left behind to be published.
  const record = path.join(target, WRITTEN)
  const earlier = fs.existsSync(record)
    ? JSON.parse(fs.readFileSync(record, "utf8"))
    : []
  for (const file of [...earlier, ...files, TOUR_FILE])
    fs.rmSync(path.join(target, file), { force: true })
  for (const file of files) {
    const to = path.join(target, file)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(path.join(HANDBOOK, file), to)
  }
  fs.mkdirSync(target, { recursive: true })
  fs.writeFileSync(path.join(target, TOUR_FILE), buildTour({ limits }))
  const written = [...files, TOUR_FILE]
  fs.writeFileSync(record, `${JSON.stringify(written, null, 2)}\n`)
  return written
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [target, flag, limitsFile] = process.argv.slice(2)
  if (!target || (flag && (flag !== "--limits" || !limitsFile))) {
    console.error("usage: node sync.mjs <content folder> [--limits <file>]")
    process.exit(2)
  }
  const limits = limitsFile ? fs.readFileSync(limitsFile, "utf8") : undefined
  const written = syncContent(path.resolve(target), { limits })
  console.log(`demo content: ${written.length} files written to ${target}`)
}
