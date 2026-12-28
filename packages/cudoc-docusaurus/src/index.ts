/**
 * Docusaurus adapter.
 *
 * The anchors have to exist before Docusaurus assigns its own heading ids.
 *
 * The arrangement itself is `createHostPlugins`, shared with the Nextra
 * adapter. What is specific to Docusaurus is the theme below, because this is
 * the host where components are contributed by a plugin rather than named in a
 * config file.
 */

import path from "node:path"
import { fileURLToPath } from "node:url"
import type { PluggableList } from "unified"
import { createHostPlugins, type HostPluginOptions } from "cudoc-remark"
import {
  isCudoc,
  replaceVariables,
  resolveSyntax,
  resolveVariables,
  type DocumentOptions,
} from "@cudoment/cudoc/document"

export type CudocDocusaurusOptions = HostPluginOptions

/**
 * The remark plugins to hand to `beforeDefaultRemarkPlugins`.
 *
 * They must run before Docusaurus assigns heading ids in its default plugins.
 */
export const cudocRemarkPlugins = (
  options: CudocDocusaurusOptions = {},
): PluggableList => createHostPlugins(options, "cudoc-docusaurus", "docusaurus")

/** What Docusaurus hands its `markdown.parseFrontMatter` hook. */
export type ParseFrontMatterParams = {
  filePath: string
  fileContent: string
  defaultParseFrontMatter: (params: {
    filePath: string
    fileContent: string
  }) => Promise<ParsedFrontMatter>
}

/** What the hook returns: the front matter, and the text after it. */
export type ParsedFrontMatter = {
  frontMatter: Record<string, unknown>
  content: string
}

/** The document options the hook reads. */
export type CudocParseFrontMatterOptions = Pick<
  DocumentOptions,
  "syntax" | "variables"
>

/** A code fence: up to three spaces, then three or more backticks or tildes. */
const FENCE = /^ {0,3}(`{3,}|~{3,})/

/**
 * Where the bracket opened at `from` closes, `]` or `)`, past nested pairs,
 * escapes and code spans; -1 when it does not.
 */
const closing = (text: string, from: number): number => {
  const open = text[from]!
  const close = open === "[" ? "]" : ")"
  let depth = 0
  for (let at = from; at < text.length; at++) {
    const char = text[at]
    if (char === "\\") at++
    else if (char === "`") at = codeSpanEnd(text, at) - 1
    else if (char === open) depth++
    else if (char === close && --depth === 0) return at
  }
  return -1
}

/** Where the backtick run at `from` ends its code span, or the run alone. */
const codeSpanEnd = (text: string, from: number): number => {
  const run = text.slice(from).match(/^`+/)![0]
  const end = text
    .slice(from + run.length)
    .match(new RegExp(`(?<!\`)${run}(?!\`)`))
  return end ? from + run.length + end.index! + run.length : from + run.length
}

/**
 * A heading's text cut into parts, each marked `true` when it is the
 * heading's own text, where cudoc reads its markers, and `false` for a
 * code span, a link or link reference with its destination, an autolink or
 * raw HTML, which cudoc leaves as written.
 */
const headingParts = (text: string): [string, boolean][] => {
  const parts: [string, boolean][] = []
  let plain = ""
  const other = (part: string) => {
    if (plain) parts.push([plain, true])
    plain = ""
    parts.push([part, false])
  }
  for (let at = 0; at < text.length;) {
    const char = text[at]!
    if (char === "\\") {
      plain += text.slice(at, at + 2)
      at += 2
      continue
    }
    if (char === "`") {
      const end = codeSpanEnd(text, at)
      other(text.slice(at, end))
      at = end
      continue
    }
    if (char === "<") {
      const end = text.indexOf(">", at)
      if (end > at) {
        other(text.slice(at, end + 1))
        at = end + 1
        continue
      }
    }
    const start = char === "!" && text[at + 1] === "[" ? at + 1 : at
    if (text[start] === "[") {
      let end = closing(text, start)
      if (end > 0) {
        const next = text[end + 1]
        if (next === "(" || next === "[") {
          const after = closing(text, end + 1)
          if (after > 0) end = after
        }
        other(text.slice(at, end + 1))
        at = end + 1
        continue
      }
    }
    plain += char
    at++
  }
  if (plain) parts.push([plain, true])
  return parts
}

