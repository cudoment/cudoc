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

import fs from "node:fs"
import type { Code, Root } from "mdast"
import type { Position } from "unist"
import { fromHtml } from "hast-util-from-html"
import { unified } from "unified"
import remarkParse from "remark-parse"
import remarkGfm from "remark-gfm"
import remarkFrontmatter from "remark-frontmatter"
import remarkMdx from "remark-mdx"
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
>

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
  const hosts = names(
    options.forbiddenHosts,
    "forbiddenHosts must list host names such as example.com or *.example.com",
    /^(\*\.)?[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i,
  ).map((entry) => ({
    name: entry.replace(/^\*\./, "").toLowerCase(),
    subdomainsOnly: entry.startsWith("*."),
  }))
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
  const calloutOption = options.allowedCallouts
  const exact =
    !!calloutOption &&
    !Array.isArray(calloutOption) &&
    typeof calloutOption === "object"
  const callouts =
    calloutOption === undefined
      ? undefined
      : {
          exact,
          types: new Set(
            names(
              exact
                ? (calloutOption as { exact: string[] }).exact
                : calloutOption,
              "allowedCallouts must list callout type names, or be { exact: [...] }",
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
 * The tree of a source. An `.mdx` file that does not parse as MDX, the very
 * failure collection reports, is read as Markdown so the checks that need
 * only links and raw tags still run.
 */
const parse = (
  text: string,
  mdx: boolean,
): { tree?: Root; mdxFailed: boolean } => {
  const build = (withMdx: boolean) => {
    const processor = unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use(remarkFrontmatter)
    if (withMdx) processor.use(remarkMdx)
    return processor.parse(text)
  }
  try {
    return { tree: build(mdx), mdxFailed: false }
  } catch {
    if (!mdx) return { mdxFailed: false }
    try {
      return { tree: build(false), mdxFailed: true }
    } catch {
      return { mdxFailed: true }
    }
  }
}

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

const hostOf = (url: string): string | undefined => {
  if (!/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(url)) return undefined
  try {
    // A trailing dot names the same host, `example.com.`.
    return new URL(url.startsWith("//") ? `https:${url}` : url).hostname
      .toLowerCase()
      .replace(/\.+$/, "")
  } catch {
    return undefined
  }
}

const isLocal = (url: string): boolean =>
  !!url &&
  !url.startsWith("//") &&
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
          message: `${domain} is on the forbiddenHosts list${domain === hit.name ? "" : `, through ${hit.subdomainsOnly ? "*." : ""}${hit.name}`}; point at an allowed address`,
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
    )
      found.push({
        code: "missing-asset-prefix",
        severity: "error",
        message: `the image ${url} is an absolute path outside ${checks.required.join(" and ")}, which requiredAssetPrefix asks every absolute image path to start with`,
        reference,
        position,
      })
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
  const directives = (() => {
    if (checks.callouts === undefined || !isHost(syntax.callout)) return []
    if (host === "docusaurus")
      return ["note", "tip", "info", "warning", "danger", ...registered]
    if (host === "starlight")
      return ["note", "tip", "caution", "danger", ...registered]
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

  const calloutFinding = (
    written: string,
    position: Position,
    how: { fix?: boolean; implicit?: boolean } = {},
  ) => {
    if (checks.callouts === undefined) return
    const { types, exact } = checks.callouts
    if (types.has(exact ? written : canonicalCalloutType(written))) return
    const allowed = [...types]
    const near = closestNames(written.toLowerCase(), allowed).map((name) =>
      exact || written !== written.toUpperCase() ? name : name.toUpperCase(),
    )
    found.push({
      code: "disallowed-callout",
      severity: "error",
      message: `the ${written} callout${how.implicit ? " (the component's default type)" : ""} is not in allowedCallouts (${allowed.join(", ") || "none"}${exact ? ", spelled exactly" : ""})`,
      reference: written,
      position,
      // A fix replaces the written type; where none is written, or the
      // range is not the value alone, there is nothing safe to replace.
      ...(near.length && how.fix !== false ? { suggestions: near } : {}),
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
        for (const tag of htmlTags(value, htmlContext, tagInComment)) {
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
        calloutFinding(match[1]!, {
          start: first.position.start,
          end: {
            line: first.position.start.line,
            column: first.position.start.column + match[1]!.length + 3,
          },
        })
        return
      }
      case "mdxJsxFlowElement":
      case "mdxJsxTextElement": {
        if (!position) return
        const name = node.name ?? ""
        if (name && checks.components.has(name))
          found.push({
            code: "forbidden-component",
            severity: "error",
            message: `<${name}> is on the forbiddenComponents list`,
            reference: name,
            position,
          })
        for (const attribute of componentUrlAttributes(
          node,
          settings.componentUrlAttributes,
        ))
          urlFindings(
            attribute.value,
            position,
            // An `<img src>` is an image, as in Markdown and raw HTML.
            name === "img" && attribute.name === "src" ? "image" : "link",
          )
        const attributes = (node.attributes ?? []) as Attribute[]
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
              const from = type?.position?.start.offset
              const to = type?.position?.end.offset
              const written =
                from !== undefined && to !== undefined
                  ? file.text.slice(from, to)
                  : ""
              const quoted = /^([^=]*=\s*(["']))([\s\S]*)\2$/.exec(written)
              if (from !== undefined && quoted && quoted[3] === value) {
                const at = from + quoted[1]!.length
                calloutFinding(value, {
                  start: { ...pointAt(file.text, at), offset: at },
                  end: {
                    ...pointAt(file.text, at + value.length),
                    offset: at + value.length,
                  },
                })
              } else calloutFinding(String(value), position, { fix: false })
            }
          }
        }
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
    visit(tree, "code", (node: Code) => {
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
      const visible = span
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

  // Host callout directives are lines of text; the masked text leaves out
  // code, raw HTML and expressions, which may show the same line.
  if (directives.length)
    file.visibleText.split("\n").forEach((line, index) => {
      const match = line.match(/^(\s{0,3}:{3,})([A-Za-z][\w-]*)/)
      if (!match || !directives.includes(match[2]!)) return
      calloutFinding(match[2]!, {
        start: { line: index + 1, column: match[1]!.length + 1 },
        end: {
          line: index + 1,
          column: match[1]!.length + 1 + match[2]!.length,
        },
      })
    })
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

const customIssue = (
  rule: RuleBase,
  finding: CheckRuleFinding,
  documentId: string,
  sourcePath: string,
): ReferenceIssue => {
  validateFinding(finding, rule.name)
  return {
    code: "custom-rule",
    rule: rule.name,
    severity: finding.severity ?? rule.severity ?? "error",
    documentId,
    sourcePath,
    message: finding.message,
    reference: finding.reference ?? "",
    position: finding.position ?? {
      start: { line: 1, column: 1 },
      end: { line: 1, column: 1 },
    },
    ...(finding.suggestions?.length
      ? { suggestions: finding.suggestions }
      : {}),
  }
}

/** Everything the source stage finds in one document. */
export function sourceFindings(
  file: Omit<CheckRuleSource, "visibleText" | "tree">,
  checks: ResolvedSourceChecks,
  settings: Settings,
  ignore: ReadonlySet<string>,
): ReferenceIssue[] {
  if (!checks.sourceStage) return []
  const mdx = file.format === "mdx"
  const { tree, mdxFailed } = parse(file.text, mdx)
  const full: CheckRuleSource = {
    ...file,
    visibleText: withoutCode(file.text, "micromark", mdx, !mdx),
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
        issues.push(customIssue(rule, finding, file.id, file.sourcePath))
    }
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
        issues.push(customIssue(rule, finding, doc.id, doc.sourcePath))
        continue
      }
      if (typeof finding?.sourcePath !== "string" || !finding.sourcePath)
        throw new TypeError(
          `cudoc: check rule "${rule.name}" must name a documentId or a sourcePath`,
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
  },
  options: CheckOptions = {},
): CheckResult {
  validateSourceOptions(options)
  const checks = resolveSourceChecks(options)
  const roots =
    options.roots !== undefined || options.sourceRoot !== undefined
      ? resolveRoots(options)
      : resolveRoots(config)
  const entries = listSources(roots, config)
  const ignore = new Set<string>(options.ignore ?? [])
  const issues: ReferenceIssue[] = []
  for (const entry of entries)
    issues.push(
      ...sourceFindings(
        {
          id: entry.id,
          sourcePath: entry.sourcePath,
          format: entry.format,
          private: entry.private,
          text: fs.readFileSync(entry.file, "utf8"),
        },
        checks,
        config,
        ignore,
      ),
    )
  return {
    issues: applySeverities(issues, options),
    documentCount: entries.length,
    checkedReferences: 0,
  }
}
