import path from "node:path"
import { cudocRemarkPlugins } from "cudoc-nextra"
import { createCompilerCapture } from "cudoc-remark"
import { demoOptions } from "../content/options.mjs"
import { installedVersion } from "../content/site.mjs"

/** The options next.config.mjs passes to cudocRemarkPlugins. */
export const documentOptions = demoOptions({
  builder: `Nextra ${installedVersion(path.resolve(), "nextra")}`,
})

export default {
  sourceRoot: "src/content",
  outDir: ".cudoc/documents",
  // The starter serves its content folder under /docs
  // (`contentDirBasePath`); Next.js adds the site's `basePath` itself.
  routeBase: "/docs",
  host: "nextra",
  // Change it whenever these settings or the Nextra version change.
  compilerId: "nextra-v1",
  ...documentOptions,
  async compiler(source, { filePath, options }) {
    // Loaded only when collection runs, not when next.config.mjs reads this.
    const { compileMdx } = await import("nextra/compile")
    const capture = createCompilerCapture()
    await compileMdx(source, {
      filePath,
      codeHighlight: false,
      mdxOptions: {
        format: options.format,
        remarkPlugins: [...cudocRemarkPlugins(documentOptions), capture.remark],
        rehypePlugins: [capture.rehype],
      },
    })
    return capture.read()
  },
  check: { assetDirs: ["public"] },
}
