/**
 * Prepared embeds, spliced into the document as it compiles.
 *
 * `prepareEmbeds` has already resolved every fence into an mdast block: the
 * selected sections, replacements applied, ids and links rebased, nested
 * embeds expanded, all produced by the host's own compiler. This plugin puts
 * those nodes where the fence was, so the rest of the host's pipeline — its
 * remaining remark plugins, remark-rehype, the component mapping — treats
 * them exactly like the document's own content. A component in an embedded
 * section renders through the host's components; a code block reaches the
 * host's highlighter; nothing is turned into an HTML string first.
 *
 * The stored blocks carry no `estree`: the AST export strips it, because it
 * is compiler state rather than content. The expression text is kept, so the
 * estree is parsed again here for every expression node the block contains.
 */

import fs from "node:fs"
import path from "node:path"
import type { Root } from "mdast"
import type { Plugin } from "unified"
import { Parser } from "acorn"
import jsx from "acorn-jsx"
import styleToJs from "style-to-js"
import type { DocumentNode, Host } from "@cudoment/cudoc/document"
// The roots module alone: a host loads its configuration, and this plugin
// with it, in a runtime that cannot import the compiler stack behind
// `node/library`.
import {
  documentIdOf,
  resolveRoots,
  type SourceRoot,
} from "@cudoment/cudoc/node/roots"
import {
  planPreparedEmbeds,
  isPreparedEmbedsError,
} from "@cudoment/cudoc/node/prepare-embeds"
import {
  presentDocument,
  type PresentationTarget,
} from "@cudoment/cudoc/present"
import { stripLibraryMarker } from "./loader.js"
import {
  addImageImports,
  libraryRoutes,
  declarePageNames,
  rewriteLocalLinks,
  type LocalLinkContext,
} from "./local-links.js"

export type EmbedPluginOptions = {
  /** The prepared library. Defaults to `.cudoc/documents`. */
  outDir?: string
  /** One root at the top of the library. Defaults to `docs` when `roots` is absent. */
  sourceRoot?: string
  /** The roots collection used, so a file maps to the same id here. */
  roots?: SourceRoot[]
  /**
   * Compare the page with its collected snapshot as the file on disk reads,
   * for a host that hands the compiler the page without its front matter.
   */
  sourceFromFile?: boolean
  /**
   * Point a relative link to a collected document at its route, and a
   * relative image at an import the bundler serves, for a host that leaves
   * both as written. Off by default.
   */
  localLinks?: boolean
  /**
   * Milliseconds to keep trying when the prepared embeds are missing or stale
   * (`CUDOC_EMBEDS_MISSING`, `CUDOC_EMBED_STALE`, `CUDOC_EMBED_BLOCK_MISSING`),
   * polling about every 250 ms, before the error is thrown. For a development
   * server that compiles a page before the collector has published. Defaults
   * to 0: a build fails at once.
   */
  waitForPrepared?: number
}

const POLL_MS = 250

/** The wait the options ask for, in milliseconds. */
const waitOf = (options: EmbedPluginOptions): number => {
  const wait = options.waitForPrepared ?? 0
  if (typeof wait !== "number" || !Number.isFinite(wait) || wait < 0)
    throw new TypeError(
      "cudoc: waitForPrepared must be a number of milliseconds, 0 or more",
    )
  return wait
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** What rewriting a page's local links needs, or nothing when it is off. */
const localLinkContext = (
  options: EmbedPluginOptions,
  filePath: string | undefined,
): LocalLinkContext | undefined => {
  if (options.localLinks === undefined || options.localLinks === false)
    return undefined
  if (options.localLinks !== true)
    throw new TypeError("cudoc: localLinks must be a boolean")
  if (!filePath)
    throw new Error("cudoc: localLinks needs the path of the page it compiles")
  return {
    file: path.resolve(filePath),
    roots: resolveRoots(
      options.roots === undefined && options.sourceRoot === undefined
        ? { sourceRoot: "docs" }
        : options,
    ),
    routes: libraryRoutes(options.outDir ?? ".cudoc/documents"),
    imports: new Map(),
  }
}

const parser = Parser.extend(jsx())
const parse = (source: string) =>
  parser.parse(source, {
    ecmaVersion: "latest",
    sourceType: "module",
    locations: false,
  })

/** A program holding only comments, which is what a commented-out expression compiles to. */
const commentOnly = (value: string) =>
  value.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "").trim() === ""

