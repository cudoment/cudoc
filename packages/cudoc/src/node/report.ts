/**
 * Human-readable rendering of a {@link CheckResult}.
 *
 * Issues are grouped by document and carry source coordinates, so an editor or
 * a terminal that linkifies `path:line:column` jumps straight to the reference.
 */

import fs from "node:fs"
import path from "node:path"
import type { CheckResult, ReferenceIssue } from "./check.js"
import { globMatcher } from "./glob.js"
import { sourceFileOf, type ResolvedRoot } from "./roots.js"

/** How many real anchor names to show before summarising the rest. */
const SHOWN_ANCHORS = 4

const label = (issue: ReferenceIssue) =>
  issue.rule ? `${issue.code} (${issue.rule})` : issue.code

const location = (issue: ReferenceIssue) =>
  issue.position
    ? `${issue.position.start.line}:${issue.position.start.column}`
    : ""

export function formatCheckResult(result: CheckResult): string {
  const errors = result.issues.filter((i) => i.severity === "error").length
  const warnings = result.issues.length - errors
  if (!result.issues.length)
    return `checked ${result.checkedReferences} references in ${result.documentCount} documents; no problems found`

  const byDocument = new Map<string, ReferenceIssue[]>()
  for (const issue of result.issues) {
    const list = byDocument.get(issue.sourcePath) ?? []
    list.push(issue)
    byDocument.set(issue.sourcePath, list)
  }

  // A loop rather than a spread, which runs out of stack on many issues.
  const width = result.issues.reduce(
    (widest, issue) => Math.max(widest, location(issue).length),
    0,
  )
  const codeWidth = result.issues.reduce(
    (width, issue) =>
      issue.rule ? Math.max(width, label(issue).length) : width,
    20,
  )
  // In the order they appear in the file; an issue about the whole document
  // or about a file has no place and comes first.
  const place = (issue: ReferenceIssue) =>
    issue.position
      ? [issue.position.start.line, issue.position.start.column]
      : [0, 0]
  const lines: string[] = []
  for (const [sourcePath, issues] of byDocument) {
    lines.push(sourcePath)
    const ordered = [...issues].sort((a, b) => {
      const [lineA, columnA] = place(a)
      const [lineB, columnB] = place(b)
      return lineA! - lineB! || columnA! - columnB!
    })
    for (const issue of ordered) {
      lines.push(
        `  ${location(issue).padStart(width)}  ${issue.severity.padEnd(7)} ${label(issue).padEnd(codeWidth)} ${issue.reference}`,
      )
      lines.push(`  ${" ".repeat(width)}  ${issue.message}`)
      if (issue.available?.length) {
        const shown = issue.available.slice(0, SHOWN_ANCHORS)
        const rest = issue.available.length - shown.length
        // Anchors read as the fragments they are; a tree's names in quotes.
        const spell =
          issue.code === "unmatched-tree-order"
            ? (name: string) => JSON.stringify(name)
            : (id: string) => `#${id}`
        lines.push(
          `  ${" ".repeat(width)}  available: ${shown.map(spell).join(", ")}${rest > 0 ? ` (+${rest} more)` : ""}`,
        )
      } else if (issue.available) {
        lines.push(`  ${" ".repeat(width)}  available: none`)
      }
      if (issue.suggestions?.length)
        lines.push(
          `  ${" ".repeat(width)}  did you mean: ${issue.suggestions.join(", ")}`,
        )
    }
    lines.push("")
  }

  const counts = [
    errors ? `${errors} error${errors === 1 ? "" : "s"}` : "",
    warnings ? `${warnings} warning${warnings === 1 ? "" : "s"}` : "",
  ].filter(Boolean)
  // An unused file is reported under its own path, which is no document.
  const paths = (inDocument: boolean) =>
    new Set(
      result.issues
        .filter((issue) => Boolean(issue.documentId) === inDocument)
        .map((issue) => issue.sourcePath),
    ).size
  const files = paths(false)
  lines.push(
    `${counts.join(", ")} in ${paths(true)} of ${result.documentCount} documents${files ? ` and ${files} file${files === 1 ? "" : "s"}` : ""}`,
  )
  return lines.join("\n")
}

/** The path with its links followed, or as given when it does not exist. */
const realPath = (file: string) =>
  fs.existsSync(file) ? fs.realpathSync(file) : file

/** The issue's file from `base` as the configuration spells it, links kept. */
function givenFile(
  issue: ReferenceIssue,
  roots: readonly ResolvedRoot[] | undefined,
  base: string,
): string {
  const file = roots?.length ? sourceFileOf(roots, issue.sourcePath) : undefined
  if (!file) return issue.sourcePath
  return path.relative(base, path.resolve(file)).split(path.sep).join("/")
}

/**
 * The file an issue is about, from `base`, with forward slashes: a document's
 * own file found through the roots, or for `unused-asset` the file it names,
 * whose `sourcePath` is already from the working directory. Without roots a
 * document is named by its library path.
 */
export function issueFile(
  issue: ReferenceIssue,
  roots?: readonly ResolvedRoot[],
  base: string = process.cwd(),
): string {
  const file = issue.documentId
    ? roots?.length
      ? sourceFileOf(roots, issue.sourcePath)
      : undefined
    : path.resolve(issue.sourcePath)
  if (!file) return issue.sourcePath
  // Through links on both sides, so a root reached by a linked path, as a
  // temporary folder often is, is still found inside the base.
  return path
    .relative(realPath(base), realPath(path.resolve(file)))
    .split(path.sep)
    .join("/")
}