/**
 * The text Docusaurus reads a page's title and description from, as the page
 * shows it: each heading without the id and badge markers cudoc takes out of
 * it, and each variable replaced by its value. Code blocks keep their headings
 * as written; Docusaurus skips them.
 */
const metadataText = (
  content: string,
  options: CudocParseFrontMatterOptions,
): string => {
  const syntax = resolveSyntax(options.syntax)
  const variables = resolveVariables(options.variables)
  const markers = [
    isCudoc(syntax.headingAnchor) ? /\(#[^\s)]+\)/g : undefined,
    isCudoc(syntax.badge) ? /\(@[^)]*[^)\s][^)]*\)/g : undefined,
  ].filter((marker) => marker !== undefined)
  // cudoc reads markers in the heading's own text alone: inline code, a
  // link, a link reference, an autolink and raw HTML keep theirs, and their
  // spaces, as written. A marker is marked first, and the space before it
  // goes with it where a space, the end of an emphasis or the end of the
  // heading follows, as the compiled title shows none there.
  const cut = (text: string) =>
    headingParts(text)
      .map(([part, plain]) =>
        plain
          ? markers.reduce((kept, marker) => kept.replace(marker, "\0"), part)
          : part,
      )
      .join("")
      .replace(/[ \t]*\0(?=[ \t*_~]|$)/g, "")
      .replace(/\0/g, "")
      .trimEnd()
  const lines = content.split(/(?<=\n)/)
  let fence: string | undefined
  for (const [index, line] of lines.entries()) {
    const opening = line.match(FENCE)?.[1]
    if (fence) {
      if (
        opening &&
        opening[0] === fence[0] &&
        opening.length >= fence.length &&
        !line.trim().slice(opening.length).trim()
      )
        fence = undefined
      continue
    }
    if (opening) {
      fence = opening
      continue
    }
    const ending = line.match(/\r?\n$/)?.[0] ?? ""
    const text = line.slice(0, line.length - ending.length)
    const atx = text.match(/^( {0,3}#{1,6}[ \t]+)(.*)$/)
    if (atx) lines[index] = `${atx[1]}${cut(atx[2]!)}${ending}`
    // A setext heading: a line of text underlined by `=` or `-` alone.
    else if (
      text.trim() &&
      /^ {0,3}(=+|-+)[ \t]*\r?$/.test(
        lines[index + 1]?.replace(/\n$/, "") ?? "",
      )
    )
      lines[index] = `${cut(text)}${ending}`
  }
  const cleaned = lines.join("")
  return variables ? replaceVariables(cleaned, variables) : cleaned
}

/**
 * Docusaurus's `markdown.parseFrontMatter` hook, made with the site's
 * document options.
 *
 * Docusaurus reads a page's title and description from the file again, with
 * regular expressions, rather than from the compiled page, so
 * `# Features (#features)` would title the page "Features (#features)" and
 * describe it as "features)". The hook parses the front matter as Docusaurus
 * does and hands back the text after it with cudoc's heading markers taken
 * out and its variables replaced. The page itself is compiled from the file,
 * so its `h1`, `contentTitle` and table of contents stay Docusaurus's own.
 */
export const cudocParseFrontMatter = (
  options: CudocParseFrontMatterOptions = {},
): ((params: ParseFrontMatterParams) => Promise<ParsedFrontMatter>) => {
  if (typeof options !== "object" || options === null)
    throw new TypeError("cudoc-docusaurus: options must be an object")
  // Checked while the config loads, where a mistake is easiest to place.
  resolveSyntax(options.syntax)
  resolveVariables(options.variables)
  return async (params) => {
    const parsed = await params.defaultParseFrontMatter(params)
    return { ...parsed, content: metadataText(parsed.content, options) }
  }
}

const themePath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "theme",
)

type DocusaurusPlugin = {
  name: string
  getThemePath: () => string
}

/**
 * The Docusaurus plugin, which contributes nothing but the theme components.
 *
 * cudoc emits capitalized elements, and MDX throws at render time when one is
 * missing. Adding this plugin layers a `MDXComponents` over the site's own so
 * the names resolve without anyone swizzling anything.
 */
const cudocDocusaurus = (): DocusaurusPlugin => ({
  name: "cudoc-docusaurus",
  getThemePath: () => themePath,
})

export default cudocDocusaurus
export { promoteAnchorIds } from "cudoc-remark"
export type { HostPluginOptions, PromoteAnchorIdsOptions } from "cudoc-remark"
