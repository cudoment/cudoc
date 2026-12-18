import type { CheckOptions } from "./check.js"
import type { CheckRuleFinding } from "./source-rules.js"

/** Every code `checkReferences` can report. */
export const REFERENCE_ISSUE_CODES = [
  "missing-document",
  "missing-anchor",
  "missing-asset",
  "duplicate-anchor",
  "empty-anchor",
  "unstable-anchor-link",
  "missing-embed-source",
  "missing-embed-anchor",
  "invalid-embed-spec",
  "unmatched-embed-replacement",
  "unreplaceable-embed-section",
  "empty-embed-cell",
  "unportable-embed-component",
  "imported-embed-component",
  "private-embed-source",
  "excluded-embed-source",
  "embed-crosses-tabs",
  "disallowed-embed-component",
  "duplicate-embed-section",
  "cyclic-embed",
  "unmatched-tree-order",
  "table-column-count",
  "table-unclosed-code",
  "path-case-mismatch",
  "missing-translation",
  "translation-anchor-mismatch",
  "translation-visibility",
  "invalid-anchor-format",
  "missing-title",
  "empty-alt",
  "unused-asset",
  "undefined-variable",
  "undefined-link-reference",
  "unmatched-table-note",
  "forbidden-host",
  "forbidden-asset-prefix",
  "missing-asset-prefix",
  "disallowed-callout",
  "forbidden-component",
  "mdx-expression",
  "custom-rule",
] as const

export type ReferenceIssueCode = (typeof REFERENCE_ISSUE_CODES)[number]

const KNOWN_CODES: ReadonlySet<string> = new Set(REFERENCE_ISSUE_CODES)

/** Both file and library checks accept the same diagnostic options. */
export const validateSourceOptions = ({
  severity: value,
  ignore,
  cacheKey,
}: CheckOptions): Map<ReferenceIssueCode, "error" | "warning"> => {
  // Whether or not a cache is kept, so a configuration is refused alike
  // by every command.
  if (cacheKey !== undefined && typeof cacheKey !== "string")
    throw new TypeError("cudoc: check cacheKey must be a string")
  if (
    ignore !== undefined &&
    (!Array.isArray(ignore) || ignore.some((code) => !KNOWN_CODES.has(code)))
  )
    throw new TypeError("cudoc: check ignore must list known diagnostic codes")
  if (value === undefined) return new Map()
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TypeError(
      "cudoc: check severity must map diagnostic codes to error or warning",
    )
  for (const [code, level] of Object.entries(value)) {
    if (!KNOWN_CODES.has(code))
      throw new TypeError(
        `cudoc: check severity names an unknown diagnostic code "${code}"`,
      )
    if (level !== "error" && level !== "warning")
      throw new TypeError(
        `cudoc: check severity for ${code} must be error or warning`,
      )
  }
  return new Map(
    Object.entries(value) as [ReferenceIssueCode, "error" | "warning"][],
  )
}

const validPoint = (
  point: unknown,
): point is { line: number; column: number } =>
  !!point &&
  typeof point === "object" &&
  ["line", "column"].every((key) => {
    const n = (point as Record<string, unknown>)[key]
    return typeof n === "number" && Number.isSafeInteger(n) && n > 0
  })

/** Check JavaScript rule results before they reach CLI exit codes or editor ranges. */
export function validateFinding(finding: CheckRuleFinding, name: string): void {
  const invalid = (why: string): never => {
    throw new TypeError(`cudoc: check rule "${name}" returned a finding ${why}`)
  }
  if (
    !finding ||
    typeof finding.message !== "string" ||
    !finding.message.trim()
  )
    invalid("without a message")
  const { severity, position, reference, suggestions, fix } = finding
  if (severity !== undefined && severity !== "error" && severity !== "warning")
    invalid("with an invalid severity")
  if (reference !== undefined && typeof reference !== "string")
    invalid("with an invalid reference")
  if (
    suggestions !== undefined &&
    (!Array.isArray(suggestions) ||
      suggestions.some((value) => typeof value !== "string"))
  )
    invalid("with invalid suggestions")
  const validRange = (range: unknown): boolean => {
    const value = range as CheckRuleFinding["position"]
    return (
      !!value &&
      validPoint(value.start) &&
      validPoint(value.end) &&
      (value.end.line > value.start.line ||
        (value.end.line === value.start.line &&
          value.end.column >= value.start.column))
    )
  }
  if (position !== undefined && !validRange(position))
    invalid("with an invalid position")
  if (
    fix !== undefined &&
    (!fix ||
      typeof fix !== "object" ||
      typeof fix.text !== "string" ||
      (fix.range !== undefined && !validRange(fix.range)))
  )
    invalid("with an invalid fix, which takes { text, range? }")
  // Placed nowhere, a fix would be written at the start of the file, and
  // again on every run.
  if (fix !== undefined && fix.range === undefined && position === undefined)
    invalid("with a fix that has no range and no position to stand in")
}
