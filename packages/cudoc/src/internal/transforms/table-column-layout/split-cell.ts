import type { List, ListItem as MdastListItem, PhrasingContent } from "mdast"
import type {
  MdxJsxAttribute,
  MdxJsxExpressionAttribute,
  MdxJsxTextElement,
} from "mdast-util-mdx-jsx"
import type { CudocTableCellContent } from "../../core/index.js"
import { createMdxAttribute, isMdxTextElementNamed } from "../../core/index.js"
import { createBreak, isBreak } from "../table-cell-list/elements.js"

/**
 * A line break in a cell: the `<br>` element an MDX cell holds, or the
 * mdast `break` a lowered `<br />` or a Markdown hard break leaves.
 */
const isLineBreak = (node: CudocTableCellContent): boolean =>
  node.type === "break" || isBreak(node)

const hasVisibleCellContent = (children: CudocTableCellContent[]): boolean =>
  children.some((child) => {
    if (child.type === "text") return child.value.trim().length > 0
    return !isLineBreak(child)
  })

const isMdxListElement = (node: PhrasingContent): node is MdxJsxTextElement =>
  isMdxTextElementNamed(node, "ul") || isMdxTextElementNamed(node, "ol")

const isMdxListItemElement = (
  node: PhrasingContent,
): node is MdxJsxTextElement => isMdxTextElementNamed(node, "li")

const isSemanticList = (node: CudocTableCellContent): node is List =>
  node.type === "list"

/**
 * A list written as `<ul>` or `<ol>` that normalization lowered: a node
 * whose `data.hName` names the element, its items `li` the same way.
 */
type LoweredElement = PhrasingContent & {
  children: PhrasingContent[]
  data: { hName: string; hProperties?: Record<string, unknown> }
}

const hName = (node: CudocTableCellContent) =>
  (node.data as { hName?: unknown } | undefined)?.hName

const isLoweredList = (node: CudocTableCellContent): node is LoweredElement =>
  (hName(node) === "ul" || hName(node) === "ol") &&
  "children" in node &&
  Array.isArray(node.children)

const isLoweredListItem = (node: PhrasingContent): node is LoweredElement =>
  hName(node) === "li"

type MdxJsxElementAttribute = MdxJsxAttribute | MdxJsxExpressionAttribute

const isNamedMdxAttribute = (
  attribute: MdxJsxElementAttribute,
  name: string,
): attribute is MdxJsxAttribute =>
  attribute.type === "mdxJsxAttribute" && attribute.name === name

const hasNamedMdxAttribute = (node: MdxJsxTextElement, name: string): boolean =>
  node.attributes.some((attribute) => isNamedMdxAttribute(attribute, name))

/** An `ol`'s start as written, 1 without one, null when not an integer. */
const readStart = (written: unknown): number | null => {
  if (written === undefined) return 1
  if (typeof written !== "string" && typeof written !== "number") return null
  const normalizedStart = String(written).trim()
  if (!/^[+-]?\d+$/.test(normalizedStart)) return null

  const startValue = Number(normalizedStart)
  return Number.isSafeInteger(startValue) ? startValue : null
}

const readOlStartValue = (list: MdxJsxTextElement): number | null => {
  const startAttribute = list.attributes.find((attribute) =>
    isNamedMdxAttribute(attribute, "start"),
  )
  if (!startAttribute) return 1
  if (typeof startAttribute.value !== "string") return null
  return readStart(startAttribute.value)
}

/**
 * An `ol` a column cannot number on its own: reversed, with a start that is
 * no integer, or with an item that sets its own number, which moves every
 * item after it. Such a list stays whole.
 */
const isUnsupportedListElement = (node: MdxJsxTextElement): boolean =>
  node.name === "ol" &&
  (hasNamedMdxAttribute(node, "reversed") ||
    readOlStartValue(node) === null ||
    (node.children as PhrasingContent[]).some(
      (item) =>
        isMdxListItemElement(item) && hasNamedMdxAttribute(item, "value"),
    ))

const isUnsupportedLoweredList = (node: LoweredElement): boolean =>
  node.data.hName === "ol" &&
  (node.data.hProperties?.reversed !== undefined ||
    readStart(node.data.hProperties?.start) === null ||
    (node.children as PhrasingContent[]).some(
      (item) =>
        isLoweredListItem(item) &&
        (item as LoweredElement).data.hProperties?.value !== undefined,
    ))

