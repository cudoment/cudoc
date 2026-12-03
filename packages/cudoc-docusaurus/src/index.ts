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
    isCudoc(syntax.badge) ? /\(@[^)]*\)/g : undefined,
  ].filter((marker) => marker !== undefined)
  // Inline code keeps its text, as cudoc reads markers in text alone.
  const cut = (text: string) =>
    text
      .split(/(`+[^`]*`+)/)
      .map((part, index) =>
        index % 2
          ? part
          : markers.reduce((kept, marker) => kept.replace(marker, ""), part),
      )
      .join("")
      .replace(/[ \t]{2,}/g, " ")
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
