import path from "node:path"
import cudoc from "cudoc-vitepress"
import { demoOptions } from "../content/options.mjs"
import { installedVersion } from "../content/site.mjs"

/** The document options every demo adds to its guide's. */
export const documentOptions = demoOptions({
  builder: `VitePress ${installedVersion(path.resolve(), "vitepress")}`,
})

export const syntax = {
  ...documentOptions.syntax,
  headingAnchor: "both",
  callout: "cudoc",
}

/** The `markdown` options of the site, and of the collector's renderer. */
export const markdown = (library) => ({
  config(md) {
    md.use(cudoc, { ...documentOptions, syntax, library })
  },
})
