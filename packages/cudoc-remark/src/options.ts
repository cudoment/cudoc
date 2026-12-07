/**
 * Option resolution.
 *
 * Every option here is JSON-serializable. A bundler may hand a plugin config to
 * a worker, which rules out functions and `RegExp` objects, so syntax is
 * described with delimiter pairs and conditions with declarative selectors.
 * Behaviour that genuinely needs code goes in a custom transform instead.
 *
 * Unknown keys are rejected rather than ignored: a typo in a config that is
 * silently dropped shows up much later as missing output.
 */

import {
  resolveHeadingMetadataOptions,
  type HeadingMetadataOptions,
  type ResolvedHeadingMetadataOptions,
  type Transform,
  type TransformState,
} from "@cudoment/cudoc"
import {
  resolveBadgeOptions,
  type BadgeOptions,
  type ResolvedBadgeOptions,
} from "./transforms/badge.js"
import {
  resolveTableColumnLayoutOptions,
  resolveTableColumnWidthOptions,
  type ResolvedTableColumnLayoutOptions,
  type ResolvedTableColumnWidthOptions,
  type TableColumnLayoutOptions,
  type TableColumnWidthOptions,
} from "./transforms/table-column-layout/index.js"
import {
  resolveTocOptions,
  type ResolvedTocOptions,
  type TocOptions,
} from "./toc.js"
import type { Toc } from "./toc.js"
import {
  resolveLinkReferences,
  resolveSyntax,
  resolveVariables,
  type DocumentOptions,
} from "@cudoment/cudoc/document"
import {
  resolveCalloutElement,
  resolveTabElements,
  type CalloutElement,
  type TabElements,
} from "@cudoment/cudoc/present"

export type CudocState = TransformState & {
  toc: Toc
}

/** A feature is off when `false`, on with defaults when `true` or omitted. */
export type FeatureOption<Options> = boolean | Options | undefined

export type CudocRemarkOptions = Pick<
  DocumentOptions,
  | "syntax"
  | "host"
  | "format"
  | "calloutTypes"
  | "components"
  | "headingIds"
  | "ignoreDiagnostics"
  | "variables"
  | "linkReferences"
  | "componentUrlAttributes"
> & {
  /**
   * The site's own components to draw tabs with, on an MDX host; `false`
   * draws cudoc's own. The `docs` host defaults to `Tabs` and `TabsContent`.
   */
  tabElements?: TabElements | false
  /**
   * The site's own component to draw callouts with, on an MDX host;
   * `false` draws cudoc's own. The `docs` host defaults to `Infobox`.
   */
  calloutElement?: CalloutElement | false
  /** List syntax inside table cells. */
  tableCellList?: boolean
  /** Anchor id and badge written in a heading. */
  headingMetadata?: FeatureOption<HeadingMetadataOptions>
  /** Badge syntax in ordinary prose. */
  badge?: FeatureOption<BadgeOptions>
  /** Table of contents collection and export. Off unless configured. */
  toc?: FeatureOption<TocOptions>
  /** Column layout rules, applied in order. Empty by default. */
  tableColumnLayout?: TableColumnLayoutOptions[]
  /** Minimum column widths by header text, applied before the layout rules. */
  tableColumnWidths?: TableColumnWidthOptions[]
  /** Extra transforms, run alongside the built-in ones. */
  transforms?: {
    pre?: Transform<CudocState>[]
    post?: Transform<CudocState>[]
  }
}

export type ResolvedCudocRemarkOptions = {
  tableCellList: boolean
  headingMetadata: ResolvedHeadingMetadataOptions | null
  badge: ResolvedBadgeOptions | null
  toc: ResolvedTocOptions | null
  tableColumnLayout: ResolvedTableColumnLayoutOptions[]
  tableColumnWidths: ResolvedTableColumnWidthOptions[]
  transforms: {
    pre: Transform<CudocState>[]
    post: Transform<CudocState>[]
  }
}

const KNOWN_KEYS = new Set([
  "syntax",
  "host",
  "format",
  "calloutTypes",
  "components",
  "headingIds",
  "tableCellList",
  "headingMetadata",
  "badge",
  "toc",
  "tableColumnLayout",
  "tableColumnWidths",
  "ignoreDiagnostics",
  "variables",
  "linkReferences",
  "componentUrlAttributes",
  "tabElements",
  "calloutElement",
  "transforms",
])

const assertKnownKeys = (options: object) => {
  const unknown = Object.keys(options).filter((key) => !KNOWN_KEYS.has(key))
  if (unknown.length > 0) {
    throw new TypeError(
      `cudoc: unknown option${unknown.length > 1 ? "s" : ""} ${unknown
        .map((key) => `"${key}"`)
        .join(", ")}. Known options: ${[...KNOWN_KEYS].join(", ")}`,
    )
  }
}

/**
 * Resolves a feature that is on by default.
 *
 * `false` disables it, `true` or an absent value takes the defaults, and an
 * object is the caller's configuration.
 */
const resolveFeature = <Options, Resolved>(
  value: FeatureOption<Options>,
  resolve: (options?: Options) => Resolved,
): Resolved | null => {
  if (value === false) return null
  if (value === true || value === undefined) return resolve()
  return resolve(value)
}

export const resolveOptions = (
  options: CudocRemarkOptions = {},
): ResolvedCudocRemarkOptions => {
  if (typeof options !== "object" || options === null) {
    throw new TypeError("cudoc: options must be an object")
  }
  assertKnownKeys(options)
  if (options.syntax !== undefined) {
    resolveSyntax(options.syntax)
    // A component option owns its feature; `syntax` may still choose the
    // syntax of every other one, which applies where cudoc normalizes.
    for (const [feature, legacy] of [
      ["headingAnchor", "headingMetadata"],
      ["badge", "badge"],
      ["tableCellList", "tableCellList"],
    ] as const) {
      if (
        (options.syntax as Record<string, unknown>)[feature] !== undefined &&
        options[legacy] !== undefined
      )
        throw new TypeError(
          `cudoc: configure ${feature} through syntax or ${legacy}, not both`,
        )
    }
  }

  resolveVariables(options.variables)
  resolveLinkReferences(options.linkReferences)
  resolveTabElements(options.tabElements)
  resolveCalloutElement(options.calloutElement)

  if (
    options.tableColumnLayout !== undefined &&
    !Array.isArray(options.tableColumnLayout)
  ) {
    throw new TypeError("tableColumnLayout must be an array of rules")
  }

  if (
    options.tableColumnWidths !== undefined &&
    !Array.isArray(options.tableColumnWidths)
  ) {
    throw new TypeError("tableColumnWidths must be an array of rules")
  }

  return {
    tableCellList: options.tableCellList !== false,
    headingMetadata: resolveFeature(
      options.headingMetadata,
      resolveHeadingMetadataOptions,
    ),
    badge: resolveFeature(options.badge, resolveBadgeOptions),
    // A host usually builds its own table of contents, so this one stays off
    // until it is asked for.
    toc:
      options.toc === undefined || options.toc === false
        ? null
        : resolveFeature(options.toc, resolveTocOptions),
    tableColumnLayout: (options.tableColumnLayout ?? []).map((rule, index) =>
      resolveTableColumnLayoutOptions(rule, `tableColumnLayout[${index}]`),
    ),
    tableColumnWidths: (options.tableColumnWidths ?? []).map((rule, index) =>
      resolveTableColumnWidthOptions(rule, `tableColumnWidths[${index}]`),
    ),
    transforms: {
      pre: options.transforms?.pre ?? [],
      post: options.transforms?.post ?? [],
    },
  }
}
