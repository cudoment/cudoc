/**
 * Where a failed pass failed. Collection and preparation throw one error for
 * the terminal; the documents it is about are kept beside it, so the
 * language server can show the failure on the line it is on.
 */

/** One document a pass failed on: a line of it, or its nth `cudoc-embed` block. */
export type FailurePlace = {
  sourcePath: string
  message: string
  line?: number
  column?: number
  endLine?: number
  endColumn?: number
  /**
   * The embed block that failed: its 1-based number among the document's
   * `values`, and the text and format they were read from.
   */
  embed?: { number: number; values: string[]; text: string; mdx: boolean }
}

const places = new WeakMap<Error, FailurePlace[]>()

/** Keeps `found` beside `error`, and returns the error to throw. */
export function withPlaces<E extends Error>(
  error: E,
  found: FailurePlace[],
): E {
  places.set(error, found)
  return error
}

/** The documents a thrown value is about; none when it names no document. */
export const failurePlaces = (error: unknown): FailurePlace[] =>
  (error instanceof Error && places.get(error)) || []

/**
 * A compiler's error, naming the document. A compiler reads one text and
 * often names no file; MDX puts the place of an unclosed tag at the end of
 * the message, `(3:1-3:7)`, rather than on the error, and YAML counts from
 * the line after the `---` that opens the front matter.
 */
export function compileFailure(
  error: unknown,
  sourcePath: string,
  source = "",
): Error {
  const given = error as {
    message?: string
    line?: number
    column?: number
    linePos?: [{ line: number; col: number }, ...unknown[]]
    place?: {
      line?: number
      column?: number
      start?: { line: number; column: number }
      end?: { line: number; column: number }
    }
  } | null
  // Eleventy also reads a byte order mark before the block and a language
  // after its dashes.
  const yaml = /^\uFEFF?---[ \t]*\w*[ \t]*\r?\n/.test(source)
    ? given?.linePos?.[0]
    : undefined
  let message = (
    error instanceof Error ? error.message : String(error)
  ).replace(/^cudoc: /, "")
  // YAML's own coordinate counts from another line than the one reported.
  if (yaml)
    message = message
      .split("\n")[0]!
      .replace(/\s*at line \d+, column \d+:?\s*$/, "")
  const written = message.match(/\((\d+):(\d+)(?:-(\d+):(\d+))?\)\s*$/)
  const start = given?.place?.start ?? given?.place
  const line =
    given?.line ??
    start?.line ??
    (yaml ? yaml.line + 1 : written ? +written[1]! : undefined)
  const column =
    given?.column ??
    start?.column ??
    (yaml ? yaml.col : written ? +written[2]! : undefined)
  const end = given?.place?.end
  const endLine = end?.line ?? (written?.[3] ? +written[3] : undefined)
  const endColumn = end?.column ?? (written?.[4] ? +written[4] : undefined)
  const at = line ? `:${line}${column ? `:${column}` : ""}` : ""
  // Named already only as a path of its own: `data.md` does not name `a.md`.
  const named = message
    .split(/[\s"'`()]+/)
    .some((word) => word.replace(/[:,.]+$/, "") === `${sourcePath}${at}`)
  return withPlaces(
    new Error(
      named ? `cudoc: ${message}` : `cudoc: ${sourcePath}${at}: ${message}`,
      { cause: error },
    ),
    [
      {
        sourcePath,
        message,
        ...(line ? { line, column: column ?? 1 } : {}),
        ...(line && endLine && endColumn ? { endLine, endColumn } : {}),
      },
    ],
  )
}