const cloneListAttributes = (
  list: MdxJsxTextElement,
  startOffset: number,
): MdxJsxTextElement["attributes"] => {
  // An id names one element: the first column's list keeps it.
  const attributes = list.attributes
    .filter(
      (attribute) => startOffset === 0 || !isNamedMdxAttribute(attribute, "id"),
    )
    .map((attribute) => structuredClone(attribute))
  if (list.name !== "ol" || startOffset === 0) return attributes

  const authoredStart = readOlStartValue(list)
  if (authoredStart === null) return attributes

  const startValue = String(authoredStart + startOffset)
  const startAttributeIndex = attributes.findIndex((attribute) =>
    isNamedMdxAttribute(attribute, "start"),
  )

  if (startAttributeIndex === -1) {
    return [...attributes, createMdxAttribute("start", startValue)]
  }

  attributes[startAttributeIndex] = createMdxAttribute("start", startValue)
  return attributes
}

const cloneListElement = (
  list: MdxJsxTextElement,
  children: MdxJsxTextElement[],
  startOffset = 0,
): MdxJsxTextElement => {
  return {
    ...list,
    attributes: cloneListAttributes(list, startOffset),
    children: children.map((child) => structuredClone(child)),
  }
}

const cloneLoweredList = (
  list: LoweredElement,
  children: LoweredElement[],
  startOffset = 0,
): LoweredElement => {
  const properties = structuredClone(list.data.hProperties ?? {})
  // An id names one element: the first column's list keeps it.
  if (startOffset > 0) delete properties.id
  if (list.data.hName === "ol" && startOffset > 0)
    properties.start = String((readStart(properties.start) ?? 1) + startOffset)
  return {
    ...list,
    data: { ...structuredClone(list.data), hProperties: properties },
    children: children.map((child) => structuredClone(child)),
  }
}

const cloneSemanticList = (
  list: List,
  children: MdastListItem[],
  startOffset = 0,
): List => {
  const start = list.ordered
    ? (typeof list.start === "number" ? list.start : 1) + startOffset
    : null

  return {
    ...list,
    start,
    children: children.map((child) => structuredClone(child)),
  }
}

/** The three forms a list in a cell takes, each with its own items. */
type ListForms = {
  mdast: { list: List; item: MdastListItem }
  mdx: { list: MdxJsxTextElement; item: MdxJsxTextElement }
  element: { list: LoweredElement; item: LoweredElement }
}

type ListItemOf<Kind extends keyof ListForms> = {
  kind: Kind
  listItemIndex: number
  breaksBefore: CudocTableCellContent[]
  item: ListForms[Kind]["item"]
  list: ListForms[Kind]["list"]
  type: "listItem"
}

// Inputs include semantic mdast lists normalized by transformTableCellList,
// explicitly authored MDX JSX lists and the same lists lowered by
// normalization. breaksBefore holds the line breaks, `<br>` elements or
// mdast breaks, that stood before an item in the cell.
type CellItem =
  | {
      breaksBefore: CudocTableCellContent[]
      children: CudocTableCellContent[]
      type: "line"
    }
  | ListItemOf<"mdast">
  | ListItemOf<"mdx">
  | ListItemOf<"element">

const collectCellItems = (children: CudocTableCellContent[]): CellItem[] => {
  const items: CellItem[] = []
  let line: CudocTableCellContent[] = []
  let pendingBreaks: CudocTableCellContent[] = []

  const flushLine = () => {
    if (hasVisibleCellContent(line)) {
      items.push({
        breaksBefore: pendingBreaks,
        children: line,
        type: "line",
      })
      pendingBreaks = []
    }
    line = []
  }

  /** A list's items, or false to keep the list in the line as it is. */
  const pushItems = <Kind extends keyof ListForms>(
    kind: Kind,
    list: ListForms[Kind]["list"],
    listItems: ListForms[Kind]["item"][],
  ): boolean => {
    if (listItems.length === 0) return false
    items.push(
      ...listItems.map(
        (item, itemIndex) =>
          ({
            kind,
            listItemIndex: itemIndex,
            breaksBefore: itemIndex === 0 ? pendingBreaks : [],
            item,
            list,
            type: "listItem",
          }) as CellItem,
      ),
    )
    pendingBreaks = []
    return true
  }

  for (const child of children) {
    if (isLineBreak(child)) {
      flushLine()
      pendingBreaks.push(child)
      continue
    }

    if (isSemanticList(child)) {
      flushLine()
      if (!pushItems("mdast", child, child.children)) line.push(child)
      continue
    }

    if (isMdxListElement(child)) {
      flushLine()
      if (
        isUnsupportedListElement(child) ||
        !pushItems(
          "mdx",
          child,
          (child.children as PhrasingContent[]).filter(isMdxListItemElement),
        )
      )
        line.push(child)
      continue
    }

    if (isLoweredList(child)) {
      flushLine()
      if (
        isUnsupportedLoweredList(child) ||
        !pushItems("element", child, child.children.filter(isLoweredListItem))
      )
        line.push(child)
      continue
    }

    line.push(child)
  }

  flushLine()

  return items
}

