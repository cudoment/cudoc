import type { Root } from "mdast"
import {
  capturedImage,
  isCommentExpression,
  type DocumentNode,
} from "../document.js"
import { getHeadingAnchorId } from "../internal/core/query/sections.js"

/** How a spliced node was made: copied text, a table of rows, or a tree. */
type Render = "section" | "table" | "tree"

/**
 * One fence that ran while a block was resolved: the page's own first, then
 * each fence nested in what a copy took, as the copy held it after
 * `replace`.
 */
export type EmbedProvenanceFence = {
  /** The id of the document the fence is written in. */
  document: string
  /** The fence whose copy held this one; absent on the page's own fence. */
  parent?: number
  /**
   * Present on a nested fence whose text the copy holding it rewrote, so
   * its own document has no fence that reads the same.
   */
  rewritten?: true
  /** The fence's `replace` rules in order, as it ran them. */
  rules?: { find: string; regex?: true }[]
}

/**
 * One piece of content a fence put on the page: a section it copied or read
 * as a table row, or a document a tree listed.
 */
export type EmbedProvenanceTake = {
  /** The fence that took it, by its index in `fences`. */
  fence: number
  /** The id of the document it came from. */
  document: string
  /** The section taken; absent for a whole document and for a tree line. */
  anchor?: string
  render: Render
  /** The source as the fence that took it spells it. */
  reference: string
  /**
   * With `replace` rules and a source snapshot: whether each rule found
   * something in this section, in rule order.
   */
  matched?: boolean[]
  /**
   * Text that stands on the page, through copies only: the tab the selected
   * heading stands in as `document#tab-n` (`null` outside every tab or for a
   * whole document), and the copy as built, after `replace` and before the
   * fences nested in it are expanded, which record their own takes.
   */
  copy?: {
    tab: string | null
    /** Whether the copy holds a whole group of tabs. */
    tabs: boolean
    /** Components no portable renderer draws, as `<Name>` or the node type. */
    components: string[]
    /**
     * Each section the copy puts on the page as `id#anchor`, every heading
     * the copy still has after `replace`, and the document id for a whole
     * document.
     */
    sections: string[]
  }
}

/**
 * What preparation records for one block, with the library's own compiler:
 * every fence that ran and everything it took. The checker's embed policies
 * read it, so they judge the page the host build splices in.
 */
export type EmbedProvenance = {
  fences: EmbedProvenanceFence[]
  takes: EmbedProvenanceTake[]
}

/**
 * The record a resolution writes into, by the context object passed to
 * `resolveEmbed`. A context not in it is resolved without recording
 * anything. Each resolution starts the record over, so a retry after an
 * asynchronous compile leaves one resolution's record.
 */
export const embedTraces = new WeakMap<object, EmbedProvenance>()

const walk = (node: DocumentNode, visit: (node: DocumentNode) => void) => {
  visit(node)
  node.children?.forEach((child) => walk(child, visit))
}

/**
 * Components in a tree that no portable renderer can turn into HTML.
 *
 * `documentToHast` renders an unknown `mdx*` or directive node only when the
 * caller supplies an explicit HTML callback for it, and throws otherwise. A
 * component sitting in a document is the author's business, because the host
 * that owns it renders it. A component sitting in a section that an embed
 * copies is different: the copy lands in another document, and standalone HTML
 * export then has to render a name it was never given.
 *
 * `mdxjsEsm` and `yaml` are excluded because the renderer drops them rather
 * than failing.
 */
export const unportableComponents = (tree: Root): string[] => {
  const names = new Set<string>()
  walk(tree as unknown as DocumentNode, (node) => {
    if (node.type === "mdxjsEsm" || node.type === "yaml") return
    // A comment written as an MDX expression renders as nothing anywhere.
    if (isCommentExpression(node)) return
    if (!node.type.startsWith("mdx") && !node.type.endsWith("Directive")) return
    // A host's component for a Markdown image renders as that image.
    if (capturedImage(node)) return
    names.add(node.name ? `<${node.name}>` : node.type)
  })
  return [...names]
}

/** Whether a tree holds a whole group of tabs. */
export const holdsTabs = (tree: Root): boolean => {
  let found = false
  walk(tree as unknown as DocumentNode, (node) => {
    if (node.data?.cudoc?.kind === "tabs") found = true
  })
  return found
}

/** Each heading a stored tree has, by node, with the tab it stands in. */
const headingTabs = new WeakMap<object, Map<object, number | null>>()

/**
 * The tab a heading of `tree` stands in, as `document#tab-n` with tabs
 * numbered in document order, or `null` outside every tab.
 */
export const tabOf = (
  documentId: string,
  tree: Root,
  heading: object | undefined,
): string | null => {
  if (!heading) return null
  let tabs = headingTabs.get(tree)
  if (!tabs) {
    const found = new Map<object, number | null>()
    let count = 0
    const visit = (node: DocumentNode, tab: number | null) => {
      if (node.type === "heading") found.set(node, tab)
      const inner = node.data?.cudoc?.kind === "tab" ? count++ : tab
      node.children?.forEach((child) => visit(child, inner))
    }
    visit(tree as unknown as DocumentNode, null)
    headingTabs.set(tree, found)
    tabs = found
  }
  const tab = tabs.get(heading)
  return tab === undefined || tab === null ? null : `${documentId}#tab-${tab}`
}

/**
 * The sections a copy puts on the page, as `EmbedProvenanceTake` records
 * them: the document id for a whole document, then every heading the copy
 * holds.
 */
export const copiedSections = (
  documentId: string,
  copy: Root,
  whole: boolean,
): string[] => {
  const sections = whole ? [documentId] : []
  walk(copy as unknown as DocumentNode, (node) => {
    if (node.type !== "heading") return
    const id = getHeadingAnchorId(node as never)
    if (id) sections.push(`${documentId}#${id}`)
  })
  return sections
}
