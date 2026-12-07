import path from "node:path"
import { createMarkdownRenderer } from "vitepress"
import { createDocumentCompiler } from "cudoc-vitepress"
import { documentOptions, markdown, syntax } from "./markdown.mjs"
import { demoBase } from "../content/site.mjs"

// The renderer the site builds with, made when collection first needs it. It
// needs no library: collection resolves embeds from the documents it collects.
let compile
export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  // The site's `base`, which the documentation site sets for the demo.
  routeBase: demoBase,
  host: "vitepress",
  routeSuffix: ".html",
  ...documentOptions,
  syntax,
  async compiler(source, context) {
    compile ??= createDocumentCompiler(
      await createMarkdownRenderer(path.resolve("docs"), markdown()),
    )
    return compile(source, context)
  },
  // Change it whenever markdown.mjs or the VitePress version changes.
  compilerId: "vitepress-v1",
  // VitePress serves root-relative images from `public`.
  check: { assetDirs: ["docs/public"] },
}
