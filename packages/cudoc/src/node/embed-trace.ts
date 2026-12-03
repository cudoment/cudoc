import type { Root } from "mdast"
import type { StoredDocument } from "./library.js"

/** How a spliced node was made: copied text, a table of rows, or a tree. */
type Render = "section" | "table" | "tree"

/**
 * One piece of content the resolver put on a page: a section it copied or
 * read as a table row, or a document a tree listed. The checker's embed
 * policies read these, so they judge the page the build makes, after
 * `replace` and with every nested embed expanded, not the fences as written.
 */
export type EmbedTake = {
  document: StoredDocument
  /** The section taken; absent for a whole document and for a tree line. */
  anchorId?: string
  render: Render
  /**
   * The source as the fence that took it spells it: for a nested fence, as
   * the copy holds it after the embedding fence's `replace`.
   */
  reference: string
  /** Whether it came through a fence nested in what the page's fence took. */
  nested: boolean
  /**
   * Text copied onto the page, through copies only: the copy as built,
   * after `replace` and before the fences nested in it are expanded, which
   * report their own takes.
   */
  copy?: Root
  /**
   * With `copy`, each section it puts on the page as `id#anchor`, every
   * heading inside included, and the document id for a whole document.
   */
  sections?: string[]
}

/** What a traced resolution records, and how it compiles a replaced copy. */
export type EmbedTrace = {
  takes: EmbedTake[]
  /**
   * Compile replaced Markdown with the standalone compiler when the library
   * has no synchronous host compiler, as `cudoc check` must.
   */
  standalone?: boolean
}

/**
 * The trace a resolution records into, by the context object passed to
 * `resolveEmbed`. Internal to the checker; a context not in it is resolved
 * without recording anything.
 */
export const embedTraces = new WeakMap<object, EmbedTrace>()
