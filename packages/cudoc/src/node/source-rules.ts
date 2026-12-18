/**
 * The checks that read a document's source text and nothing else: forbidden
 * hosts and asset prefixes, the callouts and components a site allows, MDX
 * expressions, and the sync rules a project writes itself.
 *
 * They need no collected library, so they run in two places with the same
 * result: over the source snapshots of a collected library inside
 * `checkReferences`, and over the files on disk when collection failed, as
 * `cudoc check --source`, `cudoc dev --check` and the language server do.
 * Findings come from the parsed syntax, so code, code spans, HTML comments
 * and MDX comments never match.
 */

import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { domainToASCII, domainToUnicode } from "node:url"
import type { Code, Html, Root } from "mdast"
import type { Position } from "unist"
import { fromHtml } from "hast-util-from-html"
import { unified } from "unified"
import remarkParse from "remark-parse"
import remarkGfm from "remark-gfm"
import remarkFrontmatter from "remark-frontmatter"
import remarkMdx from "remark-mdx"
import remarkDirective from "remark-directive"
import { visit } from "unist-util-visit"
import {
  canonicalCalloutType,
  componentUrlAttributes,
  hasDynamicAttributes,
  isCudoc,
  isHost,
  resolveSyntax,
  staticAttributes,
  type DocumentNode,
  type DocumentOptions,
} from "../document.js"
import type { ReferenceIssue, CheckOptions, CheckResult } from "./check.js"
import { listSources } from "./collect.js"
import type { Library } from "./library.js"
import { resolveRoots } from "./roots.js"
import { codeSpans, withoutCode } from "./source-tables.js"
import { markdownItIdentity, readContainers } from "./parsed-tables.js"
import { closestNames } from "./suggest.js"
import { validateFinding, validateSourceOptions } from "./rule-validation.js"

/** What a rule reports: where, what, and optionally a replacement. */
export type CheckRuleFinding = {
  message: string
  /** 1-based, as unist. Absent: the top of the document. */
  position?: Position
  /** The text the finding is about, as written; what a suggestion replaces. */
  reference?: string
  /** Replacements for `reference`, nearest first; an editor offers each as a quick fix. */
  suggestions?: string[]
  /** Overrides the rule's own severity. */
  severity?: "error" | "warning"
  /**
   * The edit that fixes the finding: `text` in place of `range`, or of
   * `position` without one; an empty range inserts. `cudoc check --fix`
   * writes it into the file and an editor offers it as a quick fix.
   */
  fix?: { text: string; range?: Position }
}

/** One document's source, as a `source` rule reads it. */
export type CheckRuleSource = {
  id: string
  /** The library path with its extension. */
  sourcePath: string
  format: "md" | "mdx"
  private: boolean
  /** The file's text. */
  text: string
  /** The text with code, raw HTML, MDX expressions and front matter blanked to spaces; offsets kept. */
  visibleText: string
  /** The text parsed as Markdown with GFM and front matter, as MDX for `.mdx`; absent when it does not parse. */
  tree?: Root
}

/**
 * A finding of a `library` rule names the document it is about, or a file
 * that no document stands for, such as a translation that is missing, by
 * its path from the working directory. Without a document it has no place
 * in the file.
 */
export type CheckRuleLibraryFinding = CheckRuleFinding &
  (
    | { documentId: string; sourcePath?: never }
    | {
        sourcePath: string
        documentId?: never
      }
  )

type RuleBase = { name: string; severity?: "error" | "warning" }

/**
 * A synchronous rule of `check.rules`: a `source` rule reads each document's
 * source and runs even when collection failed; a `library` rule reads the
 * collected library and runs with it. A rule has exactly one of the two.
 */
export type CheckRule =
  | (RuleBase & {
      source: (file: CheckRuleSource) => CheckRuleFinding[] | void
      library?: never
    })
  | (RuleBase & {
      library: (library: Library) => CheckRuleLibraryFinding[] | void
      source?: never
    })

/** The issue codes the source stage reports itself; `custom-rule` joins them for a `source` rule. */
export const SOURCE_ISSUE_CODES = [
  "forbidden-host",
  "forbidden-asset-prefix",
  "missing-asset-prefix",
  "disallowed-callout",
  "forbidden-component",
  "mdx-expression",
] as const

type Settings = Pick<
  DocumentOptions,
  "host" | "syntax" | "calloutTypes" | "components" | "componentUrlAttributes"
> & {
  /**
   * The directories the site's markdown-it is loaded from, the first that
   * has it, to read VitePress's and Eleventy's `::: type` containers.
   */
  from?: readonly string[]
}

const names = (value: unknown, what: string, pattern: RegExp): string[] => {
  if (value === undefined) return []
  if (
    !Array.isArray(value) ||
    value.some((item) => typeof item !== "string" || !pattern.test(item))
  )
    throw new TypeError(`cudoc: check ${what}`)
  return value as string[]
}

export type ResolvedSourceChecks = {
  hosts: { name: string; subdomainsOnly: boolean }[]
  prefixes: string[]
  required: string[]
  /** The allowed types, and whether they are compared as written. */
  callouts: { types: Set<string>; exact: boolean } | undefined
  components: Set<string>
  expressions: boolean
  rules: CheckRule[]
  /** Whether anything is set that the library stage or the source stage runs. */
  active: boolean
  /** Whether anything reads source text, which needs each document parsed. */
  sourceStage: boolean
}

/** The source-stage options, checked. Throws a `TypeError` for anything malformed. */
export function resolveSourceChecks(
  options: CheckOptions,
): ResolvedSourceChecks {
  const hostShape =
    "forbiddenHosts must list host names such as example.com or *.example.com"
  // A name in any script is compared as the URL parser writes it, in
  // punycode, so `예시.kr` matches `https://예시.kr/` and `xn--`.
  const hosts = names(options.forbiddenHosts, hostShape, /\S/).map((entry) => {
    const name = domainToASCII(entry.replace(/^\*\./, ""))
    if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(name))
      throw new TypeError(`cudoc: check ${hostShape}`)
    return { name, subdomainsOnly: entry.startsWith("*.") }
  })
  const prefixes = names(
    options.forbiddenAssetPrefixes,
    "forbiddenAssetPrefixes must list paths starting with /, such as /internal/",
    /^\/\S*$/,
  )
  const requiredValue =
    typeof options.requiredAssetPrefix === "string"
      ? [options.requiredAssetPrefix]
      : options.requiredAssetPrefix
  const required = names(
    requiredValue,
    "requiredAssetPrefix must be a path starting with /, such as /public/, or a list of them",
    /^\/\S*$/,
  )
  const calloutOption: unknown = options.allowedCallouts
  const calloutShape =
    "allowedCallouts must list callout type names, or be { exact: [...] }"
  // Only the two documented shapes: an object with another key, or none,
  // would otherwise read as an empty list and refuse every callout.
  const exact =
    calloutOption !== undefined &&
    calloutOption !== null &&
    !Array.isArray(calloutOption)
  if (exact) {
    if (typeof calloutOption !== "object")
      throw new TypeError(`cudoc: check ${calloutShape}`)
    const keys = Object.keys(calloutOption)
    const other = keys.find((key) => key !== "exact")
    if (other !== undefined)
      throw new TypeError(
        `cudoc: check allowedCallouts has an unknown key "${other}"; it takes a list of callout type names, or { exact: [...] }`,
      )
    if (!keys.includes("exact"))
      throw new TypeError(
        'cudoc: check allowedCallouts { exact } needs a list of callout type names, such as { exact: ["NOTE"] }',
      )
  }
  const callouts =
    calloutOption === undefined
      ? undefined
      : {
          exact,
          types: new Set(
            names(
              exact
                ? ((calloutOption as { exact: unknown }).exact ?? false)
                : calloutOption === null
                  ? false
                  : calloutOption,
              calloutShape,
              /^[a-z][\w-]*$/i,
            ).map((type) => (exact ? type : canonicalCalloutType(type))),
          ),
        }
  const components = new Set(
    names(
      options.forbiddenComponents,
      "forbiddenComponents must list component or tag names",
      /^[A-Za-z][\w.:-]*$/,
    ),
  )
  if (
    options.mdxExpressions !== undefined &&
    typeof options.mdxExpressions !== "boolean"
  )
    throw new TypeError("cudoc: check mdxExpressions must be true or false")
  if (options.rules !== undefined && !Array.isArray(options.rules))
    throw new TypeError("cudoc: check rules must be a list")
  const seen = new Set<string>()
  const rules = (options.rules ?? []).map((rule) => {
    if (
      !rule ||
      typeof rule !== "object" ||
      typeof rule.name !== "string" ||
      !rule.name
    )
      throw new TypeError("cudoc: each check rule needs a name")
    if (seen.has(rule.name))
      throw new TypeError(`cudoc: check rule "${rule.name}" is listed twice`)
    seen.add(rule.name)
    if (
      (typeof rule.source === "function") ===
      (typeof rule.library === "function")
    )
      throw new TypeError(
        `cudoc: check rule "${rule.name}" needs exactly one of source and library, as a function`,
      )
    if (
      rule.severity !== undefined &&
      rule.severity !== "error" &&
      rule.severity !== "warning"
    )
      throw new TypeError(
        `cudoc: check rule "${rule.name}" severity must be error or warning`,
      )
    return rule
  })
  const hasSourceChecks =
    hosts.length > 0 ||
    prefixes.length > 0 ||
    required.length > 0 ||
    callouts !== undefined ||
    components.size > 0 ||
    options.mdxExpressions === true ||
    rules.some((rule) => typeof rule.source === "function")
  return {
    hosts,
    prefixes,
    required,
    callouts,
    components,
    expressions: options.mdxExpressions === true,
    rules,
    active:
      hasSourceChecks ||
      rules.some((rule) => typeof rule.library === "function"),
    sourceStage: hasSourceChecks,
  }
}

