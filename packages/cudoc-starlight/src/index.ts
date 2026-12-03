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
 * reaches cudoc first, and adds the embed step. Astro keeps each rendered page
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

export type CudocStarlightOptions = HostPluginOptions

export type CudocStarlightIntegrationOptions = CudocStarlightOptions & {
  /** The collection root, as the collector was given it. Defaults to `src/content/docs`. */
  sourceRoot?: string
  /** The prepared library. Defaults to `.cudoc/documents`. */
  outDir?: string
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
        // plugins, whichever order the integrations are listed in.
        processor.options.remarkPlugins.unshift(
          ...plugins,
          [embed, { sourceRoot, outDir, sourceFromFile: true }],
          [libraryVersion, { library: libraryStamp(files) }],
        )
      },
    },
  }
}

/**
 * The collector's compiler: a `unified()` processor like the site's, rendering
 * each page as Astro does, with cudoc's plugins and the capture added.
 *
 * Astro hands its renderer the page with the front matter taken out, and the
 * collector blanks it to spaces instead, so every offset still counts from the
 * top of the file. `remarkPlugins` are the site's own, if it gives
 * `unified()` any; Starlight's asides need only the directive syntax here.
 */
export function createStarlightCompiler(
  options: CudocStarlightOptions & { remarkPlugins?: PluggableList } = {},
): AsyncDocumentCompiler {
  const { remarkPlugins: sitePlugins = [], ...documentOptions } = options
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
        capture.remark,
      ] as Options["remarkPlugins"],
      rehypePlugins: [capture.rehype] as Options["rehypePlugins"],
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