/**
 * The result narrowed to the documents whose file, from the working
 * directory, or one of its folders, matches one of `patterns`, as `exclude`
 * matches. A document outside the working directory is never chosen.
 * An issue about no document, `unused-asset`, is left out. The counts of what
 * was checked stay the whole library's, since every reference was resolved.
 */
export function selectDocuments(
  result: CheckResult,
  patterns: readonly string[],
  roots?: readonly ResolvedRoot[],
  base: string = process.cwd(),
): CheckResult {
  // A pattern is matched against a path from the working directory, so an
  // absolute one could match nothing; any pattern the dialect refuses is
  // reported as the option it came from.
  for (const pattern of patterns)
    if (typeof pattern === "string" && path.isAbsolute(pattern))
      throw new Error(
        `cudoc: --only ${pattern} is absolute; give a path from the working directory`,
      )
  let matches: (file: string) => boolean
  try {
    matches = globMatcher(patterns, "--only")
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(
      message.includes("--only")
        ? message
        : `cudoc: --only: ${message.replace(/^cudoc: /, "")}`,
    )
  }
  // A file outside the working directory is never chosen, even by `**`.
  // As `exclude` does, a pattern that names a folder chooses what it holds.
  const inside = (file: string) =>
    file !== ".." && !file.startsWith("../") && !path.isAbsolute(file)
  const named = (file: string) =>
    file
      .split("/")
      .some((_, index, parts) => matches(parts.slice(0, index + 1).join("/")))
  // Where the file really is decides whether it is inside; a pattern may
  // name it by that path or by the linked one the configuration gives.
  const chosen = (issue: ReferenceIssue) => {
    const real = issueFile(issue, roots, base)
    if (!inside(real)) return false
    const given = givenFile(issue, roots, base)
    return named(real) || (inside(given) && named(given))
  }
  return {
    ...result,
    issues: result.issues.filter((issue) => issue.documentId && chosen(issue)),
  }
}

// A workflow command's message escapes `%`, CR and LF; a property also `:`
// and `,`, which separate properties.
const escapeData = (text: string) =>
  text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")
const escapeProperty = (text: string) =>
  escapeData(text).replace(/:/g, "%3A").replace(/,/g, "%2C")

/**
 * The result as GitHub Actions workflow commands, one `::error` or
 * `::warning` per issue, so each shows on the line it is about in a pull
 * request. `file` is from `GITHUB_WORKSPACE` when it is set, which is where
 * GitHub resolves it, or else from the working directory. An issue without a
 * position annotates the whole file. The last line is the text summary.
 */
export function formatGithubAnnotations(
  result: CheckResult,
  roots?: readonly ResolvedRoot[],
  base: string = process.env.GITHUB_WORKSPACE || process.cwd(),
): string {
  const lines = result.issues.map((issue) => {
    const properties = [
      `file=${escapeProperty(issueFile(issue, roots, base))}`,
      ...(issue.position
        ? [
            `line=${issue.position.start.line}`,
            `col=${issue.position.start.column}`,
            `endLine=${issue.position.end.line}`,
            `endColumn=${issue.position.end.column}`,
          ]
        : []),
      `title=${escapeProperty(`cudoc ${label(issue)}`)}`,
    ]
    const message = issue.suggestions?.length
      ? `${issue.message.replace(/[.\s]*$/, "")}. Did you mean: ${issue.suggestions.join(", ")}`
      : issue.message
    return `::${issue.severity} ${properties.join(",")}::${escapeData(message)}`
  })
  const text = formatCheckResult(result).split("\n")
  lines.push(text[text.length - 1]!)
  return lines.join("\n")
}

/** The first line of the innermost cause a failure carries, if any. */
export const causeOf = (value: unknown): string | undefined => {
  let cause: unknown = value instanceof Error ? value.cause : undefined
  while (cause instanceof Error && cause.cause !== undefined)
    cause = cause.cause
  if (cause === undefined) return undefined
  const text = cause instanceof Error ? cause.message : String(cause)
  // A YAML error's own coordinate counts from inside the block, and the
  // message it caused already names the place.
  return (
    text
      .replace(/^cudoc[\w-]*: /, "")
      .split("\n")[0]!
      .replace(/\s*at line \d+, column \d+:?\s*$/, "")
      .trim() || undefined
  )
}

/**
 * What a command prints for a failure. cudoc's own errors describe the
 * document and are printed as they read; anything else keeps its stack, since
 * it is a fault rather than a finding.
 */
export const describeError = (value: unknown): unknown => {
  if (!(value instanceof Error) || !/^cudoc[\w-]*: /.test(value.message))
    return value
  // A finding may wrap what caused it, a parser's message for instance. A
  // cause the message already repeats, as a block's names its resolver's,
  // adds nothing.
  let text = value.message
  for (
    let cause: unknown = value.cause;
    cause !== undefined;
    cause = cause instanceof Error ? cause.cause : undefined
  ) {
    // YAML counts from inside the front matter, so its own coordinate would
    // stand beside the file's line the message already names.
    const written = cause instanceof Error ? cause.message : String(cause)
    const reason = written.replace(
      cause instanceof Error && "linePos" in cause
        ? /\s*at line \d+, column \d+(?=:)/
        : /(?!)/,
      "",
    )
    // A plugin that breaks inside a compiler is a fault as well, and only its
    // stack says which one it was.
    if (
      (cause instanceof TypeError ||
        cause instanceof ReferenceError ||
        cause instanceof RangeError) &&
      !/^cudoc[\w-]*: /.test(reason)
    )
      text += `\n  caused by: ${cause.stack ?? reason}`
    else if (
      ![reason, written].some((said) =>
        text.includes(said.replace(/^cudoc[\w-]*: /, "")),
      )
    )
      text += `\n  caused by: ${reason}`
  }
  return text
}
