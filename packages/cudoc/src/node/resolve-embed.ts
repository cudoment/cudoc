import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import type { Root } from "mdast"
import { fromHtml } from "hast-util-from-html"
import { parse as parseYaml } from "yaml"
import {
  collectSections,
  type CollectedSection,
  type SectionSelection,
} from "../sections.js"
import {
  referencedCharacter,
  componentUrlAttributes,
  idToken,
  nodeText,
  visibleHeadingText,
  type DocumentNode,
} from "../document.js"
import {
  findHeadingByAnchorId,
  findParentHeading,
  getHeadingAnchorId,
} from "../internal/core/query/sections.js"
import { TREE_CLASS, TREE_KIND, TREE_PRINT_ATTRIBUTE } from "../paged.js"
import type { Library, StoredDocument } from "./library.js"
import { sourceFileOf } from "./roots.js"
import { hash } from "./storage.js"
import {
  compareCodePoints,
  compareNames,
  documentName,
  hierarchyOf,
  nfc,
} from "./tree.js"
/**
 * How a tree names and sorts documents, for a consumer that lists documents
 * the way a tree embed does, such as an export's navigation.
 */
export { compareNames, documentName, NameMap, nfc } from "./tree.js"
import { parseSrcSet } from "./local-target.js"
import { matchedRules, sectionText, transformedSection } from "./replace.js"
import { embedSections } from "./embed-sections.js"
import {
  copiedSections,
  embedTraces,
  holdsTabs,
  tabOf,
  unportableComponents,
  type EmbedProvenanceFence,
} from "./embed-trace.js"
import {
  EXTERNAL_URL,
  componentId,
  decodeComponent,
  declaredIds,
  documentIndex,
  idsInNode,
} from "./references.js"

export type Replacement = {
  find: string
  replace: string
  regex?: boolean
  flags?: string
}
/**
 * Where a table cell's text comes from.
 *
 * `title`, `summary` and `parent` read the row's section; the coordinate form
 * reads one cell of one table inside it, counting tables after those whose
 * header row names a heading in `skipTablesWithHeaders`; `extractor` names a
 * function the collection config registered.
 */
export type CellValue =
  | "title"
  | "summary"
  | "parent"
  | {
      table?: number
      row: number
      column: number
      skipTablesWithHeaders?: string[]
    }
  | { extractor: string }
/** Where a cell links to: the row's section, the heading above it, or its document. */
export type CellLink = "section" | "parent" | "document"
export type TableColumn =
  | "title"
  | "link"
  | "summary"
  | {
      header?: string
      value: CellValue
      link?: CellLink
      /** A CSS length written onto the header cell's `style` as `min-width`. */
      minWidth?: string
    }
/**
 * A tree of documents and their headings: a document's children are the
 * documents of the folder it stands for, and with `headings` its sections.
 */
export type TreeRender = {
  type: "tree"
  /** Levels whose items start unfolded on the web. Default 1. */
  open?: number
  /** Levels the print HTML, the PDF and Word show. Default: every level. */
  print?: number
  /** Levels the tree holds. Default: every level. */
  depth?: number
  /**
   * Heading levels under each document's title that become its children:
   * 1 takes `##`, 2 takes `##` and `###`, up to 5. Default 0, documents only.
   */
  headings?: number
  /** Names the first level puts first, in order; `...` stands for the rest. */
  order?: string[]
  /** What one line shows, joined with `separator`. Default `[link, summary]`. */
  columns?: TableColumn[]
  /** The text between a line's columns. Default ` · `. */
  separator?: string
}
export type EmbedSpec = {
  sources: string[]
  select?: SectionSelection
  render?: "section" | { type: "table"; columns?: TableColumn[] } | TreeRender
  replace?: Replacement[]
}
/**
 * A named embed configuration a fence calls with `preset: name`. Every key
 * is the fence's own, and any key a fence writes replaces the preset's whole.
 */
export type EmbedPreset = Partial<EmbedSpec>
/** The presets a collection registers, by name. */
export type EmbedPresets = Record<string, EmbedPreset>
/**
 * What `resolveEmbed` takes: an embed, or one that calls a preset of the
 * library's `embedPresets` by name, its own keys replacing the preset's.
 */
export type EmbedInput = EmbedSpec | (EmbedPreset & { preset: string })
export type EmbedContext = { documentId: string; prefix?: string }
/** How a spliced node was made: copied text, a table of rows, or a tree. */
export type EmbeddedRender = "section" | "table" | "tree"

/** One line of a tree: a document, or a heading inside one. */
export type TreeNode = {
  /** The document id, followed by `#` and the anchor for a heading. */
  id: string
  kind: "document" | "heading"
  documentId: string
  /** The heading's anchor; absent on a document. */
  anchorId?: string
  /**
   * A document's file name without the extension, the folder's name for an
   * index document, or a heading's text; in NFC. `order` matches it.
   */
  name: string
  /** The document's `#` title, else its `title` front matter, else its name; a heading's text. */
  title: string
  /** The node's own address: the document route, plus the anchor for a heading. */
  url: string
  /** The library path of the document the node is or is in. */
  sourcePath: string
  /** 1 for the first level. */
  level: number
  /** One cell per column, empty ones included. */
  cells: ExtractedCell[]
  children: TreeNode[]
}

/**
 * What a cell shows: text, and a link when the column or extractor gives one.
 * A copied cell or an extractor result may carry inline nodes, `nodes`,
 * when they are only text, code, emphasis, links and breaks, so its
 * formatting survives; their addresses are still the source document's.
 */
export type ExtractedCell = { text: string; url?: string; nodes?: unknown[] }

/** The inline nodes a copied cell may keep: formatting, never a component. */
const KEPT_CELL_NODES = new Set([
  "text",
  "inlineCode",
  "emphasis",
  "strong",
  "delete",
  "link",
  "break",
])

/**
 * The node each copy made by `copyTracked` was made from. A node an inner
 * embed already placed on the page is known by identity, so the copy a cell
 * takes of a row's nodes must still be known as placed.
 */
const copiedFrom = new WeakMap<object, object>()

/** A deep copy whose every object remembers the one it was copied from. */
const copyTracked = <T>(value: T): T => {
  const copy = structuredClone(value)
  const link = (from: unknown, to: unknown) => {
    if (!from || typeof from !== "object") return
    copiedFrom.set(to as object, from)
    for (const key of Object.keys(from))
      link(
        (from as Record<string, unknown>)[key],
        (to as Record<string, unknown>)[key],
      )
  }
  link(value, copy)
  return copy
}

/**
 * A link whose fragment a copy renamed to the copy's own id, with the
 * fragment as its source wrote it. A table that reads the link out of the
 * copy holds no such id, so it points the link at the source document.
 */
const renamedFragments = new WeakMap<
  object,
  { route: string; url: string; kept?: boolean }
>()

/** The renamed fragment `node`, or the node it was copied from, carries. */
const renamedFragment = (node: object) => {
  for (
    let current: object | undefined = node;
    current;
    current = copiedFrom.get(current)
  ) {
    const found = renamedFragments.get(current)
    if (found) return found
  }
  return undefined
}

/** Whether `node`, or the node it was copied from, is in `placed`. */
const isPlaced = (placed: WeakSet<object>, node: object): boolean => {
  for (
    let current: object | undefined = node;
    current;
    current = copiedFrom.get(current)
  )
    if (placed.has(current)) return true
  return false
}

/** Extractors return unknown[] and may not have used a Markdown parser. */
function inlineNode(value: unknown, inLink = false): value is DocumentNode {
  if (!value || typeof value !== "object") return false
  const n = value as DocumentNode
  if (!KEPT_CELL_NODES.has(n.type)) return false
  if (n.type === "text" || n.type === "inlineCode")
    return typeof n.value === "string" && !n.children
  if (n.type === "break") return !n.children
  if (n.type === "link" && (inLink || typeof n.url !== "string")) return false
  return (
    Array.isArray(n.children) &&
    n.children.every((child) => inlineNode(child, inLink || n.type === "link"))
  )
}

/** The cell's inline nodes when every one is formatting, or else nothing. */
const formattedCell = (cell: DocumentNode): unknown[] | undefined => {
  let plain = true
  let formatted = false
  visitNodes(cell, (node) => {
    if (node === cell) return
    if (!KEPT_CELL_NODES.has(node.type)) plain = false
    else if (node.type !== "text") formatted = true
  })
  return plain && formatted ? copyTracked(cell.children) : undefined
}
/** One row of an extracted table: the selected section and where it sits. */
export type EmbedRow = {
  document: StoredDocument
  section: { anchorId?: string; title: string; tree: Root }
  /** The nearest heading above the section that is shallower than it. */
  parent?: { title: string; anchorId?: string }
  /** The row section's own address. */
  url: string
}
/**
 * A function the collection config registers to compute a cell. Its
 * identity enters the library configuration, so changing what the function
 * returns for the same input invalidates prepared embeds. The identity is
 * `version` when one is given, and otherwise a hash of the `extract`
 * function's source together with the contents of the files in `sources`.
 *
 * In a tree, `node` is the line being computed. Its children are complete,
 * cells included, because a tree computes its deepest lines first, so a value
 * that totals the levels below, such as the open tasks under a node, adds up
 * what `node.children` hold. Its own `cells` are filled after every column
 * has run.
 *
 * An extractor may read the whole `context.library`, so a block that names it
 * is resolved again after any change. One made by {@link rowExtractor} depends
 * only on the row, the column, the page's `documentId` and, in a tree, the
 * `node`, so the block is resolved again only when a document it reads
 * changes.
 */
export type TableExtractor = {
  /**
   * Names the extractor's behavior by hand, and when given is its whole
   * identity: `sources` and the function's source are then not read. Optional.
   */
  version?: string
  /**
   * Paths of files the function reads or imports, relative to the working
   * directory, whose contents are hashed into its identity so that editing
   * one marks prepared embeds stale. Used when `version` is not given.
   */
  sources?: string[]
  extract: (
    row: EmbedRow,
    context: {
      library: Library
      documentId: string
      column: TableColumn
      node?: TreeNode
    },
  ) => string | ExtractedCell | undefined
}
/** What a row extractor is handed beside the row: no `library`. */
export type TableExtractorContext = {
  documentId: string
  column: TableColumn
  node?: TreeNode
}
/**
 * Marks the `extract` function {@link rowExtractor} makes. A registered
 * symbol, so two installed copies of cudoc recognise each other's extractors.
 * It sits on the wrapper rather than on the object or the caller's function:
 * spreading the object keeps it, replacing `extract` drops it, and the
 * caller's own function registered elsewhere stays unrestricted.
 */
const ROW_EXTRACTOR = Symbol.for("@cudoment/cudoc/row-extractor")

