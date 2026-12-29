/**
 * Starlight adapter.
 *
 * Starlight renders through Astro's Markdown processor. Astro 7 compiles with
 * `satteri()` unless the site chooses `unified()` from
 * `@astrojs/markdown-remark`, and only `unified()` runs remark plugins, so the
 * integration requires it and says so otherwise.
 *
 * The integration puts cudoc at the front of that processor's remark plugins,
 * ahead of the asides Starlight adds, so a `:::note[Title]` the page writes
 * reaches cudoc first, and adds the embed step and one that points a link to
 * a collected Markdown file at its page, which Astro leaves as written. Astro keeps each rendered page
 * in its content store until the page's own file changes, which a recollection
 * does not do; the library's hash rides in the plugin options, which Astro
 * compares with the last build's, so a new library clears the store. On the
 * development server the library's files are watched, which restarts it.
 *
 * `createStarlightCompiler` is the collector's side: Astro's own renderers for
 * `.md` and `.mdx`, from the site's installed `@astrojs/markdown-remark`.
 */

import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { parseFrontmatter, unified } from "@astrojs/markdown-remark"
import type { Plugin, PluggableList } from "unified"
import remarkDirective from "remark-directive"
import {
  createCompilerCapture,
  createHostPlugins,
  type HostPluginOptions,
} from "cudoc-remark"
import embed from "cudoc-remark/embed"
import type { AsyncDocumentCompiler } from "@cudoment/cudoc/node/library"
import { documentIdOf, resolveRoots } from "@cudoment/cudoc/node/roots"

export type CudocStarlightOptions = HostPluginOptions

export type CudocStarlightIntegrationOptions = CudocStarlightOptions & {
  /** The collection root, as the collector was given it. Defaults to `src/content/docs`. */
  sourceRoot?: string
  /** The prepared library. Defaults to `.cudoc/documents`. */
  outDir?: string
}

/**
 * The collector's options: cudoc's, and the options of the site's `unified()`
 * that change the Markdown tree, which the site passes to both.
 */
export type CudocStarlightCompilerOptions = CudocStarlightOptions & {
  /** The remark plugins the site gives `unified()`. */
  remarkPlugins?: PluggableList
  /** As the site gives `unified()`: GitHub-Flavored Markdown, on by default. */
  gfm?: boolean
  /** As the site gives `unified()`: SmartyPants typography, on by default. */
  smartypants?: NonNullable<Parameters<typeof unified>[0]>["smartypants"]
}

/** The part of Astro's `unified()` processor the adapter reads and extends. */
type UnifiedProcessor = {
  name: string
  options: { remarkPlugins: PluggableList }
  createRenderer: (shared: Record<string, unknown>) => Promise<{
    render: (
      content: string,
      options: { fileURL?: URL; frontmatter?: Record<string, unknown> },
    ) => Promise<unknown>
  }>
  createMdxRenderer?: (
    shared: Record<string, unknown>,
    mdx: Record<string, unknown>,
  ) => Promise<{
    process: (
      content: string,
      filePath: string,
      frontmatter: Record<string, unknown>,
    ) => Promise<unknown>
  }>
}

type AstroConfigSetup = {
  config: { root: URL; markdown?: { processor?: { name?: string } } }
  addWatchFile: (path: string | URL) => void
}

/** A minimal Astro integration, typed here so `astro` stays a peer only. */
export type CudocStarlightIntegration = {
  name: string
  hooks: { "astro:config:setup": (setup: AstroConfigSetup) => void }
}

const ADAPTER = "cudoc-starlight"

/**
 * cudoc's remark plugins for Starlight, the ones the integration installs:
 * for a site that arranges its processor's plugins itself.
 */
export const cudocRemarkPlugins = (
  options: CudocStarlightOptions = {},
): PluggableList => createHostPlugins(options, ADAPTER, "starlight")

const requireUnified = (processor: unknown): UnifiedProcessor => {
  const named = processor as { name?: unknown; options?: unknown } | undefined
  if (named?.name !== "unified" || !named.options)
    throw new Error(
      `${ADAPTER}: set markdown.processor to unified() from @astrojs/markdown-remark; Astro's default satteri() processor runs no remark plugins${named?.name ? `, and this site uses ${String(named.name)}()` : ""}`,
    )
  return processor as UnifiedProcessor
}