/**
 * Gives every expression node in a stored block the estree the MDX compiler
 * needs, from the expression text the export preserved.
 *
 * A JSX attribute value expression is parsed as an expression; a spread
 * attribute as the object `{...value}` the MDX parser itself builds; a flow or
 * text expression as an expression, or as an empty program when it holds only
 * a comment. Anything that does not parse names the document and the text, so
 * a block that compiled at collection but not here is not a silent failure.
 */
export function restoreExpressions(
  node: DocumentNode,
  documentId: string,
  mdx = true,
): void {
  const estreeFor = (value: string, wrap: (v: string) => string) => {
    try {
      return parse(wrap(value))
    } catch (cause) {
      if (commentOnly(value))
        return { type: "Program", body: [], sourceType: "module", comments: [] }
      throw new Error(
        `cudoc: embedded expression in ${documentId} does not parse: {${value}}`,
        { cause },
      )
    }
  }
  const visit = (current: DocumentNode) => {
    // Storage lowers a named anchor to a portable element. Put the JSX back
    // after id rewriting, before restoring its attribute expressions below.
    if (
      mdx &&
      current.data?._mdxExplicitJsx === true &&
      current.data.hName === "a" &&
      current.data.cudoc?.kind === "element" &&
      (current.type === "strong" || current.type === "blockquote")
    ) {
      const { hName, hProperties, ...data } = current.data
      current.type =
        current.type === "strong" ? "mdxJsxTextElement" : "mdxJsxFlowElement"
      current.name = hName
      current.data = data
      const properties = { ...hProperties }
      // Match the host's React style conversion when bypassing hast.
      if (typeof properties.style === "string")
        properties.style = styleToJs(properties.style, { reactCompat: true })
      current.attributes = Object.entries(properties).map(([name, value]) => ({
        type: "mdxJsxAttribute",
        name,
        value:
          typeof value === "string"
            ? value
            : {
                type: "mdxJsxAttributeValueExpression",
                value: JSON.stringify(value),
              },
      }))
    }
    if (
      (current.type === "mdxFlowExpression" ||
        current.type === "mdxTextExpression") &&
      typeof current.value === "string"
    )
      current.data = {
        ...current.data,
        estree: estreeFor(current.value, (v) => `(${v})`),
      } as DocumentNode["data"]
    if (Array.isArray(current.attributes))
      for (const attribute of current.attributes as Record<string, unknown>[]) {
        if (attribute.type === "mdxJsxExpressionAttribute") {
          attribute.data = {
            ...(attribute.data as object | undefined),
            estree: estreeFor(String(attribute.value), (v) => `({${v}})`),
          }
          continue
        }
        const value = attribute.value as Record<string, unknown> | undefined
        if (
          value &&
          typeof value === "object" &&
          value.type === "mdxJsxAttributeValueExpression"
        )
          value.data = {
            ...(value.data as object | undefined),
            estree: estreeFor(String(value.value), (v) => `(${v})`),
          }
      }
    current.children?.forEach(visit)
  }
  visit(node)
}

/**
 * The host the library was collected for, which is the host drawing the
 * page: spliced content is presented the way the page's own was.
 */
const collectedHost = (outDir: string): Host => {
  try {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(outDir, "manifest.json"), "utf8"),
    ) as { options?: { host?: Host } }
    return manifest.options?.host ?? "markdown"
  } catch {
    return "markdown"
  }
}