/**
 * A {@link TableExtractor} whose cell depends only on the row. `extract` is
 * type checked against a context without `library`. The returned extractor
 * wraps it in a new function that hands it only `documentId`, `column` and
 * `node`, so it cannot read what would leave a reused block stale, however
 * the wrapper is called. The result has exactly the `TableExtractor` shape.
 */
export function rowExtractor(extractor: {
  version?: string
  sources?: string[]
  extract: (
    row: EmbedRow,
    context: TableExtractorContext,
  ) => string | ExtractedCell | undefined
}): TableExtractor {
  const problem = extractorProblem(extractor)
  if (problem) throw new Error(`cudoc: rowExtractor needs ${problem}`)
  const callback = extractor.extract
  const extract: TableExtractor["extract"] = (row, context) => {
    const handed: TableExtractorContext = {
      documentId: context.documentId,
      column: context.column,
    }
    if (context.node !== undefined) handed.node = context.node
    return callback(row, handed)
  }
  Object.defineProperty(extract, ROW_EXTRACTOR, { value: true })
  // The wrapper's own text is the same for every extractor, so the identity
  // reads the caller's function.
  Object.defineProperty(extract, WRAPPED_EXTRACTOR, { value: callback })
  return {
    ...(extractor.version !== undefined ? { version: extractor.version } : {}),
    // With a version, `sources` is never read.
    ...(extractor.version === undefined && extractor.sources !== undefined
      ? { sources: extractor.sources }
      : {}),
    extract,
  }
}

/**
 * The caller's function a {@link rowExtractor} wrapper calls, registered as
 * `ROW_EXTRACTOR` is, so a copy of cudoc that collects reads the function
 * another copy wrapped.
 */
const WRAPPED_EXTRACTOR = Symbol.for("@cudoment/cudoc/row-extractor-callback")

/** What is wrong with an extractor's shape, or `undefined`. */
export function extractorProblem(
  extractor: TableExtractor,
): string | undefined {
  if (!extractor || typeof extractor.extract !== "function")
    return "an extract function"
  if (
    extractor.version !== undefined &&
    (typeof extractor.version !== "string" || !extractor.version)
  )
    return "version, when given, to be a non-empty string"
  // A version is the whole identity, so `sources` is read, and must be a
  // list of files, only without one.
  if (
    extractor.version === undefined &&
    extractor.sources !== undefined &&
    (!Array.isArray(extractor.sources) ||
      extractor.sources.some((file) => typeof file !== "string" || !file))
  )
    return "sources, when given, to be a list of file paths"
  return undefined
}

/**
 * What identifies an extractor in the library configuration: its `version`
 * when it has one, and otherwise a hash of the source of its function and of
 * the contents of the files in `sources`. A listed file that cannot be read
 * is an error, since a fingerprint that skipped it could never go stale.
 */
export function extractorFingerprint(
  name: string,
  extractor: TableExtractor,
): string {
  if (extractor.version !== undefined) return extractor.version
  const wrapped = (extractor.extract as unknown as Record<symbol, unknown>)[
    WRAPPED_EXTRACTOR
  ] as ((...args: never[]) => unknown) | undefined
  const files = (extractor.sources ?? []).map((file) => {
    try {
      // The bytes, which no decoding makes two files alike.
      return [
        file,
        crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex"),
      ]
    } catch (cause) {
      throw new Error(
        `cudoc: extractor "${name}" lists the source file ${file}, which cannot be read`,
        { cause },
      )
    }
  })
  return `fn:${hash(JSON.stringify([String(wrapped ?? extractor.extract), files]))}`
}

/**
 * Whether an extractor was made by {@link rowExtractor}: its `extract` is the
 * wrapper that factory made. Collection and resolution both decide with this,
 * so the configuration hash and a block's dependencies always agree. Any
 * property the extractor object carries, `scope` included, plays no part.
 */
export function isRowExtractor(extractor: TableExtractor | undefined): boolean {
  return (
    typeof extractor?.extract === "function" &&
    Object.hasOwn(extractor.extract, ROW_EXTRACTOR)
  )
}

const SPEC_KEYS = ["sources", "select", "render", "replace"]
const FENCE_KEYS = [...SPEC_KEYS, "preset"]
const TABLE_KEYS = ["type", "columns"]
const TREE_KEYS = [
  "type",
  "open",
  "print",
  "depth",
  "headings",
  "order",
  "columns",
  "separator",
]
/** The `order` entry that stands for every name the list does not give. */
const REST = "..."
const SELECTION_KEYS = ["anchors", "titles", "depth", "includeChildren"]
const REPLACEMENT_KEYS = ["find", "replace", "regex", "flags"]
const COLUMN_KEYS = ["header", "value", "link", "minWidth"]
const CELL_KEYS = ["table", "row", "column", "skipTablesWithHeaders"]
const SHORTHAND_COLUMNS = ["title", "link", "summary"]
const CELL_LINKS = ["section", "parent", "document"]
/** A CSS length a header cell can carry: a number and a unit, nothing else. */
const CSS_LENGTH = /^\d+(?:\.\d+)?(?:px|rem|em|ch|%)$/

const validateColumn = (column: unknown, at: string) => {
  if (typeof column === "string") {
    if (!SHORTHAND_COLUMNS.includes(column))
      throw new Error(
        `cudoc: ${at}: unknown column "${column}". Known columns: ${SHORTHAND_COLUMNS.join(", ")}, or a mapping with value`,
      )
    return
  }
  if (!column || typeof column !== "object" || Array.isArray(column))
    throw new Error(`cudoc: ${at} must be a column name or a mapping`)
  const entry = column as Record<string, unknown>
  for (const key of Object.keys(entry))
    if (!COLUMN_KEYS.includes(key))
      throw new Error(
        `cudoc: ${at}: unknown key "${key}". Known keys: ${COLUMN_KEYS.join(", ")}`,
      )
  if (entry.header !== undefined && typeof entry.header !== "string")
    throw new Error(`cudoc: ${at}.header must be a string`)
  if (entry.link !== undefined && !CELL_LINKS.includes(entry.link as string))
    throw new Error(`cudoc: ${at}.link must be one of ${CELL_LINKS.join(", ")}`)
  if (
    entry.minWidth !== undefined &&
    (typeof entry.minWidth !== "string" || !CSS_LENGTH.test(entry.minWidth))
  )
    throw new Error(
      `cudoc: ${at}.minWidth must be a CSS length such as 120px or 8rem`,
    )
  const value = entry.value
  if (typeof value === "string") {
    if (!["title", "summary", "parent"].includes(value))
      throw new Error(
        `cudoc: ${at}.value: unknown value "${value}". Known values: title, summary, parent, a cell coordinate mapping, or { extractor }`,
      )
    return
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`cudoc: ${at}.value is required`)
  const cell = value as Record<string, unknown>
  if ("extractor" in cell) {
    if (Object.keys(cell).length !== 1 || typeof cell.extractor !== "string")
      throw new Error(
        `cudoc: ${at}.value.extractor must be a name and nothing else`,
      )
    return
  }
  for (const key of Object.keys(cell))
    if (!CELL_KEYS.includes(key))
      throw new Error(
        `cudoc: ${at}.value: unknown key "${key}". Known keys: ${CELL_KEYS.join(", ")}, or extractor`,
      )
  for (const key of ["row", "column"])
    if (!Number.isInteger(cell[key]) || (cell[key] as number) < 0)
      throw new Error(
        `cudoc: ${at}.value.${key} must be a non-negative integer`,
      )
  if (
    cell.table !== undefined &&
    (!Number.isInteger(cell.table) || (cell.table as number) < 0)
  )
    throw new Error(`cudoc: ${at}.value.table must be a non-negative integer`)
  if (
    cell.skipTablesWithHeaders !== undefined &&
    (!Array.isArray(cell.skipTablesWithHeaders) ||
      cell.skipTablesWithHeaders.some((h) => typeof h !== "string"))
  )
    throw new Error(`cudoc: ${at}.value.skipTablesWithHeaders must be strings`)
}

const validateTree = (render: Record<string, unknown>) => {
  const count = (key: string, least: number, most?: number) => {
    const value = render[key]
    if (value === undefined) return
    if (
      !Number.isInteger(value) ||
      (value as number) < least ||
      (most !== undefined && (value as number) > most)
    )
      throw new Error(
        `cudoc: render.${key} must be ${
          most === undefined
            ? `an integer of at least ${least}`
            : `an integer from ${least} to ${most}`
        }`,
      )
  }
  count("open", 0)
  count("print", 1)
  count("depth", 1)
  count("headings", 0, 5)
  if (
    render.separator !== undefined &&
    (typeof render.separator !== "string" || !render.separator)
  )
    throw new Error("cudoc: render.separator must be a non-empty string")
  const order = render.order
  if (order === undefined) return
  if (
    !Array.isArray(order) ||
    order.some((name) => typeof name !== "string" || !name.trim())
  )
    throw new Error("cudoc: render.order must be a list of names")
  const seen = new Set<string>()
  for (const name of order as string[]) {
    const key = nfc(name)
    if (seen.has(key))
      throw new Error(
        name === REST
          ? `cudoc: render.order has ${REST} twice; it stands for every name not listed, once`
          : `cudoc: render.order names "${name}" twice`,
      )
    seen.add(key)
  }
}

/**
 * Validates the presets a collection registers: each name is a non-empty
 * string and each preset a mapping that, with `sources` filled in when it
 * has none, is a valid embed. Returns them in name order, so the hash does
 * not depend on how a configuration lists them.
 */
export function checkEmbedPresets(presets: unknown): EmbedPresets {
  if (!presets || typeof presets !== "object" || Array.isArray(presets))
    throw new Error("cudoc: embedPresets must map names to embed presets")
  const checked: EmbedPresets = Object.create(null)
  for (const name of Object.keys(presets).sort()) {
    const preset = (presets as Record<string, unknown>)[name]
    if (!name.trim())
      throw new Error("cudoc: an embed preset needs a non-empty name")
    if (!preset || typeof preset !== "object" || Array.isArray(preset))
      throw new Error(`cudoc: embed preset "${name}" must be a mapping`)
    for (const key of Object.keys(preset))
      if (!SPEC_KEYS.includes(key))
        throw new Error(
          `cudoc: embed preset "${name}": unknown key "${key}". Known keys: ${SPEC_KEYS.join(", ")}`,
        )
    try {
      parseEmbedSpec(
        JSON.stringify({
          sources: ["preset"],
          ...(preset as object),
        }),
      )
    } catch (cause) {
      throw new Error(
        `cudoc: embed preset "${name}" is not valid: ${(cause as Error).message.replace(/^cudoc: /, "")}`,
        { cause },
      )
    }
    checked[name] = preset as EmbedPreset
  }
  return checked
}

