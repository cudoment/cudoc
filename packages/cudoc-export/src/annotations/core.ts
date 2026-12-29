/**
 * Anchoring: finding a quoted passage again in a text that may have changed.
 *
 * The browser runtime runs these functions over the text of a page's `main`
 * and the CLI runs them over a document's Markdown source, so they know
 * nothing about the DOM or the file system. Text is compared after
 * whitespace is collapsed, because HTML rendering and Markdown wrapping both
 * move line breaks around; the `markdown` mode also sets the source's markup
 * aside, and the `quote` mode drops the same characters from a quote, whose
 * code may hold them as text.
 */

/** Characters of context kept on each side of a quote. */
export const CONTEXT_LENGTH = 32

export type NormalizeMode = "plain" | "markdown" | "quote"

/**
 * A normalized text and, for every character of it, the index of the raw
 * character it came from; `offsets[text.length]` is the raw length.
 */
export type NormalizedText = { text: string; offsets: number[] }

const MARKDOWN_INLINE = new Set(["*", "_", "`", "~", "\\", "[", "]"])

/** A table's delimiter row, which renders nothing. */
const DELIMITER_ROW = /^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?$/

/** What ends a table without a blank line: a heading, a list or a fence. */
const BLOCK_START = /^(?:#{1,6}|[-+*]|\d{1,9}[.)])[ \t]|^(?:```|~~~)/

/**
 * The lines of a source that belong to a table, by the offset they start at.
 * A delimiter row under a line with a pipe makes one, and it lasts to a
 * blank line or the start of another block; a pipe anywhere else is text.
 */
function tableLines(raw: string): Map<number, "row" | "delimiter"> {
  const kinds = new Map<number, "row" | "delimiter">()
  if (!raw.includes("|")) return kinds
  let at = 0
  let above: { at: number; piped: boolean; quoted: boolean } | undefined
  let inTable = false
  for (const line of raw.split("\n")) {
    const bare = line.replace(/^[ \t>]*/, "").trimEnd()
    const quoted = /^[ \t]*>/.test(line)
    if (!bare || quoted !== above?.quoted || BLOCK_START.test(bare))
      inTable = false
    if (inTable) kinds.set(at, "row")
    else if (above?.piped && bare.includes("|") && DELIMITER_ROW.test(bare)) {
      kinds.set(above.at, "row")
      kinds.set(at, "delimiter")
      inTable = true
    }
    above = { at, piped: bare.includes("|"), quoted }
    at += line.length + 1
  }
  return kinds
}

/**
 * Collapses whitespace runs to one space and trims. In `markdown` mode it
 * also drops emphasis, code and link brackets, a link's `(url)` or `[label]`,
 * the `>`, `#` and list markers that open a line, and in a table row the
 * pipes and `<br>` between its words, so that the rendered words of a
 * paragraph or a row line up with its source. `quote` mode drops the inline
 * characters alone.
 */
export function normalizeText(
  raw: string,
  mode: NormalizeMode = "plain",
): NormalizedText {
  const text: string[] = []
  const offsets: number[] = []
  let pendingSpace = -1
  let lineStart = true
  const tables = mode === "markdown" ? tableLines(raw) : undefined
  // Inside a table row, whose pipes stand between cells, and past its first.
  let row = false
  let opened = false
  let index = 0
  const space = () => {
    if (pendingSpace < 0) pendingSpace = index
  }
  const push = (char: string, at: number) => {
    if (pendingSpace >= 0 && text.length) {
      text.push(" ")
      offsets.push(pendingSpace)
    }
    pendingSpace = -1
    text.push(char)
    offsets.push(at)
  }
  const beginLine = () => {
    const kind = tables?.get(index)
    lineStart = true
    row = kind === "row"
    opened = false
    if (kind !== "delimiter") return
    const end = raw.indexOf("\n", index)
    index = end < 0 ? raw.length : end
  }
  beginLine()
  while (index < raw.length) {
    const char = raw[index]!
    if (/\s/.test(char)) {
      space()
      index += 1
      if (char === "\n") beginLine()
      continue
    }
    if (mode !== "plain") {
      if (row) {
        if (char === "\\" && raw[index + 1] === "|") {
          push("|", index + 1)
          index += 2
          lineStart = false
          continue
        }
        const gap =
          char === "|"
            ? char
            : char === "<"
              ? /^<br\s*\/?>/i.exec(raw.slice(index, index + 8))?.[0]
              : // A table in a block quote; `>` in a cell is its text.
                char === ">" && lineStart && !opened
                ? char
                : undefined
        if (gap) {
          space()
          if (char === "|") opened = true
          index += gap.length
          continue
        }
      } else if (mode === "markdown" && lineStart) {
        // Block markers: quote, heading and list bullets, and ordered-list
        // numbers, each followed by a space or another marker.
        const rest = raw.slice(index, index + 12)
        const marker = /^(?:[>#]+|[-+*]|\d{1,9}\.)(?=\s|$)/.exec(rest)
        if (marker) {
          index += marker[0].length
          continue
        }
      }
      if (MARKDOWN_INLINE.has(char)) {
        // A link's destination follows its label: `](url)`, `](url "t")` and
        // the reference `][label]`.
        const opening = char === "]" ? raw[index + 1] : undefined
        if (opening === "(" || opening === "[") {
          const close = raw.indexOf(opening === "(" ? ")" : "]", index + 2)
          index = close < 0 ? raw.length : close + 1
          lineStart = false
          continue
        }
        index += 1
        continue
      }
    }
    lineStart = false
    push(char, index)
    index += 1
  }
  offsets.push(raw.length)
  return { text: text.join(""), offsets }
}

export type QuoteMatch = { start: number; end: number; score: number }

const commonPrefix = (a: string, b: string): number => {
  let n = 0
  while (n < a.length && n < b.length && a[n] === b[n]) n += 1
  return n
}

const commonSuffix = (a: string, b: string): number => {
  let n = 0
  while (
    n < a.length &&
    n < b.length &&
    a[a.length - 1 - n] === b[b.length - 1 - n]
  )
    n += 1
  return n
}

/** The characters of a quote that `quote` mode set aside, in order. */
const setAside = (raw: string, kept: NormalizedText): string => {
  const pushed = new Set(kept.offsets)
  let aside = ""
  for (let at = 0; at < raw.length; at += 1)
    if (!pushed.has(at) && !/\s/.test(raw[at]!)) aside += raw[at]
  return aside
}

/** Whether a text has the given characters in the given order. */
const holdsInOrder = (text: string, characters: string): boolean => {
  let from = 0
  for (const char of characters) {
    const at = text.indexOf(char, from)
    if (at < 0) return false
    from = at + char.length
  }
  return true
}

/**
 * Finds `exact` in `raw` within `[from, to)` raw offsets, preferring the
 * occurrence whose surroundings agree most with `prefix` and `suffix`. The
 * result is in raw offsets. Plain `indexOf` only: nothing from a note is
 * ever compiled into a pattern.
 */
export function findQuote(
  raw: string,
  quote: { exact: string; prefix?: string; suffix?: string },
  window: readonly [number, number] = [0, raw.length],
  mode: NormalizeMode = "plain",
): QuoteMatch | undefined {
  // Markup set aside in the source is set aside in the quote too: `max_size`
  // in a code span is text the quote kept.
  const quoted = mode === "markdown" ? "quote" : "plain"
  const kept = normalizeText(quote.exact, quoted)
  const needle = kept.text
  if (!needle) return undefined
  const aside = mode === "markdown" ? setAside(quote.exact, kept) : ""
  const haystack = normalizeText(raw, mode)
  const prefix = normalizeText(quote.prefix ?? "", quoted).text
  const suffix = normalizeText(quote.suffix ?? "", quoted).text
  const [from, to] = window
  let lo = 0
  while (lo < haystack.text.length && haystack.offsets[lo]! < from) lo += 1
  let hi = haystack.text.length
  while (hi > lo && haystack.offsets[hi - 1]! >= to) hi -= 1
  let best: QuoteMatch | undefined
  let at = haystack.text.indexOf(needle, lo)
  while (at >= 0 && at + needle.length <= hi) {
    // The context strings were trimmed by normalization, so the text on
    // either side is trimmed the same way before comparing.
    const score =
      commonSuffix(prefix, haystack.text.slice(0, at).trimEnd()) +
      commonPrefix(suffix, haystack.text.slice(at + needle.length).trimStart())
    if (
      (!best || score > best.score) &&
      // What was set aside in the quote stands in the source around the same
      // words. Without it `_id` would be found in "width".
      (!aside ||
        holdsInOrder(
          raw.slice(
            at ? haystack.offsets[at - 1]! + 1 : 0,
            // Past a space, whose offset is before the markup that ends the
            // match: `[]` in a code span leaves no word of its own.
            haystack.offsets[
              haystack.text[at + needle.length] === " "
                ? at + needle.length + 1
                : at + needle.length
            ],
          ),
          aside,
        ))
    )
      best = {
        start: haystack.offsets[at]!,
        end: haystack.offsets[at + needle.length - 1]! + 1,
        score,
      }
    at = haystack.text.indexOf(needle, at + 1)
  }
  return best
}

/** The 1-based lines a raw offset range covers. */
export function lineRange(
  raw: string,
  start: number,
  end: number,
): { startLine: number; endLine: number } {
  const count = (upto: number) => {
    let lines = 1
    for (let i = 0; i < upto && i < raw.length; i += 1)
      if (raw[i] === "\n") lines += 1
    return lines
  }
  return { startLine: count(start), endLine: count(Math.max(start, end - 1)) }
}

/**
 * JSON that can sit inside `<script type="application/json">`: every `<` is
 * escaped, so neither `</script>` nor `<!--` in a note can end the block.
 */
export const jsonForScript = (value: unknown): string =>
  JSON.stringify(value).replace(/</g, "\\u003c")
