import type { Heading, Parent, Root } from "mdast"
import { visit } from "unist-util-visit"
import {
  collectSections,
  type CollectedSection,
  type SectionSelection,
} from "../sections.js"
import {
  findSectionEnd,
  getHeadingAnchorId,
} from "../internal/core/query/sections.js"

/** The selection keys that choose headings, as opposed to shaping each section. */
const FILTERS = ["anchors", "titles", "depth"] as const

/**
 * The sections one embed source copies, read the same way by the resolver,
 * the checker and preparation.
 *
 * A source without an anchor selects from the whole document. A source with
 * an anchor scopes the selection to the section that anchor starts: with no
 * `anchors`, `titles` or `depth` in `select` the anchored section itself is
 * copied, and with any of them `select` chooses among the headings inside
 * that section, the anchored heading included. So `guide.md#geo` with
 * `depth: 5` takes every `#####` section under `#geo`, and a selection that
 * names the anchored heading itself still takes that one section.
 *
 * Throws when the anchor names no section, when `select` names a section
 * the document does not have, and when an entry of `select.anchors` is not
 * inside the anchored section; returns an empty list when nothing in
 * the scope matches, which the caller reports.
 */
export function embedSections(
  tree: Root,
  anchor: string | undefined,
  select: SectionSelection | undefined,
): CollectedSection[] {
  if (anchor === undefined) return collectSections(tree, select)
  const filters = !!select && FILTERS.some((key) => select[key] !== undefined)
  if (!filters) return collectSections(tree, { ...select, anchors: [anchor] })
  // Fails with the missing anchor named, before `select` is looked at.
  collectSections(tree, { anchors: [anchor] })
  const id = anchor.replace(/^#/, "")
  const inside = new Set<Heading>()
  visit(tree, "heading", (heading, index, parent) => {
    if (
      typeof index !== "number" ||
      !parent ||
      getHeadingAnchorId(heading) !== id
    )
      return
    const children = (parent as Parent).children
    const end = findSectionEnd(parent as Parent, index, heading.depth)
    for (const node of children.slice(index, end))
      visit(node, "heading", (nested) => {
        inside.add(nested)
      })
  })
  const sections = collectSections(tree, select).filter((section) =>
    inside.has(section.heading),
  )
  // An anchor `select` names outside the scope would be dropped silently.
  for (const name of select?.anchors ?? [])
    if (
      !sections.some((section) => section.anchorId === name.replace(/^#/, ""))
    )
      throw new Error(
        `cudoc: missing section: #${name.replace(/^#/, "")} is not inside #${id}`,
      )
  return sections
}