/**
 * Parses a fence's YAML into an embed. A fence that writes `preset: name`
 * starts from that preset in `presets`, and every key the fence writes
 * replaces the preset's key as a whole; the merged result is then validated
 * as any embed is, and carries no `preset` key.
 */
export function parseEmbedSpec(
  value: string,
  presets?: EmbedPresets,
): EmbedSpec {
  let spec = parseYaml(value, { maxAliasCount: 100 })
  if (!spec || typeof spec !== "object" || Array.isArray(spec))
    throw new Error("cudoc: embed must be a YAML mapping")
  for (const key of Object.keys(spec))
    if (!FENCE_KEYS.includes(key))
      throw new Error(
        `cudoc: unknown embed option "${key}". Known options: ${FENCE_KEYS.join(", ")}`,
      )
  if ("preset" in spec) {
    const { preset: name, ...own } = spec
    if (typeof name !== "string" || !name)
      throw new Error("cudoc: preset must be the name of an embed preset")
    const known = Object.keys(presets ?? {})
    if (!presets || !Object.hasOwn(presets, name))
      throw new Error(
        `cudoc: unknown embed preset "${name}". ${
          known.length
            ? `Known presets: ${known.join(", ")}`
            : "No embedPresets are configured"
        }`,
      )
    spec = { ...structuredClone(presets[name]), ...own }
  }
  if (
    !Array.isArray(spec.sources) ||
    !spec.sources.length ||
    spec.sources.some((s: unknown) => typeof s !== "string" || !s)
  )
    throw new Error("cudoc: embed sources must be a non-empty string array")
  if (spec.render !== undefined && spec.render !== "section") {
    if (
      !spec.render ||
      typeof spec.render !== "object" ||
      Array.isArray(spec.render) ||
      !["table", "tree"].includes(spec.render.type)
    )
      throw new Error(
        'cudoc: render must be "section" or a mapping with type: table or type: tree',
      )
    const known = spec.render.type === "tree" ? TREE_KEYS : TABLE_KEYS
    for (const key of Object.keys(spec.render))
      if (!known.includes(key))
        throw new Error(
          `cudoc: render: unknown key "${key}". Known keys: ${known.join(", ")}`,
        )
    if (spec.render.columns !== undefined) {
      if (!Array.isArray(spec.render.columns) || !spec.render.columns.length)
        throw new Error("cudoc: render.columns must be a non-empty array")
      spec.render.columns.forEach((column: unknown, index: number) =>
        validateColumn(column, `render.columns[${index}]`),
      )
    }
    if (spec.render.type === "tree") {
      validateTree(spec.render)
      // A tree copies no section text, so neither would change anything,
      // and an author who wrote one expects it to.
      if (spec.select !== undefined)
        throw new Error(
          "cudoc: select does not apply to a tree; its levels come from folders, and render.headings adds sections",
        )
      if (spec.replace !== undefined)
        throw new Error(
          "cudoc: replace does not apply to a tree, which copies no section text",
        )
    }
  }
  if (spec.select) {
    if (typeof spec.select !== "object" || Array.isArray(spec.select))
      throw new Error("cudoc: select must be a mapping")
    for (const key of Object.keys(spec.select))
      if (!SELECTION_KEYS.includes(key))
        throw new Error(
          `cudoc: unknown selection "${key}". Known selections: ${SELECTION_KEYS.join(", ")}`,
        )
    if (
      spec.select.includeChildren !== undefined &&
      typeof spec.select.includeChildren !== "boolean"
    )
      throw new Error("cudoc: includeChildren must be boolean")
    for (const key of ["anchors", "titles"])
      if (
        spec.select[key] !== undefined &&
        (!Array.isArray(spec.select[key]) ||
          spec.select[key].some((v: unknown) => typeof v !== "string"))
      )
        throw new Error(`cudoc: select.${key} must be strings`)
  }
  if (spec.replace !== undefined) {
    if (!Array.isArray(spec.replace))
      throw new Error("cudoc: replace must be an array of rules")
    spec.replace.forEach((rule: Replacement, index: number) => {
      const at = `replace[${index}]`
      if (!rule || typeof rule !== "object" || Array.isArray(rule))
        throw new Error(`cudoc: ${at} must be a mapping`)
      // Rejected rather than ignored, for the same reason the two levels above
      // reject theirs: `regexp` instead of `regex` silently turns a pattern
      // into a literal that matches nothing, and nothing later says so.
      for (const key of Object.keys(rule))
        if (!REPLACEMENT_KEYS.includes(key))
          throw new Error(
            `cudoc: ${at}: unknown key "${key}". Known keys: ${REPLACEMENT_KEYS.join(", ")}`,
          )
      if (typeof rule.find !== "string" || !rule.find)
        throw new Error(`cudoc: ${at}.find must be a non-empty string`)
      if (typeof rule.replace !== "string")
        throw new Error(`cudoc: ${at}.replace must be a string`)
      if (rule.regex !== undefined && typeof rule.regex !== "boolean")
        throw new Error(`cudoc: ${at}.regex must be true or false`)
      if (rule.flags !== undefined) {
        if (typeof rule.flags !== "string")
          throw new Error(`cudoc: ${at}.flags must be a string`)
        if (!rule.regex)
          throw new Error(
            `cudoc: ${at}.flags has no effect without regex: true`,
          )
      }
    })
  }
  return spec
}

/** A YAML parser error carries where it gave up; a validation error does not. */
type Located = { linePos?: [{ line: number; col: number }, ...unknown[]] }

/**
 * Parses one fenced block, naming the document and block when it fails.
 *
 * A bare YAML error reads `Missing closing "quote at line 3, column 24` and
 * stops there, which is a poor thing to hand an author: line 3 of which block
 * of which document? Every caller that walks fenced blocks knows both, so the
 * context is attached here instead of being repeated at each of them.
 */
export function parseEmbedBlock(
  value: string,
  documentId: string,
  number?: number,
  presets?: EmbedPresets,
): EmbedSpec {
  try {
    return parseEmbedSpec(value, presets)
  } catch (cause) {
    const at = (cause as Located).linePos?.[0]
    const where = [
      documentId,
      number === undefined ? "embed block" : `embed block ${number}`,
      at && `line ${at.line}, column ${at.col}`,
    ]
      .filter(Boolean)
      .join(", ")
    // The parser repeats its coordinate inside the message; `where` already
    // carries it, and saying it twice reads like two different places.
    const message = (cause as Error).message
      .replace(/^cudoc: /, "")
      .split("\n")[0]
      .replace(/\s*at line \d+, column \d+:?\s*$/, "")
      .trim()
    throw new Error(`cudoc: ${where}: ${message}`, { cause })
  }
}

/**
 * What a source names, read without looking anything up: the library path it
 * spells, relative to `from` or from the top with a leading `/`, and its
 * anchor, percent-decoded. A URL, a backslash and a climb out of the library
 * fail here.
 */
const sourcePath = (
  reference: string,
  from: string,
): { pathname: string; target: string; anchor?: string } => {
  const hash = reference.indexOf("#")
  const pathname = hash < 0 ? reference : reference.slice(0, hash)
  let anchor: string | undefined
  try {
    anchor =
      hash < 0 ? undefined : decodeURIComponent(reference.slice(hash + 1))
  } catch {
    throw new Error(
      `cudoc: embed source has a malformed percent-escape: ${reference}`,
    )
  }
  if (/^[a-z][\w+.-]*:/i.test(pathname) || pathname.includes("\\"))
    throw new Error(
      `cudoc: embed source must be a local document: ${reference}`,
    )
  const target = pathname
    ? pathname.startsWith("/")
      ? pathname.slice(1)
      : path.posix.join(path.posix.dirname(from), pathname)
    : from
  const id = target.replace(/\.mdx?$/i, "")
  if (id === ".." || id.startsWith("../"))
    throw new Error(`cudoc: embed source escapes root: ${reference}`)
  return { pathname, target, ...(anchor === undefined ? {} : { anchor }) }
}

export function resolveDocumentReference(
  library: Library,
  reference: string,
  from: string,
): { document: StoredDocument; anchor?: string } {
  const { target, anchor } = sourcePath(reference, from)
  const id = target.replace(/\.mdx?$/i, "")
  const document = documentIndex(library).byId.get(id)
  if (!document)
    throw new Error(
      `cudoc: missing document ${reference} referenced from ${from}`,
    )
  return { document, anchor }
}

/**
 * Whether a tree on `page` lists private documents: only when the page is
 * private itself. One that names no collected document counts as public.
 */
const listsPrivate = (library: Library, page: string): boolean =>
  documentIndex(library).byId.get(page)?.private === true

/** Where a tree starts: the documents of a folder, or one document or section. */
export type TreeSource =
  | { folder: string; documents: StoredDocument[] }
  | { document: StoredDocument; anchor?: string }

/**
 * Reads one source of a tree. A path ending in `/` names a folder, and the
 * documents directly below it become the tree's first level; any other path
 * names a document, or with `#anchor` one of its sections, as for any embed.
 * Ids are matched in NFC, so a source names a document whose file name is
 * stored in NFD. A folder holding no document fails, and so does a document
 * path that is really a folder, with a hint to add the `/`. Given `page`,
 * the document the tree lands on, a folder whose documents are all private
 * fails too unless that page is private, since the tree leaves them out.
 */
export function resolveTreeSource(
  library: Library,
  reference: string,
  from: string,
  page?: string,
): TreeSource {
  const { pathname, target, anchor } = sourcePath(reference, from)
  const hierarchy = hierarchyOf(library)
  if (pathname.endsWith("/")) {
    if (anchor !== undefined)
      throw new Error(`cudoc: a folder source takes no anchor: ${reference}`)
    const normal = path.posix.normalize(target || ".").replace(/\/+$/, "")
    if (normal === ".." || normal.startsWith("../"))
      throw new Error(`cudoc: embed source escapes root: ${reference}`)
    const folder = normal === "." ? "" : normal
    const documents = hierarchy.below(folder)
    if (!documents.length)
      throw new Error(
        `cudoc: no documents in folder ${reference} referenced from ${from}`,
      )
    if (
      page !== undefined &&
      !listsPrivate(library, page) &&
      documents.every((document) => document.private)
    )
      throw new Error(
        `cudoc: folder ${reference} referenced from ${from} holds only private documents, which a tree on ${page} leaves out`,
      )
    return { folder, documents }
  }
  const id = target.replace(/\.mdx?$/i, "")
  const document = documentIndex(library).byId.get(id) ?? hierarchy.document(id)
  if (document) return { document, ...(anchor === undefined ? {} : { anchor }) }
  throw new Error(
    `cudoc: missing document ${reference} referenced from ${from}${
      hierarchy.below(path.posix.normalize(id)).length
        ? `; a folder source ends with /, as in ${pathname}/`
        : ""
    }`,
  )
}

