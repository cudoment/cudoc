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

/**
 * Writes the handbook and the tour into `target`, replacing what an earlier
 * run wrote there, and returns the files written.
 */
export function syncContent(target, { limits } = {}) {
  const files = handbookFiles()
  // The top-level entries an earlier run wrote: the handbook's files and
  // folders, and the tour.
  const top = new Set([...files.map((file) => file.split("/")[0]), TOUR_FILE])
  for (const entry of top)
    fs.rmSync(path.join(target, entry), { recursive: true, force: true })
  for (const file of files) {
    const to = path.join(target, file)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(path.join(HANDBOOK, file), to)
  }
  fs.mkdirSync(target, { recursive: true })
  fs.writeFileSync(path.join(target, TOUR_FILE), buildTour({ limits }))
  return [...files, TOUR_FILE]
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