const renderCellItems = (items: CellItem[]): CudocTableCellContent[] => {
  const children: CudocTableCellContent[] = []
  type PendingList =
    | { kind: "mdast"; list: List; items: MdastListItem[]; startOffset: number }
    | {
        kind: "mdx"
        list: MdxJsxTextElement
        items: MdxJsxTextElement[]
        startOffset: number
      }
    | {
        kind: "element"
        list: LoweredElement
        items: LoweredElement[]
        startOffset: number
      }
  let pendingList: PendingList | undefined

  // The breaks between pieces stay the kind the cell wrote; a piece that
  // starts a column leaves the ones before it out.
  const appendBreaks = (breaks: CudocTableCellContent[]) => {
    if (!hasVisibleCellContent(children)) return
    for (const lineBreak of breaks)
      children.push(
        lineBreak.type === "break" ? structuredClone(lineBreak) : createBreak(),
      )
  }

  const flushList = () => {
    if (!pendingList || pendingList.items.length === 0) return

    children.push(
      pendingList.kind === "mdast"
        ? cloneSemanticList(
            pendingList.list,
            pendingList.items,
            pendingList.startOffset,
          )
        : pendingList.kind === "mdx"
          ? cloneListElement(
              pendingList.list,
              pendingList.items,
              pendingList.startOffset,
            )
          : cloneLoweredList(
              pendingList.list,
              pendingList.items,
              pendingList.startOffset,
            ),
    )
    pendingList = undefined
  }

  for (const item of items) {
    if (item.type === "listItem") {
      if (
        pendingList &&
        (pendingList.kind !== item.kind ||
          pendingList.list !== item.list ||
          item.breaksBefore.length > 0)
      ) {
        flushList()
      }

      if (!pendingList) {
        appendBreaks(item.breaksBefore)
        pendingList = {
          kind: item.kind,
          list: item.list,
          items: [],
          startOffset: item.listItemIndex,
        } as PendingList
      }
      ;(pendingList.items as unknown[]).push(item.item)
      continue
    }

    flushList()
    appendBreaks(item.breaksBefore)
    children.push(...item.children.map((child) => structuredClone(child)))
  }

  flushList()

  return children
}

export const DEFAULT_SPLIT_MIN_ITEMS = 4
export const DEFAULT_SPLIT_COLUMNS = 2

export type SplitOptions = {
  /** Split only once the cell holds at least this many items. */
  minItems?: number
  /** How many columns the cell becomes when it is split. */
  columns?: number
}

export type ResolvedSplitOptions = {
  minItems: number
  columns: number
}

export const resolveSplitOptions = (
  options: SplitOptions = {},
): ResolvedSplitOptions => {
  const columns = options.columns ?? DEFAULT_SPLIT_COLUMNS
  const minItems = options.minItems ?? DEFAULT_SPLIT_MIN_ITEMS

  if (!Number.isInteger(columns) || columns < 2) {
    throw new TypeError("split.columns must be an integer of 2 or more")
  }
  if (!Number.isInteger(minItems) || minItems < columns) {
    throw new TypeError(
      `split.minItems must be an integer of at least split.columns (${columns})`,
    )
  }

  return { columns, minItems }
}

/**
 * Splits a cell's items across columns, or returns it unchanged when there are
 * too few to be worth splitting.
 *
 * Items are spread evenly and any remainder goes to the leading columns, so no
 * column ends up empty. For two columns this is the same boundary as taking the
 * ceiling of half the items.
 */
export const splitCell = (
  children: CudocTableCellContent[],
  options: ResolvedSplitOptions,
): CudocTableCellContent[][] => {
  const items = collectCellItems(children)
  if (items.length < options.minItems) return [children]

  const perColumn = Math.floor(items.length / options.columns)
  const remainder = items.length % options.columns

  const layout: CudocTableCellContent[][] = []
  let offset = 0
  for (let column = 0; column < options.columns; column += 1) {
    const size = perColumn + (column < remainder ? 1 : 0)
    layout.push(renderCellItems(items.slice(offset, offset + size)))
    offset += size
  }

  return layout
}
