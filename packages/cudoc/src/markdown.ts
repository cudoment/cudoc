import type { Root } from "mdast"
import { unified } from "unified"
import remarkParse from "remark-parse"
import remarkGfm from "remark-gfm"
import remarkDirective from "remark-directive"
import remarkFrontmatter from "remark-frontmatter"
import { compileSync } from "@mdx-js/mdx"
import { normalizeDocument, type DocumentOptions } from "./document.js"
import { frontmatterOf } from "./metadata.js"

/** Hosts whose own pipeline reads `:::name` directives, which a page may use for its callouts. */
const directiveHost = (host: DocumentOptions["host"]) =>
  host === "docusaurus" || host === "starlight"

type DirectiveNode = {
  type: string
  data?: unknown
  position?: { start: { offset?: number }; end: { offset?: number } }
  children?: DirectiveNode[]
}

/**
 * Starlight and Docusaurus turn each text or leaf directive no plugin handled
 * back into the text it was written as, so `12:00:30` stays a time rather than
 * a `:30` directive. The standalone compiler does the same for those hosts,
 * from the source the directive's offsets point into.
 */
function restoreDirectives(tree: Root, source: string): void {
  const visit = (node: DirectiveNode) => {
    const children = node.children
    if (!children) return
    for (const [index, child] of children.entries()) {
      const start = child.position?.start.offset
      const end = child.position?.end.offset
      if (
        (child.type === "textDirective" || child.type === "leafDirective") &&
        child.data === undefined &&
        start !== undefined &&
        end !== undefined
      ) {
        const text = {
          type: "text",
          value: source.slice(start, end),
          position: child.position,
        }
        children[index] =
          child.type === "textDirective"
            ? text
            : { type: "paragraph", children: [text], position: child.position }
      } else visit(child)
    }
  }
  visit(tree as unknown as DirectiveNode)
}
import {
  importedNames,
  importedNamesFromSource,
} from "./internal/core/mdx/imports.js"

export { importedNames, importedNamesFromSource }

export type CompiledDocument = {
  tree: Root
  frontmatter: Record<string, unknown>
  diagnostics: ReturnType<typeof normalizeDocument>
  /**
   * Local names the document's own `import` statements bind. The export drops
   * the statements, and the checker needs to know which components an
   * embedded copy of a section would leave behind.
   */
  imports?: string[]
}

/** Standalone Markdown/MDX compiler. Host adapters supply their actual compiler instead. */
export function compileDocument(
  source: string,
  options: DocumentOptions = {},
): CompiledDocument {
  let tree: Root
  if (options.format === "mdx") {
    let captured: Root | undefined
    const capture = () => (value: Root) => {
      captured = structuredClone(value)
    }
    compileSync(source, {
      remarkPlugins: [
        remarkGfm,
        remarkFrontmatter,
        ...(directiveHost(options.host) ? [remarkDirective] : []),
        capture,
      ],
    })
    tree = captured!
  } else {
    const processor = unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use(remarkFrontmatter)
    if (directiveHost(options.host)) processor.use(remarkDirective)
    tree = processor.runSync(processor.parse(source)) as Root
  }
  if (directiveHost(options.host))
    restoreDirectives(tree, source.replace(/^\uFEFF/, ""))
  const frontmatter = frontmatterOf(tree)
  const imports = importedNames(tree)
  tree.children = tree.children.filter(
    (n) => !["yaml", "mdxjsEsm"].includes(n.type),
  )
  const diagnostics = normalizeDocument(tree, source, options)
  return {
    tree,
    frontmatter,
    diagnostics,
    ...(imports.length ? { imports } : {}),
  }
}
