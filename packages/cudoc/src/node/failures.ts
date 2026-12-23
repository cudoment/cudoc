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
  /** The 1-based number of the embed block that failed. */
  embed?: number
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
 * the message, `(3:1-3:7)`, rather than on the error.
 */
export function compileFailure(error: unknown, sourcePath: string): Error {
  const given = error as {
    message?: string
    line?: number
    column?: number
    place?: {
      line?: number
      column?: number
      start?: { line: number; column: number }
      end?: { line: number; column: number }
    }
  } | null
  const message = (
    error instanceof Error ? error.message : String(error)
  ).replace(/^cudoc: /, "")
  const written = message.match(/\((\d+):(\d+)(?:-(\d+):(\d+))?\)\s*$/)
  const start = given?.place?.start ?? given?.place
  const line =
    given?.line ?? start?.line ?? (written ? +written[1]! : undefined)
  const column =
    given?.column ?? start?.column ?? (written ? +written[2]! : undefined)
  const end = given?.place?.end
  const endLine = end?.line ?? (written?.[3] ? +written[3] : undefined)
  const endColumn = end?.column ?? (written?.[4] ? +written[4] : undefined)
  const at = line ? `:${line}${column ? `:${column}` : ""}` : ""
  return withPlaces(
    new Error(
      message.includes(sourcePath)
        ? `cudoc: ${message}`
        : `cudoc: ${sourcePath}${at}: ${message}`,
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