/** The library's two files, hashed: a new collection is a new value. */
const libraryStamp = (files: string[]): string => {
  const hash = createHash("sha256")
  for (const file of files)
    hash.update(fs.existsSync(file) ? fs.readFileSync(file) : "missing")
  return hash.digest("hex")
}

/**
 * Does nothing to the page. Its options carry the library's hash, so Astro,
 * which compares its configuration with the last build's, re-renders every
 * page when a recollection changed what an embed splices in.
 */
const libraryVersion: Plugin<[{ library: string }?]> = () => () => {}

/** A URL with a scheme, `https:` or `mailto:` say, or one starting with `//`. */
const EXTERNAL = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i

const decode = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

type LinkNode = { type: string; url?: unknown; children?: LinkNode[] }

/**
 * Points a relative link to a collected `.md` or `.mdx` document at that
 * document's route, from the library's `pages.json`, keeping the query and
 * fragment. Astro leaves such a link as written, which names a file the site
 * does not serve. Links an embed spliced in already carry a route or a
 * fragment, and a site that has not collected keeps its links as written.
 */
const documentLinks: Plugin<[{ sourceRoot: string; outDir: string }]> = ({
  sourceRoot,
  outDir,
}) => {
  const pages = path.join(outDir, "pages.json")
  let cached: { key: string; routes: Map<string, string> } | undefined
  const routes = () => {
    if (!fs.existsSync(pages)) return undefined
    const stat = fs.statSync(pages)
    const key = `${stat.size}:${stat.mtimeMs}`
    if (cached?.key !== key) {
      const { pages: listed } = JSON.parse(fs.readFileSync(pages, "utf8")) as {
        pages: { id: string; route: string }[]
      }
      // By the composed name, as `cudoc check` finds a document: macOS may
      // keep a Korean or accented file name decomposed.
      cached = {
        key,
        routes: new Map(listed.map((p) => [p.id.normalize("NFC"), p.route])),
      }
    }
    return cached.routes
  }
  const roots = resolveRoots({ sourceRoot })
  return (tree, file) => {
    const known = routes()
    if (!known || !file.path) return
    const from = path.dirname(path.resolve(file.path))
    const visit = (node: LinkNode) => {
      if (
        (node.type === "link" || node.type === "definition") &&
        typeof node.url === "string" &&
        !EXTERNAL.test(node.url)
      ) {
        const [, written = "", suffix = ""] = node.url.match(/^([^?#]*)(.*)$/)!
        const target = path.resolve(from, decode(written))
        const id =
          written && !written.startsWith("/") && /\.mdx?$/i.test(written)
            ? documentIdOf(roots, target)
            : undefined
        const route =
          id === undefined ? undefined : known.get(id.normalize("NFC"))
        if (route !== undefined) node.url = `${route}${suffix}`
      }
      node.children?.forEach(visit)
    }
    visit(tree as LinkNode)
  }
}

/** The Astro integration: list it in `integrations`, beside `starlight()`. */
export default function cudocStarlight(
  options: CudocStarlightIntegrationOptions = {},
): CudocStarlightIntegration {
  const {
    sourceRoot = "src/content/docs",
    outDir = ".cudoc/documents",
    ...documentOptions
  } = options
  // Resolved now, so a rejected option fails as the config loads.
  const plugins = cudocRemarkPlugins(documentOptions)
  return {
    name: ADAPTER,
    hooks: {
      "astro:config:setup": ({ config, addWatchFile }) => {
        const processor = requireUnified(config.markdown?.processor)
        const library = path.resolve(fileURLToPath(config.root), outDir)
        const files = ["embeds.json", "manifest.json"].map((name) =>
          path.join(library, name),
        )
        for (const file of files) addWatchFile(file)
        // In front of Starlight's asides and of every later integration's
        // plugins, whichever order the integrations are listed in. Paths
        // are read from the site's root, which need not be the directory
        // Astro runs in.
        const root = fileURLToPath(config.root)
        const collected = path.resolve(root, sourceRoot)
        processor.options.remarkPlugins.unshift(
          ...plugins,
          [
            embed,
            { sourceRoot: collected, outDir: library, sourceFromFile: true },
          ],
          [documentLinks, { sourceRoot: collected, outDir: library }],
          [libraryVersion, { library: libraryStamp(files) }],
        )
      },
    },
  }
}

type DirectiveNode = {
  type: string
  data?: unknown
  position?: { start: { offset?: number }; end: { offset?: number } }
  children?: DirectiveNode[]
}

/**
 * Turns each text or leaf directive that no plugin handled back into the text
 * it was written as, as Starlight's own restoration does on the site after
 * every other plugin. The text is read from the page, whose offsets the
 * blanked front matter keeps.
 */
const restoreDirectives: Plugin<[{ source: string }]> =
  ({ source }) =>
  (tree) => {
    const visit = (node: DirectiveNode) => {
      const children = node.children
      if (!children) return
      for (const [index, child] of children.entries()) {
        const { start, end } = child.position ?? { start: {}, end: {} }
        if (
          (child.type === "textDirective" || child.type === "leafDirective") &&
          child.data === undefined &&
          start.offset !== undefined &&
          end.offset !== undefined
        ) {
          const text = {
            type: "text",
            value: source.slice(start.offset, end.offset),
            position: child.position,
          }
          children[index] =
            child.type === "textDirective"
              ? text
              : {
                  type: "paragraph",
                  children: [text],
                  position: child.position,
                }
        } else visit(child)
      }
    }
    visit(tree as DirectiveNode)
  }

/**
 * The collector's compiler: a `unified()` processor like the site's, rendering
 * each page as Astro does, with cudoc's plugins and the capture added.
 *
 * Astro hands its renderer the page with the front matter taken out, and the
 * collector blanks it to spaces instead, so every offset still counts from the
 * top of the file. `remarkPlugins`, `gfm` and `smartypants` are the site's
 * own, as it gives them to `unified()`, since each changes the Markdown tree
 * collection keeps; Starlight's asides need only the directive syntax here.
 * `rehypePlugins` and `remarkRehype` change only the HTML, which collection
 * does not keep. A text or leaf directive nothing handled goes back to its
 * text last, as Starlight restores it, so `12:00:30` is a time rather than a
 * `:30`.
 */
export function createStarlightCompiler(
  options: CudocStarlightCompilerOptions = {},
): AsyncDocumentCompiler {
  const {
    remarkPlugins: sitePlugins = [],
    gfm,
    smartypants,
    ...documentOptions
  } = options
  const plugins = cudocRemarkPlugins(documentOptions)
  return async (source, { filePath, options: config }) => {
    const capture = createCompilerCapture()
    const { frontmatter, content } = parseFrontmatter(source, {
      frontmatter: "empty-with-spaces",
    })
    // Astro types its plugin lists more narrowly than unified's PluggableList.
    type Options = NonNullable<Parameters<typeof unified>[0]>
    const processor = unified({
      remarkPlugins: [
        remarkDirective,
        ...plugins,
        ...sitePlugins,
        [restoreDirectives, { source: content }],
        capture.remark,
      ] as Options["remarkPlugins"],
      rehypePlugins: [capture.rehype] as Options["rehypePlugins"],
      ...(gfm === undefined ? {} : { gfm }),
      ...(smartypants === undefined ? {} : { smartypants }),
    }) as unknown as UnifiedProcessor
    const shared = { syntaxHighlight: false }
    if (config.format === "mdx") {
      const mdx = await processor.createMdxRenderer!(shared, {
        optimize: false,
        srcDir: pathToFileURL(`${path.resolve("src")}/`),
      })
      await mdx.process(content, path.resolve(filePath), frontmatter)
    } else {
      const renderer = await processor.createRenderer(shared)
      await renderer.render(content, {
        fileURL: pathToFileURL(path.resolve(filePath)),
        frontmatter,
      })
    }
    return capture.read()
  }
}

export { promoteAnchorIds } from "cudoc-remark"
export type { HostPluginOptions, PromoteAnchorIdsOptions } from "cudoc-remark"