/**
 * Whether `options` sets anything that reads source text, so that a failed
 * collection has something to report from the files. Throws for a malformed
 * option, as the check does.
 */
export const hasSourceChecks = (options: CheckOptions): boolean =>
  resolveSourceChecks(options).sourceStage

/** Whether an issue came from the source stage, so a failed collection still reports it. */
export const isSourceStageIssue = (
  issue: ReferenceIssue,
  options: CheckOptions,
): boolean =>
  (SOURCE_ISSUE_CODES as readonly string[]).includes(issue.code) ||
  (issue.code === "custom-rule" &&
    (options.rules ?? []).some(
      (rule) => rule.name === issue.rule && typeof rule.source === "function",
    ))

/**
 * The tree of a source, with the host's directives where it reads them. An
 * `.mdx` file that does not parse as MDX, the very
 * failure collection reports, is read as Markdown so the checks that need
 * only links and raw tags still run.
 */
const parse = (
  written: string,
  mdx: boolean,
  directives: boolean,
  admonitions?: readonly string[],
): { tree?: Root; mdxFailed: boolean } => {
  const titled = admonitions
    ? admonitionLabels(written, admonitions)
    : undefined
  const text = titled?.text ?? written
  const processor = (withMdx: boolean, frontMatter = true) => {
    const processor = unified().use(remarkParse).use(remarkGfm)
    if (frontMatter) processor.use(remarkFrontmatter)
    // Docusaurus and Starlight read `:::type` with remark-directive, as
    // their collection does, so a callout in a quote or a list item is one.
    if (directives) processor.use(remarkDirective)
    if (withMdx) processor.use(remarkMdx)
    return processor
  }
  const build = (withMdx: boolean) => {
    const tree = processor(withMdx).parse(text)
    if (!withMdx) boundRawBlocks(tree, text, processor(false, false))
    return tree
  }
  const back = (tree: Root) => {
    if (titled) mapPositions(tree, written, titled.origin)
    return tree
  }
  try {
    return { tree: back(build(mdx)), mdxFailed: false }
  } catch {
    if (!mdx) return { mdxFailed: false }
    try {
      return { tree: back(build(false)), mdxFailed: true }
    } catch {
      return { mdxFailed: true }
    }
  }
}

/** The admonition names Docusaurus reads unless a site sets its own. */
const DOCUSAURUS_ADMONITIONS = [
  "secondary",
  "info",
  "success",
  "danger",
  "note",
  "tip",
  "warning",
  "important",
  "caution",
]

/**
 * Docusaurus's `mdx1Compat.admonitions` rewrite, which turns `:::note Title`
 * into `:::note[Title]` on every line before MDX reads the file, as its
 * `admonitionTitleToDirectiveLabel` does. `origin` holds, for each offset
 * of the rewritten text, the offset of the text as written; undefined when
 * no line changes.
 */
const admonitionLabels = (
  text: string,
  keywords: readonly string[],
): { text: string; origin: number[] } | undefined => {
  const names = keywords
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|")
  const line = new RegExp(
    `^((?:> ?)*(?: +|\t+)?:{3,}(?:${names}))( +)(.*)$`,
    "gm",
  )
  let rewritten = ""
  const origin: number[] = []
  let from = 0
  const keep = (to: number) => {
    for (let at = from; at < to; at++) origin.push(at)
    rewritten += text.slice(from, to)
  }
  for (const match of text.matchAll(line)) {
    const [, head, spaces, title] = match as unknown as [
      string,
      string,
      string,
      string,
    ]
    const open = match.index + head.length
    keep(open)
    // `[` stands for the spaces, the title keeps its own offsets and `]`
    // for the end of the line.
    origin.push(open)
    for (let at = 0; at < title.length; at++)
      origin.push(open + spaces.length + at)
    origin.push(open + spaces.length + title.length)
    rewritten += `[${title}]`
    from = open + spaces.length + title.length
  }
  if (!from) return undefined
  keep(text.length)
  origin.push(text.length)
  return { text: rewritten, origin }
}

/**
 * Moves every position in a tree parsed from a rewrite that keeps the
 * lines back to the text as written: offsets through `origin`, columns
 * from the offset on the same line.
 */
const mapPositions = (tree: Root, text: string, origin: number[]) => {
  const starts = [0]
  for (let at = 0; at < text.length; at++)
    if (text[at] === "\n") starts.push(at + 1)
  const seen = new Set<object>()
  const point = (value: { line: number; column: number; offset?: number }) => {
    if (seen.has(value) || value.offset === undefined) return
    seen.add(value)
    const offset = origin[value.offset] ?? text.length
    value.offset = offset
    value.column = offset - starts[value.line - 1]! + 1
  }
  const walk = (value: unknown) => {
    if (!value || typeof value !== "object") return
    if (Array.isArray(value)) return value.forEach(walk)
    for (const [key, entry] of Object.entries(value)) {
      if (key === "estree") continue
      if (key === "position" && entry && typeof entry === "object") {
        const position = entry as Position
        if (position.start) point(position.start)
        if (position.end) point(position.end)
      } else walk(entry)
    }
  }
  walk(tree)
}

/** A block of raw HTML that runs to a closing tag of the same four. */
const RAW_BLOCK = /^<(pre|script|style|textarea)(?=[\s>]|$)/i
const RAW_BLOCK_END = /<\/(?:pre|script|style|textarea)>/i

/**
 * Ends each block of raw HTML at the top of the tree that opens with
 * `<pre>`, `<script>`, `<style>` or `<textarea>` and never reaches a
 * closing tag at its first blank line, and reads what follows as Markdown,
 * positions kept. CommonMark runs such a block to the end of the file, so
 * one missing closing tag would hide every later finding.
 */
const boundRawBlocks = (
  tree: Root,
  text: string,
  markdown: { parse(text: string): Root },
): void => {
  for (let index = 0; index < tree.children.length; index++) {
    const node = tree.children[index]!
    const start = node.position?.start.offset
    if (
      node.type !== "html" ||
      start === undefined ||
      !RAW_BLOCK.test(node.value) ||
      RAW_BLOCK_END.test(node.value)
    )
      continue
    const blank = /\r?\n[ \t]*\r?\n/.exec(node.value)
    if (!blank) continue
    const cut = start + blank.index + blank[0].length
    const line = text.slice(0, cut).split("\n").length
    const rest = markdown.parse(text.slice(cut))
    visit(rest, (child) => {
      const at = child.position
      if (!at) return
      for (const point of [at.start, at.end]) {
        point.line += line - 1
        if (point.offset !== undefined) point.offset += cut
      }
    })
    node.value = node.value.slice(0, blank.index)
    node.position!.end = {
      ...pointAt(text, start + blank.index),
      offset: start + blank.index,
    }
    tree.children.splice(index + 1, tree.children.length, ...rest.children)
  }
}

/**
 * The container names cudoc-markdown-it reads as a callout: the five types
 * and the host names `canonicalCalloutType` maps onto them.
 */
const CONTAINER_CALLOUTS = [
  "note",
  "tip",
  "important",
  "warning",
  "caution",
  "info",
  "default",
  "danger",
  "error",
  "warn",
]

/** The 1-based line and column of an offset in a text. */
const pointAt = (text: string, offset: number) => {
  const before = text.slice(0, offset).split("\n")
  return { line: before.length, column: before.at(-1)!.length + 1 }
}

/**
 * A copy of the source with what is not text blanked, offsets kept: code,
 * front matter and HTML comments, as the Markdown parse of a document MDX
 * refused places them.
 */
const blankedSource = (text: string, tree: Root): string => {
  const ranges: [number, number][] = []
  visit(tree, (raw) => {
    const node = raw as unknown as DocumentNode & { position?: Position }
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (start === undefined || end === undefined) return
    if (["code", "inlineCode", "yaml", "toml"].includes(node.type))
      ranges.push([start, end])
  })
  let blanked = text
  for (const [start, end] of ranges)
    blanked =
      blanked.slice(0, start) +
      blanked.slice(start, end).replace(/[^\n]/g, " ") +
      blanked.slice(end)
  return blanked.replace(/<!--[\s\S]*?-->/g, (comment) =>
    comment.replace(/[^\n]/g, " "),
  )
}

