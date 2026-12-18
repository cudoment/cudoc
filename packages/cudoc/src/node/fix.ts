/**
 * `cudoc check --fix`: the fixes the check found, written into the files.
 *
 * A fix is an edit of the text the check read, so a file that changed since
 * is left alone, and of two fixes whose ranges overlap only the first is
 * made. Not a package entry point.
 */

import fs from "node:fs"
import type { ReferenceIssue } from "./check.js"
import { issueFile } from "./report.js"
import type { ResolvedRoot } from "./roots.js"

/** What applying the fixes did, file by file. */
export type AppliedFixes = {
  /** The issues whose fix was written. */
  fixed: ReferenceIssue[]
  /** The issues with a fix that was not written, and why. */
  skipped: { issue: ReferenceIssue; reason: string }[]
  /** The files written, as `fileOf` named them. */
  files: string[]
}

/** The offset of a 1-based line and column in a text, or -1 past its end. */
const offsetOf = (
  lineStarts: readonly number[],
  text: string,
  point: { line: number; column: number },
): number => {
  const start = lineStarts[point.line - 1]
  if (start === undefined) return -1
  const end = lineStarts[point.line] ?? text.length + 1
  const offset = start + point.column - 1
  return offset < end ? offset : -1
}

/**
 * Writes the fix of every issue that has one into its file. `fileOf` names
 * an issue's file; `expected` the text the check read for it, when that may
 * differ from the file on disk, as a collected library's snapshot or a file
 * edited during the check may, and `changed` why such a file is left.
 */
export function applyFixes(
  issues: readonly ReferenceIssue[],
  fileOf: (issue: ReferenceIssue) => string | undefined,
  expected?: (issue: ReferenceIssue) => string | undefined,
  changed = "the file changed since it was collected; collect again",
): AppliedFixes {
  const applied: AppliedFixes = { fixed: [], skipped: [], files: [] }
  const byFile = new Map<string, ReferenceIssue[]>()
  for (const issue of issues) {
    if (!issue.fix) continue
    const file = issue.documentId ? fileOf(issue) : undefined
    if (!file) {
      applied.skipped.push({ issue, reason: "no file to write it in" })
      continue
    }
    byFile.set(file, [...(byFile.get(file) ?? []), issue])
  }
  for (const [file, list] of byFile) {
    // A link, symbolic or hard, shares its text with a file elsewhere,
    // which a fix to the document must not reach.
    let linked = false
    try {
      const stat = fs.lstatSync(file)
      linked = stat.isSymbolicLink() || !stat.isFile() || stat.nlink > 1
    } catch {
      // Read below, which says it cannot be.
    }
    if (linked) {
      for (const issue of list)
        applied.skipped.push({
          issue,
          reason: "the file is a link, which a fix does not write through",
        })
      continue
    }
    let text: string
    try {
      text = fs.readFileSync(file, "utf8")
    } catch {
      for (const issue of list)
        applied.skipped.push({ issue, reason: `${file} cannot be read` })
      continue
    }
    const read = expected?.(list[0]!)
    if (read !== undefined && read !== text) {
      for (const issue of list) applied.skipped.push({ issue, reason: changed })
      continue
    }
    const lineStarts = [0]
    for (let i = 0; i < text.length; i++)
      if (text[i] === "\n") lineStarts.push(i + 1)
    const edits = list
      .map((issue) => ({
        issue,
        from: offsetOf(lineStarts, text, issue.fix!.range.start),
        to: offsetOf(lineStarts, text, issue.fix!.range.end),
      }))
      .sort((a, b) => a.from - b.from || a.to - b.to)
    const made: typeof edits = []
    for (const edit of edits) {
      if (edit.from < 0 || edit.to < edit.from) {
        applied.skipped.push({
          issue: edit.issue,
          reason: "its range is not in the file",
        })
        continue
      }
      // The same edit, range and text, as two rules may find, is made
      // once wherever it stands among the others.
      if (
        made.some(
          (other) =>
            other.from === edit.from &&
            other.to === edit.to &&
            other.issue.fix!.text === edit.issue.fix!.text,
        )
      ) {
        applied.fixed.push(edit.issue)
        continue
      }
      // Another edit of text a made one changes, or another insertion at
      // the place of one, waits for the next check.
      const before = made.at(-1)
      if (
        before &&
        (edit.from < before.to ||
          (edit.from === before.from && edit.to === before.to))
      ) {
        applied.skipped.push({
          issue: edit.issue,
          reason: "another fix changes the same text; run the check again",
        })
        continue
      }
      made.push(edit)
      applied.fixed.push(edit.issue)
    }
    if (!made.length) continue
    let fixed = text
    for (const edit of [...made].reverse())
      fixed =
        fixed.slice(0, edit.from) + edit.issue.fix!.text + fixed.slice(edit.to)
    fs.writeFileSync(file, fixed)
    applied.files.push(file)
  }
  return applied
}

/**
 * What `cudoc check --fix` wrote, one line an issue, `file:line:column`
 * first, and the fixes it left, with why.
 */
export function formatFixes(
  fixes: {
    fixed: readonly ReferenceIssue[]
    skipped: readonly { issue: ReferenceIssue; reason: string }[]
    files: readonly string[]
  },
  roots?: readonly ResolvedRoot[],
): string {
  const place = (issue: ReferenceIssue) =>
    `${issueFile(issue, roots)}:${issue.position ? `${issue.position.start.line}:${issue.position.start.column}` : ""}`
  return [
    `fixed ${fixes.fixed.length} issue${fixes.fixed.length === 1 ? "" : "s"} in ${fixes.files.length} file${fixes.files.length === 1 ? "" : "s"}`,
    ...fixes.fixed.map(
      (issue) =>
        `  ${place(issue)}  ${issue.rule ? `${issue.code} (${issue.rule})` : issue.code}: ${JSON.stringify(issue.fix!.text)}`,
    ),
    ...fixes.skipped.map(
      ({ issue, reason }) =>
        `  ${place(issue)}  ${issue.rule ? `${issue.code} (${issue.rule})` : issue.code}: not fixed, ${reason}`,
    ),
  ].join("\n")
}
