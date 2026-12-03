import path from "node:path"
import { createRequire } from "node:module"
import { cudocRemarkPlugins } from "cudoc-docusaurus"
import { createCompilerCapture } from "cudoc-remark"
import { demoOptions } from "../content/options.mjs"
import { demoBase, installedVersion } from "../content/site.mjs"

/** The options docusaurus.config.js passes to cudocRemarkPlugins. */
export const documentOptions = demoOptions({
  builder: `Docusaurus ${installedVersion(path.resolve(), "@docusaurus/core")}`,
})

// Docusaurus's own MDX processor, the one @docusaurus/core depends on. It
// is not a public entry point, and is loaded only when collection runs.
const processor = () =>
  createRequire(
    createRequire(import.meta.url).resolve("@docusaurus/core/package.json"),
  )("@docusaurus/mdx-loader/lib/processor.js")

export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  // The site's `baseUrl` followed by the docs plugin's route.
  routeBase: `${demoBase}docs`,
  host: "docusaurus",
  // Change it whenever these settings or the Docusaurus version change.
  compilerId: "docusaurus-v1",
  ...documentOptions,
  async compiler(source, { filePath, options }) {
    // An image named through Docusaurus's `@site` alias is recorded at the
    // address the site serves it from, which the check and the export find.
    const capture = createCompilerCapture({ aliases: { "@site/static/": "/" } })
    const compile = await processor().createProcessorUncached({
      format: options.format,
      options: {
        siteDir: process.cwd(),
        // The site's `staticDirectories`, where `/img/…` images resolve.
        staticDirs: [path.resolve("static")],
        admonitions: true,
        removeContentTitle: false,
        // The `markdown` settings of docusaurus.config.js, with Docusaurus's
        // defaults for anything the site does not set. The starter's
        // `future: { v4: true }` turns every MDX 1 compatibility option off.
        markdownConfig: {
          anchors: { maintainCase: false },
          hooks: {
            onBrokenMarkdownLinks: "warn",
            onBrokenMarkdownImages: "throw",
          },
          mdx1Compat: {
            comments: false,
            admonitions: false,
            headingIds: false,
          },
          emoji: true,
          mermaid: false,
        },
        beforeDefaultRemarkPlugins: [
          ...cudocRemarkPlugins(documentOptions),
          capture.remark,
        ],
        rehypePlugins: [capture.rehype],
      },
    })
    await compile.process({
      content: source,
      filePath,
      frontMatter: {},
      compilerName: "server",
    })
    return capture.read()
  },
  check: { assetDirs: ["static"] },
}