/** Where the JSX tag opening at `from` ends, past strings and brace groups, or -1. */
const tagEnd = (text: string, from: number): number => {
  let depth = 0
  let quote = ""
  for (let i = from + 1; i < text.length; i++) {
    const char = text[i]!
    if (quote) {
      if (char === "\\") i++
      else if (char === quote) quote = ""
      continue
    }
    if (char === '"' || char === "'" || (depth > 0 && char === "`"))
      quote = char
    else if (char === "{") {
      // A bare expression in prose such as "a <b and {one}" cannot be
      // part of a JSX opening tag. Only attribute values and spreads can.
      if (depth === 0) {
        let before = i - 1
        while (before > from && /\s/.test(text[before]!)) before--
        if (text[before] !== "=" && !/^\{\s*\.\.\./.test(text.slice(i)))
          return -1
      }
      depth++
    } else if (char === "<" && depth === 0) return -1
    else if (char === "}") depth--
    else if (char === ">" && depth <= 0) return i
  }
  return -1
}

/**
 * The bare `{...}` expressions of a source MDX refused to parse, read from
 * its raw text so a position is the real one. A JSX tag is stepped over
 * whole, so its attribute expressions never count, and so are escaped
 * braces, comments and entities. A group closed on its line ends there; one
 * that is not is the `{` and the word after it.
 */
const rawExpressions = (
  source: string,
  text = source,
): {
  expressions: { index: number; text: string; closed: boolean }[]
  comments: [number, number][]
} => {
  const found: { index: number; text: string; closed: boolean }[] = []
  const comments: [number, number][] = []
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!
    if (char === "\\") {
      i++
      continue
    }
    if (char === "<" && /[A-Za-z/>]/.test(source[i + 1] ?? "")) {
      const end = tagEnd(source, i)
      if (end >= 0) i = end
      continue
    }
    if (char !== "{") continue
    // Nothing but comments between the braces, so `{/* a */ x /* b */}`
    // is an expression and not a comment.
    COMMENT_GROUP.lastIndex = i
    const comment = COMMENT_GROUP.exec(text)
    if (comment) {
      comments.push([i, i + comment[0].length])
      i += comment[0].length - 1
      continue
    }
    let depth = 0
    let end = -1
    for (let j = i; j < source.length && source[j] !== "\n"; j++) {
      if (source[j] === "/") {
        JS_COMMENT.lastIndex = j
        const comment = JS_COMMENT.exec(text)
        if (comment) {
          j += comment[0].length - 1
          continue
        }
      }
      if (source[j] === "{") depth++
      else if (source[j] === "}" && --depth === 0) {
        end = j + 1
        break
      }
    }
    if (end >= 0) {
      found.push({ index: i, text: text.slice(i, end), closed: true })
      i = end - 1
      continue
    }
    const open = /^\{[^\s<{}]*/.exec(source.slice(i))![0]
    found.push({ index: i, text: open, closed: false })
    i += open.length - 1
  }
  return { expressions: found, comments }
}

/**
 * The schemes a browser reads an address of as WHATWG URL "special" ones:
 * `\` stands for `/` in them, and the slashes before the host may be
 * missing or doubled, so `https:\\example.com` and `https:example.com` both
 * go to example.com.
 */
const SPECIAL_SCHEME = /^(?:https?|wss?|ftp):/i

/** Two slashes, either way round, which start a host on the page's scheme. */
const NETWORK_PATH = /^[\\/]{2}/

const hostOf = (url: string): string | undefined => {
  const address = url.trim()
  if (
    !NETWORK_PATH.test(address) &&
    !SPECIAL_SCHEME.test(address) &&
    !/^[a-z][a-z\d+.-]*:\/\//i.test(address)
  )
    return undefined
  try {
    // A trailing dot names the same host, `example.com.`.
    return new URL(
      NETWORK_PATH.test(address) ? `https:${address}` : address,
    ).hostname
      .toLowerCase()
      .replace(/\.+$/, "")
  } catch {
    return undefined
  }
}

/** A host as a reader writes it: `예시.kr` rather than its punycode. */
const shownHost = (name: string): string => domainToUnicode(name) || name

const isLocal = (url: string): boolean =>
  !!url &&
  !NETWORK_PATH.test(url) &&
  !/^[a-z][a-z\d+.-]*:/i.test(url) &&
  !/^[#?]/.test(url)

/** A local URL as a site path: root-relative as written, relative joined to the document's folder. */
const sitePath = (url: string, sourcePath: string): string => {
  let pathname = url.split(/[?#]/)[0] ?? ""
  try {
    pathname = decodeURI(pathname)
  } catch {
    // Kept as written.
  }
  const parts = pathname.startsWith("/")
    ? []
    : `/${sourcePath}`.split("/").slice(0, -1)
  for (const part of pathname.split("/")) {
    if (part === "..") parts.pop()
    else if (part && part !== ".") parts.push(part)
  }
  const joined = parts.filter(Boolean).join("/")
  return `/${joined}${pathname.endsWith("/") && joined ? "/" : ""}`
}

const hasPrefix = (pathname: string, prefix: string): boolean =>
  prefix.endsWith("/")
    ? pathname.startsWith(prefix)
    : pathname === prefix || pathname.startsWith(`${prefix}/`)

// Stop at the first closing delimiter, including when code follows it.
const JS_COMMENT =
  /\/\*(?:[^*]|\*(?!\/))*\*\/|\/\/[^\r\n\u2028\u2029]*(?=[\r\n\u2028\u2029]|$)/y
const TRIVIA = "(?:\\s|" + JS_COMMENT.source + ")*"
const COMMENT_ONLY = new RegExp("^" + TRIVIA + "$")
const COMMENT_GROUP = new RegExp("\\{" + TRIVIA + "\\}", "y")

type HtmlAttribute = { name: string; value: string; valueAt: number }
type HtmlTag = { name: string; index: number; attributes: HtmlAttribute[] }
type HtmlContext = { textElement?: string }

const textElements = new Set([
  "iframe",
  "noembed",
  "noframes",
  "plaintext",
  "script",
  "style",
  "textarea",
  "title",
  "xmp",
])

/**
 * The tags of a raw HTML text with their attributes, read as a browser does:
 * a quoted value runs to its closing quote, whatever it holds, so `>` or
 * `src=` inside one is text. Offsets are into `text`.
 */
const htmlTags = (
  text: string,
  context: HtmlContext,
  inComment: (index: number) => boolean,
): HtmlTag[] => {
  const tags: HtmlTag[] = []
  const opening = /<!--(?:[\s\S]*?-->|[\s\S]*$)|<([A-Za-z][\w.:-]*)(?=[\s/>])/g
  while (opening.lastIndex < text.length) {
    // CommonMark can put an opening tag, its contents and the closing tag
    // in separate nodes. Carry this state until we see its matching end tag.
    if (context.textElement) {
      if (context.textElement === "plaintext") break
      const closing = new RegExp(
        "</" +
          context.textElement +
          "(?=[\\s/>])(?:[^>\"']|\"[^\"]*\"|'[^']*')*>",
        "gi",
      )
      closing.lastIndex = opening.lastIndex
      if (!closing.exec(text)) break
      context.textElement = undefined
      opening.lastIndex = closing.lastIndex
    }
    const match = opening.exec(text)
    if (!match) break
    if (!match[1]) continue
    const tag: HtmlTag = { name: match[1], index: match.index, attributes: [] }
    let i = opening.lastIndex
    while (i < text.length && text[i] !== ">" && text[i] !== "<") {
      if (/[\s/]/.test(text[i]!)) {
        i++
        continue
      }
      const name = /^[^\s"'<>/=]+/.exec(text.slice(i))?.[0]
      if (!name) {
        i++
        continue
      }
      i += name.length
      const equals = /^\s*=\s*/.exec(text.slice(i))
      if (!equals) {
        tag.attributes.push({ name, value: "", valueAt: i })
        continue
      }
      i += equals[0].length
      const quote = text[i]
      if (quote === '"' || quote === "'") {
        const close = text.indexOf(quote, i + 1)
        const end = close < 0 ? text.length : close
        tag.attributes.push({
          name,
          value: text.slice(i + 1, end),
          valueAt: i + 1,
        })
        i = close < 0 ? text.length : close + 1
      } else {
        const value = /^[^\s"'=<>`]*/.exec(text.slice(i))![0]
        tag.attributes.push({ name, value, valueAt: i })
        i += value.length
      }
    }
    if (text[i] === ">" && !inComment(tag.index)) {
      tags.push(tag)
      const name = tag.name.toLowerCase()
      if (textElements.has(name)) context.textElement = name
      i++
    }
    opening.lastIndex = Math.max(i, opening.lastIndex)
  }
  return tags
}

/**
 * The text with every tag blanked from its `<` to its `>`, offsets and line
 * breaks kept: a JSX tag's attributes are values MDX reads, so a Markdown
 * link written in one is no link. A quoted value or a `{…}` expression may
 * hold `>`.
 */
const blankTags = (text: string): string => {
  let out = ""
  let from = 0
  // A JSX name, which ends at a blank, `>` or `/>`: `<https://…>` and
  // `</img/a.png>` are addresses, as is anything in angle brackets right
  // after a link's `](` or a definition's `]:`.
  const opening =
    /<\/?[A-Za-z_$][\w$.-]*(?::[A-Za-z_$][\w$.-]*)?(?=[\s>]|\/\s*>)/g
  for (let match; (match = opening.exec(text));) {
    const before = text.slice(Math.max(0, match.index - 40), match.index)
    if (/\]\(\s*$|\]:\s*$/.test(before)) continue
    let end = match.index + match[0].length
    let quote = ""
    let braces = 0
    for (; end < text.length; end++) {
      const char = text[end]!
      if (quote) {
        if (char === quote) quote = ""
      } else if (braces) {
        if (char === "{") braces++
        else if (char === "}") braces--
      } else if (char === '"' || char === "'") quote = char
      else if (char === "{") braces++
      else if (char === ">") break
    }
    // A `<` that never closes is text, as the rest of the file is.
    if (end >= text.length) continue
    out +=
      text.slice(from, match.index) +
      text.slice(match.index, end + 1).replace(/[^\r\n]/g, " ")
    from = end + 1
    opening.lastIndex = from
  }
  return out + text.slice(from)
}

/**
 * Where a Markdown link, image or definition, `text` from its `[` or `![`,
 * writes its destination, when that is `written` exactly: past the label,
 * whose brackets nest and may be escaped, `(` or `:`, blanks and a `<`.
 */
const markdownDestination = (
  text: string,
  written: string,
): number | undefined => {
  let at = text.indexOf("[")
  let depth = 0
  for (; at < text.length; at++) {
    const char = text[at]
    if (char === "\\") at++
    else if (char === "[") depth++
    else if (char === "]" && --depth === 0) break
  }
  const opening = /^(?:\(|:)[ \t]*(?:\r?\n[ \t]*)?<?/.exec(text.slice(at + 1))
  if (depth !== 0 || !opening) return undefined
  const start = at + 1 + opening[0].length
  const after = text[start + written.length]
  return text.startsWith(written, start) &&
    (after === undefined || /[\s>)]/.test(after))
    ? start
    : undefined
}

/** Where an attribute, `name="value"` as `text` holds it whole, writes `written`. */
const attributeValue = (text: string, written: string): number | undefined => {
  const match = /^[^\s=]+\s*=\s*(["'])/.exec(text)
  return match && text === `${match[0]}${written}${match[1]}`
    ? match[0].length
    : undefined
}

/** Decode once using the HTML attribute context, then trim URL whitespace. */
const htmlAddress = (written: string): string => {
  let value = written
  if (written.includes("&")) {
    // Use a data attribute so HAST returns a string without URL normalization.
    const escaped = written.replaceAll('"', "&#34;")
    const element = fromHtml('<i data-url="' + escaped + '"></i>', {
      fragment: true,
    }).children[0]
    if (
      element?.type === "element" &&
      typeof element.properties.dataUrl === "string"
    )
      value = element.properties.dataUrl
  }
  return value.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "")
}

type Found = Omit<ReferenceIssue, "documentId" | "sourcePath">
type Attribute = {
  type: string
  name?: string
  value?: unknown
  position?: Position
}

/** The built-in findings of one source, in document order. */
function builtInFindings(
  file: CheckRuleSource,
  checks: ResolvedSourceChecks,
  settings: Settings,
  mdxFailed = false,
): Found[] {
  const found: Found[] = []
  const tree = file.tree
  if (!tree) return found
  const syntax = resolveSyntax(settings.syntax)
  const host = settings.host ?? "markdown"

  /** Where each line of the file starts. */
  const lineStarts = [0]
  for (let i = 0; i < file.text.length; i++)
    if (file.text[i] === "\n") lineStarts.push(i + 1)
  const offsetOf = (point: { line: number; column: number; offset?: number }) =>
    point.offset ??
    (lineStarts[point.line - 1] ?? file.text.length) + point.column - 1
  /**
   * Where `written` stands inside `position` as the address itself: the
   * whole range, or the one destination of a link, image or definition, or
   * the one quoted attribute value, that spells it exactly. Text that only
   * looks the same, an image's alternative text for one, is never it.
   */
  const writtenRange = (
    position: Position | undefined,
    written: string,
  ): Position | undefined => {
    if (!position || !written) return undefined
    const from = offsetOf(position.start)
    const text = file.text.slice(from, offsetOf(position.end))
    const at =
      text === written
        ? 0
        : /^!?\[/.test(text)
          ? markdownDestination(text, written)
          : attributeValue(text, written)
    if (at === undefined) return undefined
    return {
      start: pointAt(file.text, from + at),
      end: pointAt(file.text, from + at + written.length),
    }
  }

  const urlFindings = (
    url: string,
    position: Position | undefined,
    kind: "link" | "image",
    reference = url,
  ) => {
    const domain = hostOf(url)
    if (domain && checks.hosts.length) {
      const hit = checks.hosts.find(
        (entry) =>
          domain.endsWith(`.${entry.name}`) ||
          (!entry.subdomainsOnly && domain === entry.name),
      )
      if (hit)
        found.push({
          code: "forbidden-host",
          severity: "error",
          message: `${shownHost(domain)} is on the forbiddenHosts list${domain === hit.name ? "" : `, through ${hit.subdomainsOnly ? "*." : ""}${shownHost(hit.name)}`}; point at an allowed address`,
          reference,
          position,
        })
    }
    if (!isLocal(url)) return
    const site = sitePath(url, file.sourcePath)
    const refused = checks.prefixes.find((prefix) => hasPrefix(site, prefix))
    if (refused)
      found.push({
        code: "forbidden-asset-prefix",
        severity: "error",
        message: `${url} is ${site}, under ${refused}, which forbiddenAssetPrefixes does not allow`,
        reference,
        position,
      })
    // Only an image written as an absolute site path is held to the
    // required prefix; a relative path or a URL names its own place.
    if (
      kind === "image" &&
      checks.required.length &&
      url.startsWith("/") &&
      !checks.required.some((prefix) => hasPrefix(site, prefix))
    ) {
      // With one prefix the fix is known: the same path under it, when
      // that path, read as the site reads it, then is under the prefix.
      const fixed = `${checks.required[0]?.replace(/\/$/, "")}${reference}`
      const range =
        checks.required.length === 1 &&
        reference.startsWith("/") &&
        hasPrefix(sitePath(fixed, file.sourcePath), checks.required[0]!)
          ? writtenRange(position, reference)
          : undefined
      found.push({
        code: "missing-asset-prefix",
        severity: "error",
        message: `the image ${url} is an absolute path outside ${checks.required.join(" and ")}, which requiredAssetPrefix asks every absolute image path to start with`,
        reference,
        position,
        ...(range
          ? {
              fix: { text: fixed, range },
            }
          : {}),
      })
    }
  }

  // The types collection registers: the five every host knows and the
  // site's own, which a host's directive may name besides its own words.
  const registered = [
    "note",
    "tip",
    "important",
    "warning",
    "caution",
    ...(settings.calloutTypes ?? []).map((type) => type.toLowerCase()),
  ]
  // The `:::type` names a host reads as a callout: remark-directive's
  // container directives on Docusaurus and Starlight, and markdown-it
  // containers on VitePress, which registers four, and on Eleventy, where
  // the site registers its own and any of the names cudoc maps is one.
  const directives = (() => {
    if (checks.callouts === undefined || !isHost(syntax.callout)) return []
    if (host === "docusaurus")
      return ["note", "tip", "info", "warning", "danger", ...registered]
    if (host === "starlight")
      return ["note", "tip", "caution", "danger", ...registered]
    if (host === "vitepress")
      return ["tip", "info", "warning", "danger", ...registered]
    if (host === "eleventy") return [...CONTAINER_CALLOUTS, ...registered]
    return []
  })()
  // Markdown treats the body of an MDX comment as prose when MDX fails.
  const fallback = mdxFailed
    ? rawExpressions(blankedSource(file.text, tree), file.text)
    : undefined
  const inComment = (at: number | undefined) =>
    at !== undefined &&
    fallback?.comments.some(([from, to]) => at >= from && at < to)

  // Image reference definitions: a definition an image uses is held to the
  // image rules, one only links use is not.
  const imageLabels = new Set<string>()
  visit(tree, "imageReference", (node) => {
    if (node.identifier && !inComment(node.position?.start.offset))
      imageLabels.add(node.identifier)
  })
  const calloutComponents = Object.entries({
    ...(host === "docs" ? { Infobox: { kind: "callout" } } : {}),
    ...(host === "nextra" ? { Callout: { kind: "callout" } } : {}),
    ...(host === "docusaurus" ? { Admonition: { kind: "callout" } } : {}),
    ...settings.components,
  } as NonNullable<DocumentOptions["components"]>).filter(
    ([, map]) => map.kind === "callout",
  )

  /** A range of `length` from `offset` in the file, or nothing without an offset. */
  const span = (
    offset: number | undefined,
    length: number,
  ): Position | undefined =>
    offset === undefined
      ? undefined
      : {
          start: { ...pointAt(file.text, offset), offset },
          end: {
            ...pointAt(file.text, offset + length),
            offset: offset + length,
          },
        }
  /** Where a JSX attribute's quoted value `value` stands, written as it is. */
  const quotedValue = (
    attribute: Attribute,
    value: string,
  ): Position | undefined => {
    const from = attribute.position?.start.offset
    const to = attribute.position?.end.offset
    if (from === undefined || to === undefined) return undefined
    const quoted = /^([^=]*=\s*(["']))([\s\S]*)\2$/.exec(
      file.text.slice(from, to),
    )
    return quoted && quoted[3] === value
      ? span(from + quoted[1]!.length, value.length)
      : undefined
  }

  const calloutFinding = (
    written: string,
    position: Position,
    how: { fix?: boolean; implicit?: boolean; respell?: boolean } = {},
  ) => {
    if (checks.callouts === undefined) return
    const { types, exact } = checks.callouts
    if (types.has(exact ? written : canonicalCalloutType(written))) return
    const allowed = [...types]
    const near = closestNames(written.toLowerCase(), allowed).map((name) =>
      exact || written !== written.toUpperCase() ? name : name.toUpperCase(),
    )
    // Under { exact }, a type allowed in another letter case is the fix,
    // only in a `[!type]` marker, which reads any case: a host's own
    // directive, container or component knows its names in one case.
    const respelled =
      exact && how.respell
        ? allowed.filter((name) => name.toLowerCase() === written.toLowerCase())
        : []
    found.push({
      code: "disallowed-callout",
      severity: "error",
      message: `the ${written} callout${how.implicit ? " (the component's default type)" : ""} is not in allowedCallouts (${allowed.join(", ") || "none"}${exact ? ", spelled exactly" : ""})`,
      reference: written,
      position,
      // A fix replaces the written type; where none is written, or the
      // range is not the value alone, there is nothing safe to replace.
      ...(near.length && how.fix !== false ? { suggestions: near } : {}),
      ...(respelled.length === 1 && how.fix !== false
        ? { fix: { text: respelled[0]!, range: pointsOf(position) } }
        : {}),
    })
  }

  const htmlContext: HtmlContext = {}
  visit(tree, (raw) => {
    const node = raw as unknown as DocumentNode & { position?: Position }
    const position = node.position
    if (
      node.type !== "html" &&
      (htmlContext.textElement || inComment(position?.start.offset))
    )
      return
    switch (node.type) {
      case "link":
        urlFindings(String(node.url ?? ""), position, "link")
        return
      case "definition":
        urlFindings(
          String(node.url ?? ""),
          position,
          imageLabels.has(String((node as { identifier?: string }).identifier))
            ? "image"
            : "link",
        )
        return
      case "image":
        urlFindings(String(node.url ?? ""), position, "image")
        return
      case "html": {
        if (!position) return
        const value = String(node.value ?? "")
        // Where an offset of the node's value stands in the file: the
        // quote's or list item's own prefix, which the value lacks, is on
        // every line after the first.
        const raw =
          position.start.offset !== undefined &&
          position.end.offset !== undefined
            ? file.text.slice(position.start.offset, position.end.offset)
            : value
        const rawLines = raw.split("\n")
        const valueLines = value.split("\n")
        const where = (index: number, length: number): Position => {
          const point = (offset: number) => {
            const before = value.slice(0, offset).split("\n")
            const line = before.length - 1
            const column = before.at(-1)!.length
            if (line === 0)
              return {
                line: position.start.line,
                column: position.start.column + column,
              }
            const rawLine = rawLines[line] ?? ""
            const valueLine = valueLines[line] ?? ""
            const prefix = rawLine.endsWith(valueLine)
              ? rawLine.length - valueLine.length
              : 0
            return {
              line: position.start.line + line,
              column: prefix + column + 1,
            }
          }
          return { start: point(index), end: point(index + length) }
        }
        // HTML names its tags and attributes in any letter case.
        const forbidden = new Set(
          [...checks.components].map((name) => name.toLowerCase()),
        )
        const tagInComment = (index: number): boolean => {
          if (!fallback?.comments.length || position.start.offset === undefined)
            return false
          const start = where(index, 0).start
          const line = start.line - position.start.line
          const skipped = rawLines
            .slice(0, line)
            .reduce((length, text) => length + text.length + 1, 0)
          const column = line === 0 ? position.start.column : 1
          return !!inComment(
            position.start.offset + skipped + start.column - column,
          )
        }
        const tags = htmlTags(value, htmlContext, tagInComment)
        // An element whose text runs to its closing tag holds the nodes
        // after this one only when that tag comes; one never closed would
        // hide every later finding, so it ends with its own node.
        if (
          htmlContext.textElement &&
          position.end.offset !== undefined &&
          !new RegExp(`</${htmlContext.textElement}(?=[\\s/>])`, "i").test(
            file.text.slice(position.end.offset),
          )
        )
          htmlContext.textElement = undefined
        for (const tag of tags) {
          if (forbidden.has(tag.name.toLowerCase()))
            found.push({
              code: "forbidden-component",
              severity: "error",
              message: `<${tag.name}> is on the forbiddenComponents list`,
              reference: tag.name,
              position: where(tag.index, tag.name.length + 1),
            })
          for (const attribute of tag.attributes) {
            const lower = attribute.name.toLowerCase()
            if ((lower !== "href" && lower !== "src") || !attribute.value)
              continue
            urlFindings(
              htmlAddress(attribute.value),
              where(attribute.valueAt, attribute.value.length),
              tag.name.toLowerCase() === "img" ? "image" : "link",
              attribute.value,
            )
          }
        }
        return
      }
      case "blockquote": {
        // The forms collection reads: cudoc's own, and VitePress's native
        // alert under host syntax.
        if (
          checks.callouts === undefined ||
          !(
            isCudoc(syntax.callout) ||
            (isHost(syntax.callout) && host === "vitepress")
          )
        )
          return
        const first = (node.children?.[0] as DocumentNode | undefined)
          ?.children?.[0] as
          (DocumentNode & { position?: Position }) | undefined
        const match =
          first?.type === "text"
            ? String(first.value ?? "").match(
                /^\[!([\w-]+)\](?:[ \t]+|(?=\r?\n|$))/,
              )
            : undefined
        // `[!TAB]` is the tabs' marker, not a callout.
        if (!match || !first?.position || match[1]!.toUpperCase() === "TAB")
          return
        // The finding, and a fix, stand on the type word inside `[!…]`, so
        // the marker stays one; where the source spells it otherwise, an
        // escape for instance, the marker stands and has no fix.
        const type = match[1]!
        const at = first.position.start.offset
        const written =
          at !== undefined &&
          file.text.slice(at, at + type.length + 3) === `[!${type}]`
        if (written)
          calloutFinding(
            type,
            {
              start: {
                ...pointAt(file.text, at + 2),
                offset: at + 2,
              },
              end: {
                ...pointAt(file.text, at + 2 + type.length),
                offset: at + 2 + type.length,
              },
            },
            { respell: true },
          )
        else
          calloutFinding(
            type,
            {
              start: first.position.start,
              end: {
                line: first.position.start.line,
                column: first.position.start.column + type.length + 3,
              },
            },
            { fix: false },
          )
        return
      }
      case "mdxJsxFlowElement":
      case "mdxJsxTextElement": {
        if (!position) return
        const name = node.name ?? ""
        const attributes = (node.attributes ?? []) as Attribute[]
        if (name && checks.components.has(name))
          found.push({
            code: "forbidden-component",
            severity: "error",
            message: `<${name}> is on the forbiddenComponents list`,
            reference: name,
            // The tag's name, as for raw HTML, rather than the element and
            // everything it holds.
            position: span(position.start.offset, name.length + 1) ?? position,
          })
        for (const attribute of componentUrlAttributes(
          node,
          settings.componentUrlAttributes,
        ))
          urlFindings(
            attribute.value,
            // The value as written, else the attribute, else the element.
            quotedValue(attribute.attribute as Attribute, attribute.value) ??
              (attribute.attribute as Attribute).position ??
              position,
            // An `<img src>` is an image, as in Markdown and raw HTML.
            name === "img" && attribute.name === "src" ? "image" : "link",
          )
        if (checks.callouts !== undefined && isHost(syntax.callout)) {
          const map = calloutComponents.find(
            ([component]) => component === name,
          )?.[1]
          const typeName = map?.typeAttribute ?? "type"
          // Collection leaves a component with a dynamic attribute alone,
          // so there is no callout to hold to the list.
          if (map && !hasDynamicAttributes(node)) {
            const value = staticAttributes(node)[typeName]
            if (value === undefined || value === null)
              calloutFinding("note", position, { fix: false, implicit: true })
            else {
              // The finding stands on the value alone, so a fix cannot
              // reach the title or any other text that spells the same.
              const type = attributes
                .filter(
                  (entry) =>
                    entry.type === "mdxJsxAttribute" && entry.name === typeName,
                )
                .at(-1)
              const at = type && quotedValue(type, String(value))
              if (at) calloutFinding(String(value), at)
              else calloutFinding(String(value), position, { fix: false })
            }
          }
        }
        return
      }
      case "containerDirective": {
        // Docusaurus's and Starlight's `:::type`, wherever remark-directive
        // reads one. The name follows the colons the node starts with.
        const name = String(node.name ?? "")
        const at = position?.start.offset
        if (
          !directives.includes(name) ||
          (host !== "docusaurus" && host !== "starlight") ||
          at === undefined
        )
          return
        const from = at + /^:*/.exec(file.text.slice(at))![0].length
        if (file.text.slice(from, from + name.length) !== name) return
        calloutFinding(name, {
          start: { ...pointAt(file.text, from), offset: from },
          end: {
            ...pointAt(file.text, from + name.length),
            offset: from + name.length,
          },
        })
        return
      }
      case "mdxFlowExpression":
      case "mdxTextExpression": {
        if (!checks.expressions || !position) return
        const value = String(node.value ?? "")
        if (COMMENT_ONLY.test(value)) return
        found.push({
          code: "mdx-expression",
          severity: "warning",
          message:
            "an MDX expression, which only a site that runs MDX evaluates; a host that reads Markdown shows it as written",
          reference: `{${value.trim().slice(0, 40)}}`,
          position,
        })
      }
    }
  })

  if (fallback) {
    // The tree is Markdown's because MDX refused the file, so what MDX
    // would have read is plain text there: expressions, and links indented
    // inside a JSX element, which Markdown takes for indented code.
    if (checks.expressions)
      for (const group of fallback.expressions) {
        const start = pointAt(file.text, group.index)
        found.push({
          code: "mdx-expression",
          severity: "warning",
          message: `an MDX expression${group.closed ? "" : " that is never closed"}, in a document MDX cannot parse`,
          reference: group.text.slice(0, 40),
          position: {
            start,
            end: pointAt(file.text, group.index + group.text.length),
          },
        })
      }
    // Markdown reads the lines of a JSX block such as `<Card href="…">`
    // up to a blank line as raw HTML, whose links MDX would read too.
    visit(tree, (raw) => {
      const node = raw as Code | Html
      if (node.type !== "code" && node.type !== "html") return
      const start = node.position?.start.offset
      const end = node.position?.end.offset
      if (start === undefined || end === undefined) return
      // A Markdown indented code node may contain a whole MDX fence
      // between two real links. Blank only the fence, preserving offsets.
      let fence = ""
      const span = file.text.slice(start, end).replace(/[^\r\n]+/g, (line) => {
        const marker = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line)
        if (!fence && !marker) return line
        if (!fence) fence = marker![1]!
        else if (marker && marker[1]!.startsWith(fence) && !marker[2]!.trim())
          fence = ""
        return " ".repeat(line.length)
      })
      // Recover inline code as well, without pairing backticks across blank lines.
      const visible = blankTags(
        span
          .split(/(\r?\n(?:[ \t]*\r?\n)+)/)
          .map((paragraph) => {
            for (const { open, close } of codeSpans(paragraph)) {
              if (close < 0) continue
              const end = close + /^`+/.exec(paragraph.slice(close))![0].length
              paragraph =
                paragraph.slice(0, open) +
                paragraph.slice(open, end).replace(/[^\r\n]/g, " ") +
                paragraph.slice(end)
            }
            return paragraph
          })
          .join("")
          // An HTML comment in a JSX block is no MDX, but its text is no link.
          .replace(/<!--[\s\S]*?(?:-->|$)/g, (comment) =>
            comment.replace(/[^\r\n]/g, " "),
          ),
      )

      const { comments } = rawExpressions(visible, span)
      for (const match of visible.matchAll(
        /(!?)\[[^\]\n]*\]\(\s*<?([^)\s>]+)/g,
      )) {
        if (
          inComment(start + match.index) ||
          comments.some(([from, to]) => match.index >= from && match.index < to)
        )
          continue
        const url = match[2]!
        const at = start + match.index! + match[0].lastIndexOf(url)
        urlFindings(
          url,
          {
            start: pointAt(file.text, at),
            end: pointAt(file.text, at + url.length),
          },
          match[1] ? "image" : "link",
        )
      }
    })
  }

  // VitePress and Eleventy read `::: type` with markdown-it, loaded from the
  // site, so a container in a quote, a list item or another container is
  // found where collection finds it. Without a markdown-it to load, the
  // lines of the text outside code that open one stand in for it.
  if (directives.length && (host === "vitepress" || host === "eleventy")) {
    const containers =
      readContainers(file.text, {
        host,
        from: settings.from ?? [process.cwd()],
        registered,
      }) ??
      file.visibleText.split("\n").flatMap((line, index) => {
        const match = /^([ \t]{0,3}:{3,}[ \t]*)([A-Za-z][\w-]*)/.exec(line)
        return match
          ? [{ name: match[2]!, line: index + 1, column: match[1]!.length + 1 }]
          : []
      })
    for (const container of containers)
      if (directives.includes(container.name.toLowerCase()))
        calloutFinding(container.name, {
          start: { line: container.line, column: container.column },
          end: {
            line: container.line,
            column: container.column + container.name.length,
          },
        })
    found.sort(
      (a, b) =>
        (a.position?.start.line ?? 0) - (b.position?.start.line ?? 0) ||
        (a.position?.start.column ?? 0) - (b.position?.start.column ?? 0),
    )
  }
  return found
}

const syncResult = <T>(name: string, result: T[] | void): T[] => {
  if (result && typeof (result as { then?: unknown }).then === "function")
    throw new TypeError(
      `cudoc: check rule "${name}" returned a promise; rules run synchronously`,
    )
  if (result === undefined || result === null) return []
  if (!Array.isArray(result))
    throw new TypeError(
      `cudoc: check rule "${name}" must return a list of findings`,
    )
  return result
}

/**
 * Throws unless every point of `position` stands in `text`: on one of its
 * lines, at most one column past the line's end.
 */
const assertInside = (
  text: string,
  position: Position,
  rule: string,
  what: string,
) => {
  const lines = text.split("\n")
  for (const point of [position.start, position.end]) {
    const line = lines[point.line - 1]
    if (line === undefined || point.column > line.length + 1)
      throw new TypeError(
        `cudoc: check rule "${rule}" returned a finding with ${what} outside the file, line ${point.line} column ${point.column} of ${lines.length} lines`,
      )
  }
}

const customIssue = (
  rule: RuleBase,
  finding: CheckRuleFinding,
  documentId: string,
  sourcePath: string,
  /** The document's text, which the finding's places must stand in. */
  text?: string,
): ReferenceIssue => {
  validateFinding(finding, rule.name)
  const position = finding.position ?? {
    start: { line: 1, column: 1 },
    end: { line: 1, column: 1 },
  }
  const fixRange = finding.fix && (finding.fix.range ?? position)
  if (text !== undefined) {
    if (finding.position)
      assertInside(text, finding.position, rule.name, "a position")
    if (fixRange) assertInside(text, fixRange, rule.name, "a fix")
  }
  return {
    code: "custom-rule",
    rule: rule.name,
    severity: finding.severity ?? rule.severity ?? "error",
    documentId,
    sourcePath,
    message: finding.message,
    reference: finding.reference ?? "",
    position,
    ...(finding.suggestions?.length
      ? { suggestions: finding.suggestions }
      : {}),
    ...(finding.fix && fixRange
      ? { fix: { text: finding.fix.text, range: pointsOf(fixRange) } }
      : {}),
  }
}

/** A position's lines and columns alone, which is what a fix is applied by. */
const pointsOf = (position: Position): Position => ({
  start: { line: position.start.line, column: position.start.column },
  end: { line: position.end.line, column: position.end.column },
})

/**
 * The source with what is not prose blanked as well, offsets kept: raw
 * HTML, inline or in a block, a JSX element's opening and closing tags with
 * their attributes, ESM and expressions, as the tree places them.
 */
const withoutMarkup = (text: string, visible: string, tree: Root): string => {
  const ranges: [number, number][] = []
  visit(tree, (raw) => {
    const node = raw as unknown as DocumentNode & { position?: Position }
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (start === undefined || end === undefined) return
    if (
      ["html", "mdxjsEsm", "mdxFlowExpression", "mdxTextExpression"].includes(
        node.type,
      )
    )
      ranges.push([start, end])
    else if (
      node.type === "mdxJsxFlowElement" ||
      node.type === "mdxJsxTextElement"
    ) {
      const open = tagEnd(text, start)
      if (open < 0) return
      ranges.push([start, open + 1])
      // A closing tag, `</Name>` or `</>`, ends an element that holds any.
      // From the last character, since `end` is where an enclosing
      // element's own closing tag may start.
      const close = text.lastIndexOf("</", end - 1)
      if (close > open && /^<\/[^<>]*>\s*$/.test(text.slice(close, end)))
        ranges.push([close, end])
    }
  })
  // One pass over the ranges in order, so a page with many inline tags
  // does not copy the whole text once for each.
  ranges.sort((a, b) => a[0] - b[0])
  const parts: string[] = []
  let at = 0
  for (const [start, end] of ranges) {
    if (end <= at) continue
    const from = Math.max(start, at)
    parts.push(
      visible.slice(at, from),
      visible.slice(from, end).replace(/[^\r\n]/g, " "),
    )
    at = end
  }
  parts.push(visible.slice(at))
  return parts.join("")
}

/** This package's version, which a cached finding was found by. */
const VERSION = (() => {
  try {
    return String(
      JSON.parse(
        fs.readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
      ).version,
    )
  } catch {
    return "0.0.0"
  }
})()

const sha = (text: string) =>
  crypto.createHash("sha256").update(text).digest("hex")

/**
 * The findings of the source stage, kept in a file by each document's text
 * and everything else that decides them, so a document that did not change
 * is not read again. One set of settings is kept beside the one in use, so
 * a check of the files and a check of the library do not undo each other.
 */
export type SourceCache = {
  get(
    file: Omit<CheckRuleSource, "visibleText" | "tree">,
  ): ReferenceIssue[] | undefined
  set(
    file: Omit<CheckRuleSource, "visibleText" | "tree">,
    issues: ReferenceIssue[],
  ): void
  /** Writes the file when anything changed; the documents not asked about are dropped. */
  save(): void
}

/** What a cache file names itself, so no other file is taken for one. */
const CACHE_FORMAT = "cudoc-check-cache"

type CacheFile = {
  format: typeof CACHE_FORMAT
  version: string
  sets: { settings: string; documents: Record<string, ReferenceIssue[]> }[]
}

/** Whether a parsed file is a cache, of any version, with its sets. */
const isCacheFile = (value: unknown): value is CacheFile =>
  !!value &&
  typeof value === "object" &&
  (value as CacheFile).format === CACHE_FORMAT &&
  typeof (value as CacheFile).version === "string" &&
  Array.isArray((value as CacheFile).sets) &&
  (value as CacheFile).sets.every(
    (set) =>
      !!set &&
      typeof set === "object" &&
      typeof set.settings === "string" &&
      !!set.documents &&
      typeof set.documents === "object",
  )

/** Whether the cache may put its file at `file`: nothing there, or a cache file. */
const replaceable = (file: string): boolean => {
  let stat: fs.Stats
  try {
    stat = fs.lstatSync(file)
  } catch {
    return true
  }
  if (!stat.isFile()) return false
  try {
    return isCacheFile(JSON.parse(fs.readFileSync(file, "utf8")))
  } catch {
    return false
  }
}

const isPoint = (value: unknown): boolean =>
  !!value &&
  typeof value === "object" &&
  Number.isInteger((value as { line?: unknown }).line) &&
  Number.isInteger((value as { column?: unknown }).column)

const isPosition = (value: unknown): boolean =>
  !!value &&
  typeof value === "object" &&
  isPoint((value as Position).start) &&
  isPoint((value as Position).end)

/**
 * Whether a cached issue has the shape the source stage gives and names
 * the document it is kept under, so an entry written by hand cannot send a
 * finding, or its fix, to another file.
 */
const cachedIssueOf =
  (source: Omit<CheckRuleSource, "visibleText" | "tree">) =>
  (value: unknown): boolean => {
    if (!value || typeof value !== "object") return false
    const issue = value as Partial<ReferenceIssue>
    return (
      issue.documentId === source.id &&
      issue.sourcePath === source.sourcePath &&
      typeof issue.code === "string" &&
      (issue.severity === "error" || issue.severity === "warning") &&
      typeof issue.message === "string" &&
      typeof issue.reference === "string" &&
      (issue.position === undefined || isPosition(issue.position)) &&
      // The cache keeps no fix, so an entry holding one was not written by it.
      issue.fix === undefined
    )
  }

/**
 * The cache in `file` for these checks and settings. A rule enters by its
 * name, severity and the text of its function, so a rule that reads
 * anything besides the document it is given, another file for instance,
 * should leave the cache off, and one that closes over values needs a
 * `key` that changes with them.
 */
export function openSourceCache(
  file: string,
  checks: ResolvedSourceChecks,
  settings: Settings,
  ignore: ReadonlySet<string>,
  key?: string,
): SourceCache {
  const fingerprint = sha(
    JSON.stringify({
      key: key ?? null,
      hosts: checks.hosts,
      prefixes: checks.prefixes,
      required: checks.required,
      callouts: checks.callouts && {
        exact: checks.callouts.exact,
        types: [...checks.callouts.types],
      },
      components: [...checks.components],
      expressions: checks.expressions,
      rules: checks.rules
        .filter((rule) => typeof rule.source === "function")
        .map((rule) => [rule.name, rule.severity, String(rule.source)]),
      settings: {
        host: settings.host,
        syntax: settings.syntax,
        calloutTypes: settings.calloutTypes,
        components: settings.components,
        componentUrlAttributes: settings.componentUrlAttributes,
        from: settings.from,
      },
      // VitePress and Eleventy read containers with the site's markdown-it,
      // or a line scan without one, which may find otherwise.
      parser:
        settings.host === "vitepress" || settings.host === "eleventy"
          ? markdownItIdentity(settings.from ?? [process.cwd()])
          : null,
      ignore: [...ignore].sort(),
    }),
  )
  let stored: CacheFile | undefined
  let existing: string | undefined
  try {
    existing = fs.readFileSync(file, "utf8")
  } catch (error) {
    // None yet: everything is read. Anything else, a directory for one,
    // is no file the cache may replace.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT")
      throw new Error(
        `cudoc: check cache ${file} cannot be read (${(error as Error).message}); name another file, or false`,
      )
  }
  if (existing !== undefined) {
    // Only a file the cache wrote is replaced: a document or any other
    // file named by mistake is left as it is.
    let parsed: unknown
    try {
      parsed = JSON.parse(existing)
    } catch {
      parsed = undefined
    }
    if (!isCacheFile(parsed))
      throw new Error(
        `cudoc: check cache ${file} is a file the cache did not write; name another file, or false`,
      )
    // One another version wrote is read afresh.
    if (parsed.version === VERSION) stored = parsed
  }
  const known = stored?.sets.find((set) => set.settings === fingerprint)
  const documents: Record<string, ReferenceIssue[]> = Object.create(null)
  let changed = !known
  const keyOf = (source: Omit<CheckRuleSource, "visibleText" | "tree">) =>
    sha(
      JSON.stringify([
        source.id,
        source.sourcePath,
        source.format,
        source.private,
        sha(source.text),
      ]),
    )
  return {
    get(source) {
      const key = keyOf(source)
      const issues = known?.documents[key]
      // An entry is taken only when every issue in it is one this document
      // could have produced; anything else is read again.
      if (!Array.isArray(issues) || !issues.every(cachedIssueOf(source)))
        return undefined
      documents[key] = issues
      return issues
    },
    set(source, issues) {
      // A finding with a fix is an edit of the file, which nothing read
      // back from a file is trusted to make: such a document is not kept
      // and is read again each time.
      changed = true
      if (issues.some((issue) => issue.fix)) return
      documents[keyOf(source)] = issues
    },
    save() {
      // Unchanged, and already the set used last: nothing to write.
      if (
        !changed &&
        stored?.sets[0] === known &&
        Object.keys(documents).length === Object.keys(known!.documents).length
      )
        return
      const sets = [
        { settings: fingerprint, documents },
        ...(stored?.sets.filter((set) => set.settings !== fingerprint) ?? []),
      ].slice(0, 2)
      // A new file of its own, which no link standing at a name known
      // beforehand can send elsewhere.
      const temporary = `${file}.${crypto.randomBytes(8).toString("hex")}.tmp`
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(
          temporary,
          JSON.stringify({
            format: CACHE_FORMAT,
            version: VERSION,
            sets,
          } satisfies CacheFile),
          { flag: "wx" },
        )
        // Whatever came to stand at the name while the check ran, other
        // than a cache, stays.
        if (!replaceable(file)) throw new Error("not a cache")
        fs.renameSync(temporary, file)
      } catch {
        // A cache that cannot be written leaves the next check to read
        // every document again, which is all it costs.
        fs.rmSync(temporary, { force: true })
      }
    },
  }
}

/**
 * The options with the cache the commands keep, `<outDir>.check-cache.json`,
 * unless they name their own or turn it off. It stands beside the library
 * rather than in it, since every collection replaces that directory.
 */
export const withCommandCache = (
  options: CheckOptions,
  outDir: string,
): CheckOptions =>
  options.cache === undefined
    ? { ...options, cache: `${path.resolve(outDir)}.check-cache.json` }
    : options

/**
 * The `check` options of a configuration with the hash of its file's text
 * before any `cacheKey` it gives, so a rule that closes over a constant of
 * the file, which the rule's own text does not show, is read again when
 * the file changes.
 */
export const withConfigKey = (
  options: CheckOptions | undefined,
  configText: string | Buffer,
): CheckOptions => {
  const key = crypto.createHash("sha256").update(configText).digest("hex")
  // A key that is no string is left for the check to refuse.
  return {
    ...options,
    cacheKey:
      options?.cacheKey === undefined
        ? key
        : typeof options.cacheKey === "string"
          ? `${key}:${options.cacheKey}`
          : options.cacheKey,
  }
}

/** The source-stage cache `options.cache` names, if it names one. */
export const sourceCacheFor = (
  options: CheckOptions,
  checks: ResolvedSourceChecks,
  settings: Settings,
  ignore: ReadonlySet<string>,
  /** The files of the documents checked, which the cache may never be. */
  sources: readonly string[] = [],
): SourceCache | undefined => {
  if (options.cache === undefined || options.cache === false) return undefined
  if (typeof options.cache !== "string" || !options.cache)
    throw new TypeError(
      "cudoc: check cache must be the path of a file, or false",
    )
  if (options.cacheKey !== undefined && typeof options.cacheKey !== "string")
    throw new TypeError("cudoc: check cacheKey must be a string")
  const file = path.resolve(options.cache)
  if (sources.some((source) => path.resolve(source) === file))
    throw new Error(
      `cudoc: check cache ${file} is a document's file; name another file, or false`,
    )
  return checks.sourceStage
    ? openSourceCache(file, checks, settings, ignore, options.cacheKey)
    : undefined
}

/** Everything the source stage finds in one document. */
export function sourceFindings(
  file: Omit<CheckRuleSource, "visibleText" | "tree">,
  checks: ResolvedSourceChecks,
  settings: Settings,
  ignore: ReadonlySet<string>,
  cache?: SourceCache,
): ReferenceIssue[] {
  if (!checks.sourceStage) return []
  const cached = cache?.get(file)
  if (cached) return cached
  const mdx = file.format === "mdx"
  const host = settings.host ?? "markdown"
  const { tree, mdxFailed } = parse(
    file.text,
    mdx,
    host === "docusaurus" || host === "starlight",
    // Docusaurus's mdx1Compat.admonitions, on by default.
    host === "docusaurus"
      ? [
          ...DOCUSAURUS_ADMONITIONS,
          ...(settings.calloutTypes ?? []).map((type) => type.toLowerCase()),
        ]
      : undefined,
  )
  // The blocks as the host's parser reads them, then what the tree says is
  // markup inside them.
  const markdownIt = host === "vitepress" || host === "eleventy"
  const visibleText = withoutCode(
    file.text,
    markdownIt ? "markdown-it" : "micromark",
    mdx,
    !mdx && host !== "eleventy",
  )
  const full: CheckRuleSource = {
    ...file,
    visibleText: tree
      ? withoutMarkup(file.text, visibleText, tree)
      : visibleText,
    ...(tree ? { tree } : {}),
  }
  const issues: ReferenceIssue[] = []
  for (const found of builtInFindings(full, checks, settings, mdxFailed))
    if (!ignore.has(found.code))
      issues.push({
        ...found,
        documentId: file.id,
        sourcePath: file.sourcePath,
      })
  if (!ignore.has("custom-rule"))
    for (const rule of checks.rules) {
      if (typeof rule.source !== "function") continue
      let result: CheckRuleFinding[] | void
      try {
        result = rule.source(full)
      } catch (error) {
        throw new Error(
          `cudoc: check rule "${rule.name}" failed on ${file.sourcePath}: ${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        )
      }
      for (const finding of syncResult(rule.name, result))
        issues.push(
          customIssue(rule, finding, file.id, file.sourcePath, file.text),
        )
    }
  cache?.set(file, issues)
  return issues
}

/** The findings of the `library` rules, which need a collected library. */
export function libraryRuleFindings(
  library: Library,
  checks: ResolvedSourceChecks,
  ignore: ReadonlySet<string>,
): ReferenceIssue[] {
  if (ignore.has("custom-rule")) return []
  const issues: ReferenceIssue[] = []
  for (const rule of checks.rules) {
    if (typeof rule.library !== "function") continue
    let result: CheckRuleLibraryFinding[] | void
    try {
      result = rule.library(library)
    } catch (error) {
      throw new Error(
        `cudoc: check rule "${rule.name}" failed: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      )
    }
    for (const finding of syncResult(rule.name, result)) {
      if (typeof finding?.documentId === "string" && finding.documentId) {
        const doc = library.documents.find((d) => d.id === finding.documentId)
        if (!doc)
          throw new TypeError(
            `cudoc: check rule "${rule.name}" named the document "${finding.documentId}", which the library does not have`,
          )
        issues.push(
          customIssue(rule, finding, doc.id, doc.sourcePath, doc.source?.text),
        )
        continue
      }
      if (typeof finding?.sourcePath !== "string" || !finding.sourcePath)
        throw new TypeError(
          `cudoc: check rule "${rule.name}" must name a documentId or a sourcePath`,
        )
      if (finding.fix !== undefined)
        throw new TypeError(
          `cudoc: check rule "${rule.name}" returned a fix for ${finding.sourcePath}, which no document stands for; a fix needs a documentId`,
        )
      // A file no document stands for: no document id, and no place in it.
      const { position: _place, ...unplaced } = finding
      const issue = customIssue(rule, unplaced, "", finding.sourcePath)
      delete issue.position
      issues.push(issue)
    }
  }
  return issues
}

/** `severity` overrides by code; `custom-rule` takes for every rule. */
export const applySeverities = (
  issues: ReferenceIssue[],
  options: CheckOptions,
): ReferenceIssue[] => {
  const map = options.severity as
    Record<string, "error" | "warning"> | undefined
  if (!map) return issues
  return issues.map((issue) =>
    map[issue.code] ? { ...issue, severity: map[issue.code]! } : issue,
  )
}

/**
 * The source stage over the files on disk, without collecting: what
 * `cudoc check --source` reports, and what a development session reports
 * while collection fails. The roots are `options.roots` or `sourceRoot`,
 * else the collection configuration's.
 */
export function checkSources(
  config: Settings & {
    sourceRoot?: string
    roots?: CheckOptions["roots"]
    exclude?: string[]
    private?: string[]
    markdownFormat?: "detect" | "mdx"
  },
  options: CheckOptions = {},
): CheckResult {
  return readSources(config, options).result
}

/**
 * `checkSources`, with the text it read of each document by id, which a
 * fix is an edit of. Internal: `cudoc check --source --fix` and the
 * language server bind the fixes to it.
 */
export function readSources(
  config: Parameters<typeof checkSources>[0],
  options: CheckOptions = {},
): {
  result: CheckResult
  texts: Map<string, { sourcePath: string; text: string }>
} {
  validateSourceOptions(options)
  const checks = resolveSourceChecks(options)
  const roots =
    options.roots !== undefined || options.sourceRoot !== undefined
      ? resolveRoots(options)
      : resolveRoots(config)
  const entries = listSources(roots, config)
  const texts = new Map<string, { sourcePath: string; text: string }>()
  const ignore = new Set<string>(options.ignore ?? [])
  const settings: Settings = {
    host: config.host,
    syntax: config.syntax,
    calloutTypes: config.calloutTypes,
    components: config.components,
    componentUrlAttributes: config.componentUrlAttributes,
    from: [...roots.map((root) => root.dir), process.cwd()],
  }
  const cache = sourceCacheFor(
    options,
    checks,
    settings,
    ignore,
    entries.map((entry) => entry.file),
  )
  const issues: ReferenceIssue[] = []
  for (const entry of entries) {
    const text = fs.readFileSync(entry.file, "utf8")
    texts.set(entry.id, { sourcePath: entry.sourcePath, text })
    issues.push(
      ...sourceFindings(
        {
          id: entry.id,
          sourcePath: entry.sourcePath,
          format: entry.format,
          private: entry.private,
          text,
        },
        checks,
        settings,
        ignore,
        cache,
      ),
    )
  }
  cache?.save()
  return {
    result: {
      issues: applySeverities(issues, options),
      documentCount: entries.length,
      checkedReferences: 0,
    },
    texts,
  }
}
