import fs from "node:fs"
import type { SourceSnapshot } from "./library.js"
import { safePath } from "./storage.js"

/**
 * The source text collection took a snapshot of in the library at
 * `outDir`, which preparation matched its embeds against.
 */
export const snapshotText = (outDir: string, documentId: string): string =>
  (
    JSON.parse(
      fs.readFileSync(safePath(outDir, `sources/${documentId}.json`), "utf8"),
    ) as SourceSnapshot
  ).text