/** Splice prepared embeds into the current host compilation. */
const embed: Plugin<[EmbedPluginOptions?], Root> = function (options = {}) {
  const wait = waitOf(options)
  return (tree, file) => {
    // A .md route can use either compiler. Inspect the active parser instead
    // of guessing from the path or from the source document's syntax.
    type Extension = { enter?: { mdxJsxFlowTag?: unknown } }
    const { fromMarkdownExtensions: extensions = [] } = this.data() as {
      fromMarkdownExtensions?: Array<Extension | Extension[]>
    }
    const mdx = extensions
      .flat()
      .some((extension) => extension.enter?.mdxJsxFlowTag !== undefined)
    /** Where the embeds come from, resolved only when a fence is met. */
    const context = (onDisk = options.sourceFromFile) => {
      // A file outside every root is fine as long as it embeds nothing.
      const roots = resolveRoots(
        options.roots === undefined && options.sourceRoot === undefined
          ? { sourceRoot: "docs" }
          : options,
      )
      const documentId = documentIdOf(roots, file.path)
      if (documentId === undefined)
        throw new Error(
          `cudoc: ${file.path} is outside every collection root, so its embeds have no prepared data`,
        )
      return {
        outDir: options.outDir ?? ".cudoc/documents",
        documentId,
        // The loader may have appended its marker line; the snapshot was
        // taken from the file itself.
        source:
          onDisk && file.path
            ? fs.readFileSync(file.path, "utf8")
            : stripLibraryMarker(String(file.value)),
      }
    }
    /**
     * Reads the routes and finds every prepared block, without changing
     * the tree, then rewrites the page's links with those routes, splices
     * the blocks and presents the page. A missing or stale preparation
     * throws before anything changes.
     */
    const run = () => {
      let spliced = false
      const links = localLinkContext(options, file.path)
      // The page's own bindings first, which an embedded image's import
      // must not take.
      if (links) declarePageNames(tree as unknown as DocumentNode, links)
      const planFrom = (onDisk?: boolean) =>
        planPreparedEmbeds(
          tree,
          () => context(onDisk),
          (block, documentId) => {
            spliced = true
            restoreExpressions(
              block as unknown as DocumentNode,
              documentId,
              mdx,
            )
            if (links)
              rewriteLocalLinks(block as unknown as DocumentNode, links, true)
          },
        )
      let plan: ReturnType<typeof planFrom>
      try {
        plan = planFrom()
      } catch (error) {
        // A host may hand over the page changed: Docusaurus escapes `{#id}`
        // and rewrites `:::note Title`, and webpack drops a byte order mark.
        // The file is then what was collected, when that is what is missing.
        const written = file.path && fs.existsSync(file.path)
        if (!written || options.sourceFromFile) throw error
        try {
          plan = planFrom(true)
        } catch {
          throw error
        }
      }
      // The page's own links before any copy is in the tree: a copy's
      // links are written for this page already.
      if (
        links &&
        rewriteLocalLinks(tree as unknown as DocumentNode, links, false) &&
        !warnedUnmarked &&
        stripLibraryMarker(String(file.value)) === String(file.value)
      ) {
        // Without the loader's marker, a route change never recompiles the
        // page, and its links keep the routes read now.
        warnedUnmarked = true
        const page = file.path || file.history[0]
        console.warn(
          `cudoc: localLinks rewrote links on ${page ? path.relative(process.cwd(), page) || page : "a page"}, which the library loader did not mark; pass libraryLoader(outDir, { localLinks: true }) so route changes reach compiled pages`,
        )
      }
      plan.apply()
      if (links) addImageImports(tree, links)
      if (spliced)
        presentDocument(
          tree,
          (file.data.cudocPresentation as PresentationTarget | undefined) ?? {
            host: collectedHost(options.outDir ?? ".cudoc/documents"),
            format: file.extname === ".md" ? "md" : "mdx",
          },
        )
    }
    if (wait === 0) {
      run()
      return
    }
    // A try that finds a block missing or stale changes nothing, so it is
    // made again until one finds them all, with the routes read then.
    const deadline = Date.now() + wait
    const attempt = async (): Promise<void> => {
      for (;;) {
        try {
          run()
          return
        } catch (error) {
          const left = deadline - Date.now()
          const routesMissing =
            (error as { code?: unknown }).code === "CUDOC_ROUTES_MISSING"
          if ((!isPreparedEmbedsError(error) && !routesMissing) || left <= 0)
            throw error
          await sleep(Math.min(POLL_MS, left))
        }
      }
    }
    return attempt()
  }
}
export default embed

/** Whether the warning about a page without the loader's marker was given. */
let warnedUnmarked = false