const visitNodes = (node: DocumentNode, fn: (node: DocumentNode) => void) => {
  fn(node)
  node.children?.forEach((n) => visitNodes(n, fn))
}
const htmlAttribute = (value: string, quote: string): string => {
  const tree = fromHtml(`<span data-value=${quote}${value}${quote}></span>`, {
    fragment: true,
  })
  const element = tree.children[0]
  return element?.type === "element"
    ? String(element.properties.dataValue ?? value)
    : value
}
/**
 * A relative module an attribute's expression requires first thing, after any
 * webpack loaders: Docusaurus writes a Markdown image, and a link to a local
 * file, as `require("<loaders>!./<path from the page's directory>").default`.
 * Only an expression that starts with the call is read, so text that merely
 * looks like one inside an authored string is left alone. The string runs to
 * its own closing quote, so the other quote may be in a name.
 */
const REQUIRED_MODULE =
  /^(\s*require\(\s*(["'])(?:(?:(?!\2)[^\\\n]|\\[\s\S])*!)?)(\.{1,2}\/(?:(?!\2)[^\\\n]|\\[\s\S])*)(\2\s*\))/

/**
 * The directory a document's file sits in, which is what a relative module
 * path starts from; the library path's own directory when the library was
 * loaded without its roots, which is the file's only where every root's base
 * mirrors its directory.
 */
const fileDirectory = (library: Library, document: StoredDocument): string =>
  path.dirname(
    (library.roots?.length
      ? sourceFileOf(library.roots, document.sourcePath)
      : undefined) ?? path.join("/", document.sourcePath),
  )

/**
 * `to` from `from`, both relative library paths that may climb above the
 * root, worked out on the paths alone: resolved against the working
 * directory, a climb above it would be clamped again.
 */
const climbingRelative = (from: string, to: string): string => {
  const depth =
    [...from.split("/"), ...to.split("/")].filter((part) => part === "..")
      .length + 1
  const base = `/${Array.from({ length: depth }, (_, i) => `_${i}`).join("/")}`
  return path.posix.relative(
    path.posix.join(base, from),
    path.posix.join(base, to),
  )
}

/** What a JavaScript string literal holds between its quotes, escapes read. */
const stringValue = (written: string): string =>
  written.replace(
    /\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|(\r\n|[\s\S]))/g,
    (
      _match: string,
      braced?: string,
      unicode?: string,
      hex?: string,
      other = "",
    ) => {
      const code = braced ?? unicode ?? hex
      if (code) {
        const point = parseInt(code, 16)
        // Past the last code point the escape is not JavaScript at all.
        return point > 0x10ffff ? _match : String.fromCodePoint(point)
      }
      // A backslash before a line break continues the string on the next line.
      if (/^(?:\r\n|[\n\r\u2028\u2029])$/.test(other)) return ""
      const named: Record<string, string> = {
        n: "\n",
        r: "\r",
        t: "\t",
        b: "\b",
        f: "\f",
        v: "\v",
        "0": "\0",
      }
      return named[other] ?? other
    },
  )

/** `value` written between `quote`s as a JavaScript string literal. */
const stringLiteral = (value: string, quote: string): string =>
  value.replace(/[\\\n\r\u2028\u2029"']/g, (character) => {
    if (character === "\\") return "\\\\"
    if (character === "\n") return "\\n"
    if (character === "\r") return "\\r"
    if (character === "\u2028") return "\\u2028"
    if (character === "\u2029") return "\\u2029"
    return character === quote ? `\\${character}` : character
  })

/**
 * Re-expresses the modules a JSX element's attributes require from the
 * directory of the document the copy lands in: a page in another directory
 * would resolve the path from its own. The path is read as the string it is
 * and written back as one, so a directory named with a quote or a backslash
 * still gives an expression that parses.
 */
const moveRequiredModules = (
  node: DocumentNode,
  from: string,
  to: string,
): void => {
  if (!Array.isArray(node.attributes)) return
  for (const attribute of node.attributes as {
    type?: string
    value?: { type?: string; value?: string } | string | null
  }[]) {
    const value = attribute.value
    if (
      attribute.type !== "mdxJsxAttribute" ||
      typeof value !== "object" ||
      value?.type !== "mdxJsxAttributeValueExpression" ||
      typeof value.value !== "string"
    )
      continue
    value.value = value.value.replace(
      REQUIRED_MODULE,
      (match, head: string, quote: string, module: string, tail: string) => {
        // A query the host appended stays as written: it is not part of
        // the path, and joining it would normalize its slashes too.
        const [, file = "", query = ""] = /^([^?]*)(.*)$/s.exec(
          stringValue(module),
        )!
        const relative = path.relative(to, path.join(from, file))
        // Another drive has no relative path; the copy keeps the original.
        if (path.isAbsolute(relative)) return match
        const moved = relative.split(path.sep).join("/")
        return `${head}${stringLiteral(`./${moved}${query}`, quote)}${tail}`
      },
    )
  }
}

/** Raw HTML attributes that hold ids, one or several. */
const ID_LISTS = new Set([
  "for",
  "headers",
  "aria-activedescendant",
  "aria-controls",
  "aria-describedby",
  "aria-details",
  "aria-errormessage",
  "aria-flowto",
  "aria-labelledby",
  "aria-owns",
])

/** The name HTML gives a property, for the attributes `ID_LISTS` holds. */
const attributeName = (property: string): string =>
  property === "htmlFor"
    ? "for"
    : property.replace(/^aria([A-Z]\w*)$/, (_, rest: string) =>
        `aria-${rest}`.toLowerCase(),
      )

/** The raw HTML attributes that name a path: a link and every resource. */
const REBASED_ATTRIBUTES = new Set([
  "href",
  "src",
  "poster",
  "data",
  "xlink:href",
])

/**
 * One attribute of a tag, read in order after the tag name as HTML reads it:
 * what separates it from the one before, white space or a stray `/` and
 * nothing at all after a quoted value, its name, and a value quoted either
 * way, which may span lines, or bare, which runs to white space or `>`.
 */
const ATTRIBUTE =
  /([\s/]*)([^\s"'>/=]+)(?:(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y

/**
 * The tag with the values `rewrite` returns in place of the ones it has, the
 * attributes it returns nothing for left exactly as written. The attributes
 * are walked in order, so text inside one value is never read as another.
 */
const rewriteAttributes = (
  tag: string,
  rewrite: (name: string, value: string) => string | undefined,
): string => {
  const opening = /^<\/?[^\s/>]+/.exec(tag)
  if (!opening) return tag
  let result = opening[0]
  let index = opening[0].length
  for (;;) {
    ATTRIBUTE.lastIndex = index
    const match = ATTRIBUTE.exec(tag)
    if (!match) break
    index = ATTRIBUTE.lastIndex
    const [whole, space, name, equals, double, single, bare] = match
    const written = double ?? single ?? bare
    const delimiter = single === undefined ? '"' : "'"
    const replacement =
      written === undefined
        ? undefined
        : rewrite(name!.toLowerCase(), htmlAttribute(written, delimiter))
    result +=
      replacement === undefined
        ? whole
        : `${space}${name}${equals}${delimiter}${replacement
            .replace(/&/g, "&amp;")
            .replace(
              new RegExp(delimiter, "g"),
              delimiter === '"' ? "&quot;" : "&#39;",
            )}${delimiter}`
  }
  return result + tag.slice(index)
}

/** Route paths are URL paths, independent of the files a host collected.
 * Keep the last segment separate: from /a/page to /a the link is ../a,
 * whereas /a/ is the current directory. Never emit a scheme-like first segment.
 */
function pageLink(
  library: Library,
  destination: StoredDocument | undefined,
  route: string,
): string {
  const from = destination?.route
  if (
    !destination ||
    !from ||
    !/^\/(?!\/)/.test(from) ||
    !/^\/(?!\/)/.test(route)
  )
    return route
  const directory = (url: string) => {
    const pathname = url.split(/[?#]/, 1)[0]!
    return pathname.slice(0, pathname.lastIndexOf("/") + 1)
  }
  const target = directory(route)
  // URL paths can have empty segments, which filesystem paths collapse.
  const segments = (dir: string) => dir.split("/").slice(1, -1)
  const base = segments(directory(from))
  const parts = segments(target)
  let common = 0
  while (common < base.length && base[common] === parts[common]) common++
  const up = "../".repeat(base.length - common) || "./"
  const relative =
    up +
    parts
      .slice(common)
      .map((part) => part + "/")
      .join("") +
    route.slice(target.length)
  // Export resolves Markdown filenames from the source directory first.
  // Keep the route if a relative spelling would pick a different source.
  const pathname = relative.split(/[?#]/, 1)[0]!
  if (/\.mdx?$/i.test(pathname)) {
    const id = path.posix
      .join(
        path.posix.dirname(destination.sourcePath),
        decodeComponent(pathname),
      )
      .replace(/\.mdx?$/i, "")
    const { byId } = documentIndex(library)
    const source = byId.get(id) ?? byId.get(id + "/index")
    if (source && source.route !== route.split(/[?#]/, 1)[0]) return route
  }
  return relative
}

function rebase(
  tree: Root,
  document: StoredDocument,
  library: Library,
  prefix: string,
  destination: StoredDocument | undefined,
  placed: WeakSet<object>,
) {
  const ids = new Set<string>()
  // A component's own `id` stays as written in the copy, so a fragment
  // naming it keeps pointing inside the copy.
  const kept = new Set<string>()
  visitNodes(tree as unknown as DocumentNode, (node) => {
    idsInNode(node).forEach((id) => ids.add(id))
    const id = componentId(node)
    if (id) kept.add(id)
  })
  // Worked out once, and only when the copy has an element to move.
  let directories: { from: string; to: string } | undefined
  const page = library.embedLinks === "relative" ? destination : undefined
  const sourceRoute = pageLink(library, page, document.route)
  const sourceUrl = (url: string): string => {
    if (EXTERNAL_URL.test(url)) return url
    if (url.startsWith("#")) {
      const id = decodeComponent(url.slice(1))
      if (ids.has(id)) return `#${prefix}${id}`
      return kept.has(id) ? url : `${sourceRoute}${url}`
    }
    const match = url.match(/^([^?#]*)(.*)$/)!
    // No path means the page the link sits on, which in a copy is the
    // document it was copied from, not the directory that document is in.
    if (!match[1]) return `${sourceRoute}${match[2]}`
    const joined = match[1].startsWith("/")
      ? match[1]
      : path.posix.join(path.posix.dirname(document.sourcePath), match[1])
    // A relative path that climbs out of the collection names no library
    // path, and clamped at the root it would name another file. It is spelled
    // from the page the copy lands on instead, which reaches the same place:
    // from the files' own directories when the library has its roots, and
    // from the library paths otherwise.
    if (joined === ".." || joined.startsWith("../")) {
      if (!destination) return url
      // A directory keeps its trailing slash, which names its index.
      const slash = /(?:^|\/)\.{0,2}$/.test(match[1]) ? "/" : ""
      if (!library.roots?.length)
        return `${climbingRelative(path.posix.dirname(destination.sourcePath), joined) || "."}${slash}${match[2]}`
      directories ??= {
        from: fileDirectory(library, document),
        to: fileDirectory(library, destination),
      }
      const relative = path.relative(
        directories.to,
        path.join(directories.from, decodeComponent(match[1])),
      )
      // Written back as a URL path: only what would end or change one is
      // escaped, as the path was decoded to reach the file.
      return `${
        relative
          .split(path.sep)
          .map((part) => part.replace(/[%\s#?]/g, encodeURIComponent))
          .join("/") || "."
      }${slash}${match[2]}`
    }
    let absolute = path.posix.normalize(
      joined.startsWith("/") ? joined : `/${joined}`,
    )
    // `.` and `..` name a directory, as a browser reads them.
    if (/(?:^|\/)\.\.?$/.test(match[1]) && !absolute.endsWith("/"))
      absolute += "/"
    // A path is looked up as written, then decoded: a file whose name has a
    // space is linked as `my%20doc.md`, and markdown-it stores every address
    // encoded.
    const { byPath } = documentIndex(library)
    const target = byPath.get(absolute) ?? byPath.get(decodeComponent(absolute))
    if (page && target && !match[1].startsWith("/"))
      return pageLink(library, page, target.route) + match[2]
    return `${target?.route ?? absolute}${match[2]}`
  }
  // A node an inner copy already placed holds the page's addresses, and read
  // as source paths again they could name another document, or climb from
  // the wrong directory. Only a fragment naming an id this copy renames
  // follows the new name.
  const pageUrl = (url: string): string => {
    if (!url.startsWith("#")) return url
    const id = decodeComponent(url.slice(1))
    return ids.has(id) ? `#${prefix}${id}` : url
  }
  const renamed = (id: string) => (ids.has(id) ? `${prefix}${id}` : id)
  // Raw HTML names an id outside a link too: a label's `for`, a list of ids
  // in `aria-labelledby`, and `url(#id)` in an SVG's attributes and style.
  const painted = (value: string): string =>
    value.replace(
      /(url\(\s*(["']?)#)([^"')\s]+)(?=\2\s*\))/gi,
      (whole, open: string, _quote: string, id: string) =>
        ids.has(decodeComponent(id))
          ? `${open}${prefix}${decodeComponent(id)}`
          : whole,
    )
  const reference = (name: string, value: string): string | undefined =>
    ID_LISTS.has(name)
      ? value.replace(/\S+/g, renamed)
      : /url\(/i.test(value)
        ? painted(value)
        : undefined
  visitNodes(tree as unknown as DocumentNode, (node) => {
    const url = isPlaced(placed, node) ? pageUrl : sourceUrl
    // Every candidate of a responsive image is a path of its own; the width
    // or density after it stays as written.
    const srcSet = (value: string): string =>
      parseSrcSet(value)
        .map(({ url: candidate, descriptor }) =>
          [url(candidate), descriptor].filter(Boolean).join(" "),
        )
        .join(", ")
    const id = node.data?.hProperties?.id
    if (typeof id === "string") node.data!.hProperties!.id = `${prefix}${id}`
    if (typeof node.url === "string") {
      const written = node.url
      node.url = url(written)
      // The first rename names the source; a copy of a copy keeps it. A
      // fragment naming a component's kept id stays as written, and is noted
      // too: a table that takes the link without the component needs the
      // source's address all the same.
      if (written.startsWith("#") && !renamedFragment(node)) {
        if (node.url !== written)
          renamedFragments.set(node, { route: sourceRoute, url: written })
        else if (kept.has(decodeComponent(written.slice(1))))
          renamedFragments.set(node, {
            route: sourceRoute,
            url: written,
            kept: true,
          })
      }
    }
    // An image a host made a component of is still an image of the source.
    const image = node.data?.cudocImage
    if (image && typeof image.url === "string")
      node.data!.cudocImage = { ...image, url: url(image.url) }
    // Once per element, however deeply the copy was nested: an inner embed
    // already moved it from its own source to `destination`.
    if (
      destination &&
      Array.isArray(node.attributes) &&
      !isPlaced(placed, node)
    ) {
      directories ??= {
        from: fileDirectory(library, document),
        to: fileDirectory(library, destination),
      }
      if (directories.from !== directories.to)
        moveRequiredModules(node, directories.from, directories.to)
    }
    if (
      [
        "linkReference",
        "imageReference",
        "footnoteReference",
        "definition",
        "footnoteDefinition",
      ].includes(node.type) &&
      node.identifier
    )
      node.identifier = `${prefix}${node.identifier}`
    // An SVG written on one line is a paragraph, where the style's text is a
    // node between the two tags.
    let styling = false
    for (const child of node.children ?? [])
      if (child.type === "html")
        styling = /<style\b[^>]*>(?![\s\S]*<\/style)/i.test(child.value ?? "")
      else if (styling && child.type === "text" && child.value)
        child.value = painted(child.value)
    if (node.type === "html" && node.value)
      node.value = node.value
        .replace(/<!--[\s\S]*?-->|<(?:[^"'<>]|"[^"]*"|'[^']*')*>/g, (tag) =>
          tag.startsWith("<!--")
            ? tag
            : rewriteAttributes(tag, (name, value) =>
                name === "id"
                  ? `${prefix}${value}`
                  : name === "srcset"
                    ? srcSet(value)
                    : REBASED_ATTRIBUTES.has(name)
                      ? url(value)
                      : reference(name, value),
              ),
        )
        .replace(
          /(<style\b[^>]*>)([\s\S]*?)(?=<\/style)/gi,
          (_, open: string, css: string) => `${open}${painted(css)}`,
        )
    // A component's own addresses written as strings, such as
    // `<Button href="../guide/setup">`, move with the copy like a link.
    for (const { attribute, value } of componentUrlAttributes(
      node,
      library.options.componentUrlAttributes,
    ))
      attribute.value = url(value)
    const attrs = node.data?.hProperties
    // An element MDX or a host made a node of names ids as raw HTML does.
    for (const [key, value] of Object.entries(attrs ?? {}))
      if (key !== "id" && typeof value === "string")
        attrs![key] = reference(attributeName(key), value) ?? value
    // One MDX keeps as an element, such as `<label>`, does too. What a
    // component takes is its own.
    if (/^[a-z]/.test(node.name ?? "") && Array.isArray(node.attributes))
      for (const attribute of node.attributes as {
        type: string
        name?: string
        value?: unknown
      }[])
        if (attribute.name && typeof attribute.value === "string")
          attribute.value =
            reference(attributeName(attribute.name), attribute.value) ??
            attribute.value
    for (const key of ["href", "src", "poster", "data", "xLinkHref"])
      if (typeof attrs?.[key] === "string") attrs[key] = url(attrs[key])
    for (const key of ["srcSet", "srcset"])
      if (typeof attrs?.[key] === "string") attrs[key] = srcSet(attrs[key])
    placed.add(node)
  })
}

/** The default columns of a summary table, as they have always been. */
export const DEFAULT_TABLE_COLUMNS: TableColumn[] = ["title", "link", "summary"]

/** A shorthand column written out as the mapping it stands for. */
const columnSpec = (
  column: TableColumn,
): { header: string; value: CellValue; link?: CellLink; minWidth?: string } => {
  if (column === "title") return { header: "title", value: "title" }
  if (column === "link")
    return { header: "link", value: "title", link: "section" }
  if (column === "summary") return { header: "summary", value: "summary" }
  return {
    header:
      column.header ?? (typeof column.value === "string" ? column.value : ""),
    value: column.value,
    link: column.link,
    minWidth: column.minWidth,
  }
}

/**
 * The heading a top-level node is or, in the `<header>` element Docusaurus
 * wraps the page's `#` heading in, holds.
 */
const headingIn = (node: DocumentNode): DocumentNode | undefined =>
  node.type === "heading"
    ? node
    : node.data?.hName === "header"
      ? node.children?.find((child) => child.type === "heading")
      : undefined

/**
 * One row for a selected section: what it is called, where it lives and which
 * heading introduces the part of the document it sits in.
 */
export function buildEmbedRow(
  document: StoredDocument,
  anchorId: string | undefined,
  tree: Root,
): EmbedRow {
  const heading = (tree.children as unknown as DocumentNode[])
    .map(headingIn)
    .find((n) => n !== undefined)
  const title = heading
    ? visibleHeadingText(heading)
    : String(document.frontmatter.title ?? document.id)
  let parent: EmbedRow["parent"]
  if (anchorId) {
    const location = findHeadingByAnchorId(document.tree, anchorId)
    const above =
      location &&
      findParentHeading(location.parent, location.index, location.heading.depth)
    if (above)
      parent = {
        title: visibleHeadingText(above as unknown as DocumentNode),
        anchorId: getHeadingAnchorId(above),
      }
  }
  return {
    document,
    section: { anchorId, title, tree },
    parent,
    url: `${document.route}${anchorId ? `#${anchorId}` : ""}`,
  }
}

/** Tables inside a section, in document order, minus those a coordinate skips. */
const sectionTables = (
  tree: Root,
  skipHeaders: readonly string[] | undefined,
): DocumentNode[] => {
  const tables: DocumentNode[] = []
  visitNodes(tree as unknown as DocumentNode, (node) => {
    if (node.type === "table") tables.push(node)
  })
  if (!skipHeaders?.length) return tables
  const skip = new Set(skipHeaders.map((header) => header.trim()))
  return tables.filter(
    (table) =>
      !(table.children?.[0]?.children ?? []).some((cell) =>
        skip.has(nodeText(cell).trim()),
      ),
  )
}

/** A paragraph as plain text: raw HTML draws nothing here but its `<br>`. */
const summaryText = (node: DocumentNode): string => {
  if (node.type === "break") return " "
  // A brace a VitePress library keeps as its reference stays one, or Vue
  // would read what it opens.
  if (node.type === "html" && referencedCharacter(node) === undefined)
    return /^<br\s*\/?>$/i.test(node.value ?? "") ? " " : ""
  return node.children
    ? node.children.map(summaryText).join("")
    : nodeText(node)
}

/**
 * The text and link one column shows for one row, and why it is empty when it
 * is. The resolver renders the cell either way; the checker reports the
 * problem, which is worded as what the column asked for and what the section
 * has, so an author can tell a wrong coordinate from a missing table.
 */
export function extractCell(
  library: Library,
  column: TableColumn,
  row: EmbedRow,
  context: EmbedContext,
  /** The tree line the cell is for, handed to an extractor. */
  node?: TreeNode,
): { cell: ExtractedCell; problem?: string } {
  const spec = columnSpec(column)
  const where = `${row.document.id}${row.section.anchorId ? `#${row.section.anchorId}` : ""}`
  const linkTo = (): string | undefined => {
    if (!spec.link) return undefined
    const page =
      library.embedLinks === "relative"
        ? documentIndex(library).byId.get(context.documentId)
        : undefined
    if (spec.link === "section") return pageLink(library, page, row.url)
    const route = pageLink(library, page, row.document.route)
    if (spec.link === "document") return route
    if (spec.link === "parent")
      return row.parent
        ? `${route}${row.parent.anchorId ? `#${row.parent.anchorId}` : ""}`
        : undefined
    return undefined
  }
  const finish = (
    text: string | undefined,
    problem?: string,
    url = linkTo(),
  ) => ({
    cell: {
      text: text ?? "",
      ...(url ? { url } : {}),
    },
    ...(problem ? { problem } : {}),
  })
  const value = spec.value
  if (value === "title") return finish(row.section.title)
  if (value === "summary") {
    const paragraph = (
      row.section.tree.children as unknown as DocumentNode[]
    ).find((n) => n.type === "paragraph")
    return paragraph
      ? finish(summaryText(paragraph).trim())
      : finish(undefined, `expected a paragraph in ${where}, found none`)
  }
  if (value === "parent")
    return row.parent
      ? finish(row.parent.title)
      : finish(undefined, `expected a heading above ${where}, found none`)
  if ("extractor" in value) {
    const extractor = library.extractors?.[value.extractor]
    if (!extractor)
      throw new Error(
        `cudoc: extractor "${value.extractor}" is not registered; add it to extractors in the collection options`,
      )
    // Every extractor is called alike; one made by `rowExtractor` is a
    // wrapper that leaves `library` out before its callback sees the context.
    const result = extractor.extract(row, {
      library,
      documentId: context.documentId,
      column,
      ...(node ? { node } : {}),
    })
    const text = typeof result === "string" ? result : result?.text
    if (!text)
      return finish(
        undefined,
        `extractor "${value.extractor}" returned nothing for ${where}`,
      )
    // An explicit whole-cell link wins, just as for a coordinate column.
    // The tree renderer only shows text. Keep the source nodes immutable.
    if (
      typeof result === "object" &&
      Array.isArray(result.nodes) &&
      result.url === undefined &&
      !spec.link &&
      !node &&
      result.nodes.every((n): n is DocumentNode => inlineNode(n))
    ) {
      const cell = {
        type: "tableCell",
        children: result.nodes,
      }
      if (cell.children.some((n) => n.type !== "text") && nodeText(cell).trim())
        return { cell: { text, nodes: copyTracked(cell.children) } }
    }
    return finish(
      text,
      undefined,
      typeof result === "object" ? result.url : undefined,
    )
  }
  const tables = sectionTables(row.section.tree, value.skipTablesWithHeaders)
  const index = value.table ?? 0
  const table = tables[index]
  if (!table)
    return finish(
      undefined,
      `expected table ${index} in ${where}, found ${tables.length} table${tables.length === 1 ? "" : "s"}${value.skipTablesWithHeaders?.length ? " after skipping those headed " + value.skipTablesWithHeaders.map((h) => JSON.stringify(h)).join(", ") : ""}`,
    )
  const tableRow = table.children?.[value.row]
  if (!tableRow)
    return finish(
      undefined,
      `expected row ${value.row} of table ${index} in ${where}, found ${table.children?.length ?? 0} rows`,
    )
  const cell = tableRow.children?.[value.column]
  if (!cell)
    return finish(
      undefined,
      `expected column ${value.column} of row ${value.row} in table ${index} of ${where}, found ${tableRow.children?.length ?? 0} cells`,
    )
  const text = nodeText(cell).trim()
  // A column with a `link` writes its own link, even where the row has none
  // to give, so the cell's formatting and links stay behind.
  const nodes = spec.link ? undefined : formattedCell(cell)
  if (text && nodes) return { cell: { text, nodes } }
  return text
    ? finish(text)
    : finish(
        undefined,
        `cell ${value.row}:${value.column} of table ${index} in ${where} is empty`,
      )
}

/** The mdast table the extracted cells make, header cells carrying any width. */
export function buildEmbedTable(
  library: Library,
  columns: TableColumn[],
  rows: EmbedRow[],
  context: EmbedContext,
  /** Moves a copied cell's addresses from its source document to the page. */
  relocate?: (cell: Root, document: StoredDocument) => void,
): Root {
  const copied = (value: ExtractedCell, document: StoredDocument) => {
    if (!value.nodes) return value
    const cell = {
      type: "root",
      children: [{ type: "paragraph", children: value.nodes }],
    } as unknown as Root
    relocate?.(cell, document)
    return {
      ...value,
      nodes: (cell.children[0] as unknown as { children: unknown[] }).children,
    }
  }
  const cell = (
    value: ExtractedCell,
    style?: string,
  ): Record<string, unknown> => ({
    type: "tableCell",
    children: value.nodes
      ? value.nodes
      : value.url
        ? [
            {
              type: "link",
              url: value.url,
              children: [{ type: "text", value: value.text }],
            },
          ]
        : [{ type: "text", value: value.text }],
    ...(style ? { data: { hProperties: { style } } } : {}),
  })
  return {
    type: "root",
    children: [
      {
        type: "table",
        align: columns.map(() => null),
        children: [
          {
            type: "tableRow",
            children: columns.map((column) => {
              const spec = columnSpec(column)
              return cell(
                { text: spec.header },
                spec.minWidth ? `min-width: ${spec.minWidth}` : undefined,
              )
            }),
          },
          ...rows.map((row) => ({
            type: "tableRow",
            children: columns.map((column) =>
              cell(
                copied(
                  extractCell(library, column, row, context).cell,
                  row.document,
                ),
              ),
            ),
          })),
        ],
      },
    ],
  } as unknown as Root
}

/** The default line of a tree: the title linked to its node, then the summary. */
export const DEFAULT_TREE_COLUMNS: TableColumn[] = ["link", "summary"]

/**
 * Whether a column is computed by a registered function that may read the
 * whole library: one not made by `rowExtractor`, or one not registered at all.
 */
const usesUnrestrictedExtractor = (
  library: Library,
  columns: TableColumn[],
): boolean =>
  columns.some(
    (column) =>
      typeof column === "object" &&
      typeof column.value === "object" &&
      "extractor" in column.value &&
      !isRowExtractor(library.extractors?.[column.value.extractor]),
  )

/** Whether an `order` entry names a node: its name, or its title, in NFC. */
export const namesTreeNode = (
  entry: string,
  node: Pick<TreeNode, "name" | "title">,
): boolean => {
  const name = nfc(entry)
  return node.name === name || nfc(node.title) === name
}

/**
 * A document's `#` title, from the top-level block at `from` on: a `#`
 * heading there, or one inside a top-level `header` element, where Docusaurus
 * puts the heading it reads the page title from.
 */
const titleHeading = (
  tree: Root,
  from = 0,
): { heading: CollectedSection["heading"]; index: number } | undefined => {
  for (let index = from; index < tree.children.length; index++) {
    const heading = headingIn(tree.children[index] as unknown as DocumentNode)
    if (heading?.depth === 1)
      return {
        heading: heading as unknown as CollectedSection["heading"],
        index,
      }
  }
  return undefined
}

/** Heading depths from `from` to the deepest `headings` reaches, `##` being 2. */
const headingDepths = (from: number, headings: number): number[] => {
  const depths: number[] = []
  for (let depth = Math.max(from, 2); depth <= headings + 1; depth++)
    depths.push(depth)
  return depths
}

/**
 * The lines of a tree, without cells when `cells` is false, and every
 * document they were read from.
 */
function buildTree(
  library: Library,
  sources: string[],
  render: TreeRender,
  from: string,
  context: EmbedContext,
  cells = true,
): { nodes: TreeNode[]; documents: Set<string> } {
  const hierarchy = hierarchyOf(library)
  const depth = render.depth ?? Infinity
  const headings = render.headings ?? 0
  const columns = render.columns ?? DEFAULT_TREE_COLUMNS
  const rows = new Map<TreeNode, EmbedRow>()
  const documents = new Set<string>()
  // A page that is not private lists no private document it was not asked
  // for by name: a folder or a parent would otherwise put one on it, and the
  // export, which leaves private documents out, could not link to it.
  const privateListed = listsPrivate(library, context.documentId)
  const listed = (document: StoredDocument) =>
    !document.private || privateListed

  const create = (
    row: EmbedRow,
    kind: TreeNode["kind"],
    name: string,
    level: number,
  ): TreeNode => {
    documents.add(row.document.id)
    const node: TreeNode = {
      id: `${row.document.id}${row.section.anchorId ? `#${row.section.anchorId}` : ""}`,
      kind,
      documentId: row.document.id,
      ...(row.section.anchorId ? { anchorId: row.section.anchorId } : {}),
      name,
      title: row.section.title,
      url: row.url,
      sourcePath: row.document.sourcePath,
      level,
      cells: [],
      children: [],
    }
    rows.set(node, row)
    return node
  }

  /** The headings of `sections` nested by depth under a line at `level`. */
  const nest = (
    document: StoredDocument,
    sections: CollectedSection[],
    level: number,
  ): TreeNode[] => {
    const top: TreeNode[] = []
    // A heading past `depth` is still pushed, without a node, so the ones
    // under it are left out with it rather than moved up a level.
    const stack: { depth: number; level: number; node?: TreeNode }[] = []
    for (const section of sections) {
      while (stack.length && stack.at(-1)!.depth >= section.heading.depth)
        stack.pop()
      const above = stack.at(-1)
      const at = (above?.level ?? level) + 1
      const node =
        at <= depth && (!above || above.node)
          ? headingNode(document, section, at)
          : undefined
      stack.push({ depth: section.heading.depth, level: at, node })
      if (node) (above ? above.node!.children : top).push(node)
    }
    return top
  }

  const headingNode = (
    document: StoredDocument,
    section: CollectedSection,
    level: number,
  ): TreeNode => {
    const row = buildEmbedRow(document, section.anchorId, section.tree)
    return create(row, "heading", nfc(row.section.title), level)
  }

  /** A section a source names, with the headings of its own below it. */
  const sectionNode = (
    document: StoredDocument,
    section: CollectedSection,
  ): TreeNode => {
    const node = headingNode(document, section, 1)
    const depths = headingDepths(section.heading.depth + 1, headings)
    if (1 < depth && depths.length)
      node.children = nest(
        document,
        collectSections(section.tree, { depth: depths }),
        1,
      )
    return node
  }

  const documentNode = (document: StoredDocument, level: number): TreeNode => {
    // The `#` title is the line's title, and what follows it, up to the next
    // `#`, is what the line summarizes; anything above it, such as an
    // outliner's property lines, is not.
    const tree = document.tree
    const found = titleHeading(tree)
    const name = documentName(document.id)
    const named =
      typeof document.frontmatter.title === "string"
        ? document.frontmatter.title.trim()
        : ""
    const title =
      (found && visibleHeadingText(found.heading as unknown as DocumentNode)) ||
      named ||
      name
    const node = create(
      {
        document,
        section: {
          title,
          tree: found
            ? {
                ...tree,
                children: tree.children.slice(
                  found.index,
                  titleHeading(tree, found.index + 1)?.index,
                ),
              }
            : tree,
        },
        url: document.route,
      },
      "document",
      name,
      level,
    )
    if (level >= depth) return node
    const sections = headings
      ? nest(
          document,
          collectSections(tree, { depth: headingDepths(2, headings) }),
          level,
        )
      : []
    node.children = [
      ...sections,
      ...sorted(
        hierarchy
          .children(document)
          .filter(listed)
          .map((child) => documentNode(child, level + 1)),
      ),
    ]
    return node
  }

  const first: TreeNode[] = []
  for (const reference of sources) {
    const source = resolveTreeSource(
      library,
      reference,
      from,
      context.documentId,
    )
    if ("folder" in source)
      first.push(
        ...sorted(
          source.documents
            .filter(listed)
            .map((document) => documentNode(document, 1)),
        ),
      )
    else if (source.anchor === undefined)
      first.push(documentNode(source.document, 1))
    else
      first.push(
        ...collectSections(source.document.tree, {
          anchors: [source.anchor],
        }).map((section) => sectionNode(source.document, section)),
      )
  }

  let nodes = first
  if (render.order?.length) {
    const order = render.order
    const rest = order.indexOf(REST)
    const rank = (node: TreeNode) => {
      const at = order.findIndex(
        (entry, index) => index !== rest && namesTreeNode(entry, node),
      )
      return at >= 0 ? at : rest >= 0 ? rest : order.length
    }
    nodes = first
      .map((node, index) => ({ node, index, rank: rank(node) }))
      .sort((a, b) => a.rank - b.rank || a.index - b.index)
      .map(({ node }) => node)
  }

  if (cells) {
    // Deepest first, so an extractor finds the lines below complete.
    const fill = (node: TreeNode) => {
      node.children.forEach(fill)
      const row = rows.get(node)!
      node.cells = columns.map(
        (column) => extractCell(library, column, row, context, node).cell,
      )
    }
    nodes.forEach(fill)
  }
  return { nodes, documents }
}

/** Documents in the order a tree lists them: by title, then name, then id. */
const sorted = (nodes: TreeNode[]): TreeNode[] =>
  nodes.sort(
    (a, b) =>
      compareNames(a.title, b.title) ||
      compareNames(a.name, b.name) ||
      compareCodePoints(a.id, b.id),
  )

/**
 * The lines of a tree embed as data, the same lines the renderer draws, for
 * a program that writes the tree in a form of its own, such as an outliner's
 * blocks. `spec` is an embed whose render is a tree; sources resolve from
 * `context.documentId`, which extractors also receive. Nodes come in the
 * order the tree shows them, every level down to `depth`, whatever `open`
 * and `print` say; equal input gives equal output, order and all.
 */
export function resolveTree(
  library: Library,
  input: EmbedInput,
  context: EmbedContext,
): TreeNode[] {
  const spec = parseEmbedSpec(JSON.stringify(input), library.embedPresets)
  if (typeof spec.render !== "object" || spec.render.type !== "tree")
    throw new Error("cudoc: resolveTree needs an embed whose render is a tree")
  return buildTree(
    library,
    spec.sources,
    spec.render,
    context.documentId,
    context,
  ).nodes
}

/**
 * The mdast a tree renders to: nested lists, an item with children wrapped
 * in a `details` element whose `summary` is the item's line, open down to
 * `open` levels. Portable elements only, so it works without a script on
 * every host. The outer list carries the `cudoc-tree` class, `data.cudoc.kind`
 * `tree` and, when `print` is set, `data-cudoc-print`, which the print HTML
 * and Word read.
 */
export function buildEmbedTree(nodes: TreeNode[], render: TreeRender): Root {
  const open = render.open ?? 1
  const text = (value: string): DocumentNode => ({ type: "text", value })
  const line = (node: TreeNode): DocumentNode => {
    const shown = node.cells.filter((cell) => cell.text)
    // A line has to say something: with every column empty, the title.
    return {
      type: "paragraph",
      children: (shown.length ? shown : [{ text: node.title }]).flatMap(
        (cell: ExtractedCell, index) => [
          ...(index ? [text(render.separator ?? " · ")] : []),
          cell.url
            ? { type: "link", url: cell.url, children: [text(cell.text)] }
            : text(cell.text),
        ],
      ),
    }
  }
  const list = (items: TreeNode[], outer: boolean): DocumentNode => ({
    type: "list",
    ordered: false,
    spread: false,
    ...(outer
      ? {
          data: {
            hProperties: {
              className: [TREE_CLASS],
              ...(render.print ? { [TREE_PRINT_ATTRIBUTE]: render.print } : {}),
            },
            cudoc: { kind: TREE_KIND },
          },
        }
      : {}),
    children: items.map((node) =>
      node.children.length
        ? {
            type: "listItem",
            spread: false,
            children: [
              {
                type: "blockquote",
                data: {
                  hName: "details",
                  ...(node.level <= open
                    ? { hProperties: { open: true } }
                    : {}),
                },
                children: [
                  { ...line(node), data: { hName: "summary" } },
                  list(node.children, false),
                ],
              },
            ],
          }
        : {
            type: "listItem",
            spread: false,
            data: { hProperties: { className: [`${TREE_CLASS}-leaf`] } },
            children: [line(node)],
          },
    ),
  })
  return { type: "root", children: [list(nodes, true)] } as unknown as Root
}

/**
 * Each node a block splices in says it came from an embed and how, so a
 * consumer of the expanded tree can tell copied text from a derived table
 * or tree. A node a nested block spliced keeps that block's mark, so a
 * table nested in a copied section still reads as a table.
 */
const marked = (root: Root, spec: EmbedSpec): Root => {
  const render: EmbeddedRender =
    typeof spec.render === "object" ? spec.render.type : "section"
  for (const node of root.children as unknown as DocumentNode[])
    if (!node.data?.cudoc?.embedded)
      node.data = {
        ...node.data,
        cudoc: { ...node.data?.cudoc, embedded: { render } },
      }
  return root
}

/** The embeds a document's own fences state, leaving out any it cannot read. */
const statedFences = new WeakMap<object, EmbedSpec[]>()
const fencesIn = (
  document: StoredDocument,
  presets: EmbedPresets | undefined,
): EmbedSpec[] => {
  const cached = statedFences.get(document.tree)
  if (cached) return cached
  const fences: EmbedSpec[] = []
  statedFences.set(document.tree, fences)
  visitNodes(document.tree as unknown as DocumentNode, (node) => {
    if (node.type !== "code" || node.lang !== "cudoc-embed") return
    try {
      fences.push(parseEmbedSpec(node.value ?? "", presets))
    } catch {
      // The fence fails where it is resolved.
    }
  })
  return fences
}

/** Resolve a configured embed from immutable persisted documents. */
export function resolveEmbed(
  library: Library,
  input: EmbedInput,
  context: EmbedContext,
): Root {
  const spec = parseEmbedSpec(JSON.stringify(input), library.embedPresets)
  let occurrence = 0
  const reserved = new Set<string>()
  const destination = documentIndex(library).byId.get(context.documentId)
  // Nodes already on the page: those a copy rebased, whose paths and
  // required modules now start from `destination`, and those a table or a
  // tree wrote there. A copy around them renames their ids, and leaves the
  // rest as it is.
  const placed = new WeakSet<object>()
  const place = (root: Root): Root => {
    visitNodes(root as unknown as DocumentNode, (node) => {
      placed.add(node)
    })
    return root
  }
  /**
   * A deep copy in which a node is placed when its original is placed now,
   * so a row read from it before the section is rebased keeps the inner
   * copies' page addresses, and its own nodes still read as source.
   */
  const copyPlaced = <T extends object>(value: T): T => {
    const copy = structuredClone(value)
    const mark = (from: unknown, to: unknown) => {
      if (!from || typeof from !== "object") return
      if (placed.has(from)) placed.add(to as object)
      const renamed = renamedFragments.get(from)
      if (renamed) renamedFragments.set(to as object, renamed)
      for (const key of Object.keys(from))
        mark(
          (from as Record<string, unknown>)[key],
          (to as Record<string, unknown>)[key],
        )
    }
    mark(value, copy)
    return copy
  }
  // A component's string `id` stays as written wherever it lands, so a
  // copy's heading ids are chosen around those on the page as well.
  const reserveComponentIds = (tree: object) =>
    visitNodes(tree as DocumentNode, (node) => {
      const id = componentId(node)
      if (id) reserved.add(id)
    })
  // Every document a block read, so a later preparation can tell whether the
  // block is still current; `*` when an extractor not made by `rowExtractor` ran,
  // nested blocks included, since such an extractor may read anything.
  const dependencies = new Set<string>()
  if (destination) {
    for (const id of declaredIds(destination.tree)) reserved.add(id)
    reserveComponentIds(destination.tree)
  }
  // Every copy on the page keeps its components' string ids, those of a
  // fence after this one and of a source later in this fence included, so
  // they are all reserved before any heading id is chosen. A document is
  // read whole, since which sections a fence takes does not matter for an
  // id no heading may take, and the block depends on it.
  {
    const read = new Set<string>()
    const reserveCopies = (fences: EmbedSpec[], from: string) => {
      for (const fence of fences) {
        if (fence.render !== undefined && fence.render !== "section") continue
        for (const source of fence.sources ?? []) {
          let document: StoredDocument
          try {
            document = resolveDocumentReference(library, source, from).document
          } catch {
            continue
          }
          if (read.has(document.id)) continue
          read.add(document.id)
          dependencies.add(document.id)
          reserveComponentIds(document.tree)
          reserveCopies(fencesIn(document, library.embedPresets), document.id)
        }
      }
    }
    reserveCopies(
      [
        spec,
        ...(destination ? fencesIn(destination, library.embedPresets) : []),
      ],
      context.documentId,
    )
  }
  const active: string[] = []
  // What preparation asked to record of this resolution, if anything,
  // started over on every attempt.
  const trace = embedTraces.get(context)
  if (trace) {
    trace.fences = []
    trace.takes = []
  }
  // The fences each document holds as written, to tell a nested fence a
  // copy rewrote from one its document has.
  const written = new Map<string, Set<string>>()
  const writtenFences = (document: StoredDocument) => {
    let values = written.get(document.id)
    if (!values) {
      const found = new Set<string>()
      visitNodes(document.tree as unknown as DocumentNode, (node) => {
        if (node.type === "code" && node.lang === "cudoc-embed")
          found.add(node.value ?? "")
      })
      written.set(document.id, (values = found))
    }
    return values
  }
  /**
   * `parent` is the recorded fence whose copy holds this one, absent for the
   * page's own; `onPage` says whether a copy made here stands on the page as
   * text, which it does only through copies all the way up, not inside a
   * table's rows; `rewritten` that the copy holding it changed its text.
   */
  const expand = (
    spec: EmbedSpec,
    from: string,
    parent?: number,
    onPage = true,
    rewritten = false,
  ): Root => {
    let fence = -1
    if (trace) {
      const record: EmbedProvenanceFence = { document: from }
      if (parent !== undefined) record.parent = parent
      if (rewritten) record.rewritten = true
      if (spec.replace?.length)
        record.rules = spec.replace.map((rule) => ({
          find: rule.find,
          ...(rule.regex ? { regex: true as const } : {}),
        }))
      fence = trace.fences.push(record) - 1
    }
    // A tree copies no section, so nothing in it expands or cycles; what it
    // depends on is every document a line was read from.
    if (typeof spec.render === "object" && spec.render.type === "tree") {
      const tree = buildTree(library, spec.sources, spec.render, from, context)
      tree.documents.forEach((id) => dependencies.add(id))
      if (trace)
        for (const reference of spec.sources)
          for (const id of buildTree(
            library,
            [reference],
            spec.render,
            from,
            context,
            false,
          ).documents)
            trace.takes.push({
              fence,
              document: id,
              render: "tree",
              reference,
            })
      if (
        usesUnrestrictedExtractor(
          library,
          spec.render.columns ?? DEFAULT_TREE_COLUMNS,
        )
      )
        dependencies.add("*")
      return place(buildEmbedTree(tree.nodes, spec.render))
    }
    const children: Root["children"] = []
    const rows: EmbedRow[] = []
    const copying = onPage && (spec.render ?? "section") === "section"
    for (const source of spec.sources) {
      const { document, anchor } = resolveDocumentReference(
        library,
        source,
        from,
      )
      dependencies.add(document.id)
      const key = `${document.id}#${anchor ?? "*"}`
      if (active.includes(key) || active.length >= 64)
        throw new Error(`cudoc: cyclic embed: ${[...active, key].join(" -> ")}`)
      active.push(key)
      try {
        const selected =
          anchor || spec.select
            ? embedSections(document.tree, anchor, spec.select).map(
                (section) => ({ ...section, title: section.title }),
              )
            : [
                {
                  anchorId: undefined,
                  heading: undefined,
                  title: String(document.frontmatter.title ?? document.id),
                  tree: document.tree,
                },
              ]
        if (!selected.length)
          throw new Error(`cudoc: no sections matched in ${document.id}`)
        const rules = spec.replace ?? []
        for (const selectedSection of selected) {
          const section = transformedSection(
            document,
            selectedSection.anchorId,
            selectedSection.tree,
            rules,
            library,
            spec.select?.includeChildren,
          )
          if (trace)
            trace.takes.push({
              fence,
              document: document.id,
              ...(selectedSection.anchorId
                ? { anchor: selectedSection.anchorId }
                : {}),
              render:
                typeof spec.render === "object" ? spec.render.type : "section",
              reference: source,
              ...(rules.length && document.source
                ? {
                    matched: matchedRules(
                      sectionText(
                        document,
                        selectedSection.anchorId,
                        spec.select?.includeChildren,
                      ),
                      rules,
                    ),
                  }
                : {}),
              ...(copying
                ? {
                    copy: {
                      tab: tabOf(
                        document.id,
                        document.tree,
                        selectedSection.heading,
                      ),
                      tabs: holdsTabs(section),
                      components: unportableComponents(section),
                      sections: copiedSections(
                        document.id,
                        section,
                        !anchor && !spec.select,
                      ),
                    },
                  }
                : {}),
            })
          const expandNodes = (node: DocumentNode) => {
            if (!node.children) return
            node.children = node.children.flatMap((child) => {
              if (child.type === "code" && child.lang === "cudoc-embed") {
                const inner = parseEmbedBlock(
                  child.value!,
                  document.id,
                  undefined,
                  library.embedPresets,
                )
                return marked(
                  expand(
                    inner,
                    document.id,
                    fence,
                    copying,
                    !!trace && !writtenFences(document).has(child.value!),
                  ),
                  inner,
                ).children as unknown as DocumentNode[]
              }
              expandNodes(child)
              return [child]
            })
          }
          expandNodes(section as unknown as DocumentNode)
          // Rows read the section before its ids are rebased, so a cell's link
          // points into the source document rather than at the copy.
          rows.push(
            buildEmbedRow(
              document,
              selectedSection.anchorId,
              copyPlaced(section),
            ),
          )
          let prefix: string
          const sectionIds: string[] = []
          visitNodes(section as unknown as DocumentNode, (node) => {
            sectionIds.push(...idsInNode(node))
          })
          reserveComponentIds(section)
          do {
            prefix = `${context.prefix ?? "embed"}-${++occurrence}-`
          } while (sectionIds.some((id) => reserved.has(`${prefix}${id}`)))
          rebase(section, document, library, prefix, destination, placed)
          sectionIds.forEach((id) => reserved.add(`${prefix}${id}`))
          children.push(...section.children)
        }
      } finally {
        active.pop()
      }
    }
    if (spec.render && spec.render !== "section") {
      const columns = spec.render.columns ?? DEFAULT_TABLE_COLUMNS
      if (usesUnrestrictedExtractor(library, columns)) dependencies.add("*")
      return place(
        buildEmbedTable(library, columns, rows, context, (cell, document) => {
          // A fragment an inner copy renamed names an id this table does
          // not hold; the source document's section is where it points. So
          // does one naming a component the cell does not carry along.
          // A link to an id the cell itself holds stays in the cell.
          const held = new Set<string>()
          visitNodes(cell as unknown as DocumentNode, (node) => {
            idsInNode(node).forEach((id) => held.add(id))
            const id = componentId(node)
            if (id) held.add(id)
          })
          visitNodes(cell as unknown as DocumentNode, (node) => {
            const renamed = renamedFragment(node)
            if (
              renamed &&
              typeof node.url === "string" &&
              !(
                node.url.startsWith("#") &&
                held.has(decodeComponent(node.url.slice(1)))
              )
            ) {
              node.url = `${renamed.route}${renamed.url}`
              // A markdown-it host renders the link from its `href`.
              const attrs = node.data?.hProperties
              if (typeof attrs?.href === "string") attrs.href = node.url
              placed.add(node)
            }
          })
          // The cell's ids take a prefix no id on the page has yet, as a
          // copied section's do.
          const cellIds: string[] = []
          visitNodes(cell as unknown as DocumentNode, (node) => {
            cellIds.push(...idsInNode(node))
          })
          let prefix: string
          do {
            prefix = `${context.prefix ?? "embed"}-${++occurrence}-`
          } while (cellIds.some((id) => reserved.has(`${prefix}${id}`)))
          rebase(cell, document, library, prefix, destination, placed)
          cellIds.forEach((id) => reserved.add(`${prefix}${id}`))
        }),
      )
    }
    return { type: "root", children }
  }
  const result = marked(expand(spec, context.documentId), spec)
  result.data = {
    ...result.data,
    cudocEmbedPrefix: `cudoc-${idToken(context.documentId)}-${context.prefix ?? "embed"}-`,
    cudocDependencies: [...dependencies].sort(),
  }
  return result
}

export function resolveDocumentEmbeds(
  library: Library,
  documentId: string,
): Root {
  const document = documentIndex(library).byId.get(documentId)
  if (!document) throw new Error(`cudoc: missing document ${documentId}`)
  const tree = structuredClone(document.tree)
  let index = 0
  const expand = (node: DocumentNode) => {
    if (!node.children) return
    node.children = node.children.flatMap((child) => {
      if (child.type === "code" && child.lang === "cudoc-embed") {
        const number = ++index
        return resolveEmbed(
          library,
          parseEmbedBlock(
            child.value!,
            documentId,
            number,
            library.embedPresets,
          ),
          { documentId, prefix: `embed-${number}` },
        ).children as unknown as DocumentNode[]
      }
      expand(child)
      return [child]
    })
  }
  expand(tree as unknown as DocumentNode)
  return tree
}

/** Demand-driven compilation cache keeps the sync AST resolver reusable with async hosts. */
async function withAsyncCompiler(
  library: Library,
  resolve: (library: Library) => Root,
): Promise<Root> {
  if (!library.asyncCompiler) return resolve(library)
  class CompileRequest extends Error {
    constructor(
      readonly source: string,
      readonly context: Parameters<NonNullable<Library["compiler"]>>[1],
    ) {
      super("compile requested")
    }
  }
  type Compiled = Awaited<ReturnType<NonNullable<Library["asyncCompiler"]>>>
  // A failure is kept like a result and thrown where the resolver asked, so
  // it is reported as a compiler that answers at once is: naming the
  // document and the replacement.
  const cache = new Map<string, { result: Compiled } | { error: unknown }>()
  const key = (
    source: string,
    context: Parameters<NonNullable<Library["compiler"]>>[1],
  ) => JSON.stringify([context.id, context.options, source])
  const prepared: Library = {
    ...library,
    compiler(source, context) {
      const answer = cache.get(key(source, context))
      if (answer && "error" in answer) throw answer.error
      if (answer) return structuredClone(answer.result)
      throw new CompileRequest(source, context)
    },
  }
  for (;;) {
    try {
      return resolve(prepared)
    } catch (error) {
      let cause: unknown = error
      while (
        cause instanceof Error &&
        !(cause instanceof CompileRequest) &&
        cause.cause
      )
        cause = cause.cause
      if (!(cause instanceof CompileRequest)) throw error
      const { source, context } = cause
      let answer: { result: Compiled } | { error: unknown }
      try {
        answer = { result: await library.asyncCompiler(source, context) }
      } catch (error) {
        answer = { error }
      }
      cache.set(key(source, context), answer)
    }
  }
}
export const resolveEmbedAsync = (
  library: Library,
  spec: EmbedInput,
  context: EmbedContext,
): Promise<Root> =>
  withAsyncCompiler(library, (prepared) =>
    resolveEmbed(prepared, spec, context),
  )
export const resolveDocumentEmbedsAsync = (
  library: Library,
  documentId: string,
): Promise<Root> =>
  withAsyncCompiler(library, (prepared) =>
    resolveDocumentEmbeds(prepared, documentId),
  )
