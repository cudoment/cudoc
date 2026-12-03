import path from "node:path"
import { createStarlightCompiler } from "cudoc-starlight"
import { demoOptions } from "../content/options.mjs"
import { demoBase, installedVersion } from "../content/site.mjs"

const demo = demoOptions({
  builder: `Starlight ${installedVersion(path.resolve(), "@astrojs/starlight")}`,
})

/** The options that change what a page says, given to the site and the collector alike. */
export const documentOptions = {
  ...demo,
  syntax: { headingAnchor: "both", callout: "cudoc", ...demo.syntax },
}

export default {
  sourceRoot: "src/content/docs",
  outDir: ".cudoc/documents",
  // The site's `base`, under which Starlight serves each page as a
  // directory, such as /handbook/getting-started/.
  routeBase: demoBase,
  routeSuffix: "/",
  host: "starlight",
  ...documentOptions,
  compiler: createStarlightCompiler(documentOptions),
  // Change it whenever these options or the Starlight version change.
  compilerId: "starlight-v1",
  check: { assetDirs: ["public"] },
}
