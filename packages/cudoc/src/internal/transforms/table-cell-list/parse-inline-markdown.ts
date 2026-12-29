import type { List, PhrasingContent, Root } from "mdast"
import { unified, type Processor } from "unified"
import remarkParse from "remark-parse"
import remarkGfm from "remark-gfm"
import remarkMdx from "remark-mdx"
import { isBreak, isJsxListElement } from "./elements.js"
import { createTextNode, isTextNode } from "./nodes.js"

const markdownProcessor = unified().use(remarkParse).use(remarkGfm)
const inlineProcessor = unified().use(remarkParse).use(remarkMdx).use(remarkGfm)
/**
 * What starts a block. A cell's text is a line inside one, so there `> 5`,
 * `# of users` and `2024. 1` are words, and dropping their first characters
 * would change what the cell says.
 */
const BLOCKS = [
  "blockQuote",
  "codeFenced",
  "codeIndented",
  "headingAtx",
  "htmlFlow",
  "list",
  "mdxFlowExpression",
  "mdxJsxFlowTag",
  "setextUnderline",
  "table",
  "thematicBreak",
]
const DEFINITIONS = ["definition", "gfmFootnoteDefinition"]
function withoutConstructs(this: Processor, names: string[]) {
  const data = this.data() as { micromarkExtensions?: unknown[] }
  ;(data.micromarkExtensions ??= []).push({ disable: { null: names } })
}
const lineProcessors = {
  md: {
    line: unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use(withoutConstructs, BLOCKS),
    label: unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use(withoutConstructs, [...BLOCKS, ...DEFINITIONS]),
  },
  mdx: {
    line: unified()
      .use(remarkParse)
      .use(remarkMdx)
      .use(remarkGfm)
      .use(withoutConstructs, BLOCKS),
    label: unified()
      .use(remarkParse)
      .use(remarkMdx)
      .use(remarkGfm)
      .use(withoutConstructs, [...BLOCKS, ...DEFINITIONS]),
  },
}
// GFM inline syntax and autolink triggers that require remark re-parsing.
const inlineMarkdownPattern =
  /[`*_~[\]<>{}\\&]|https?:\/\/|www\.|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i

export const toTextNodes = (value: string): PhrasingContent[] =>
  value ? [createTextNode(value)] : []

const createStrongNode = (children: PhrasingContent[]): PhrasingContent =>
  ({
    type: "strong",
    children,
  }) as PhrasingContent

const createEmphasisNode = (children: PhrasingContent[]): PhrasingContent =>
  ({
    type: "emphasis",
    children,
  }) as PhrasingContent

const extractExactMarker = (value: string): "*" | "**" | null => {
  const trimmed = value.trim()
  if (trimmed === "**") return "**"
  if (trimmed === "*") return "*"
  return null
}

const stripLeadingMarker = (
  value: string,
  marker: "*" | "**",
): string | null => {
  return value.startsWith(marker) ? value.slice(marker.length) : null
}

const isInlineBarrier = (node: PhrasingContent | List): boolean => {
  if (node.type === "list") return true
  if (isBreak(node)) return true
  return isJsxListElement(node)
}

export const normalizeInlineEmphasis = (
  nodes: PhrasingContent[],
): PhrasingContent[] => {
  const result: PhrasingContent[] = []
  let i = 0

  while (i < nodes.length) {
    const node = nodes[i]

    if (isTextNode(node)) {
      const openMarker = extractExactMarker(node.value)
      if (openMarker) {
        const inner: PhrasingContent[] = []
        let j = i + 1
        let closed = false
        let closingRemainder = ""

        while (j < nodes.length) {
          const candidate = nodes[j]
          if (isInlineBarrier(candidate)) break

          if (isTextNode(candidate)) {
            const remainder = stripLeadingMarker(candidate.value, openMarker)
            if (remainder !== null) {
              closed = true
              closingRemainder = remainder
              break
            }
          }

          inner.push(candidate)
          j++
        }

        if (closed && inner.length > 0) {
          const wrapped =
            openMarker === "**"
              ? createStrongNode(inner)
              : createEmphasisNode(inner)
          result.push(wrapped)
          if (closingRemainder) {
            result.push(createTextNode(closingRemainder))
          }
          i = j + 1
          continue
        }
      }
    }

    result.push(node)
    i++
  }

  return result
}

/**
 * The phrasing nodes of the paragraph `content` starts with, parsed as a
 * document is, or undefined when it starts with no paragraph.
 */
export const parseParagraph = (
  content: string,
  format: "md" | "mdx" = "mdx",
): PhrasingContent[] | undefined => {
  const processor = format === "md" ? markdownProcessor : inlineProcessor
  const first = (processor.runSync(processor.parse(content)) as Root)
    .children[0]
  return first?.type === "paragraph" ? first.children : undefined
}

/**
 * Re-parses inline markdown inside a cell back into phrasing nodes.
 * `definitions` are the lines that define the labels it names, which make
 * `[^1]` and `[text][label]` the references they are in the document.
 */
export const parseInlineContent = (
  content: string,
  format: "md" | "mdx" = "mdx",
  definitions = "",
): PhrasingContent[] => {
  if (!content) return []
  if (!inlineMarkdownPattern.test(content)) return toTextNodes(content)

  // Text that opens as a definition does is not one in a cell.
  const label = /^\s*\[[^\]]*\]:/.test(content)
  const processor = lineProcessors[format][label ? "label" : "line"]
  // An `import` or `export` that opens a line is read as code in MDX, by a
  // rule that cannot be turned off, so its first letter is put back after.
  const opening =
    format === "mdx"
      ? /^\s*(?=(?:im|ex)port\s)/.exec(content)?.[0].length
      : undefined
  const text =
    opening === undefined
      ? content
      : `${content.slice(0, opening)}x${content.slice(opening + 1)}`
  const tree = processor.parse(
    definitions && !label ? `${text}\n\n${definitions}\n` : text,
  )
  const first = (processor.runSync(tree) as Root).children[0]
  const children =
    first?.type === "paragraph" ? first.children : toTextNodes(content)
  const start = children[0]
  if (opening !== undefined && start?.type === "text")
    start.value = `${content[opening]}${start.value.slice(1)}`
  return normalizeInlineEmphasis(children)
}
