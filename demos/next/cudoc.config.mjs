import path from "node:path"
import { demoOptions } from "../content/options.mjs"
import { installedVersion } from "../content/site.mjs"

/** The options next.config.ts passes to cudoc-remark. */
export const documentOptions = demoOptions({
  builder: `Next.js ${installedVersion(path.resolve(), "next")}`,
})

export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  // The App Router serves the documents under /docs
  // (`src/app/docs/[[...slug]]`); Next.js adds the site's `basePath` itself.
  routeBase: "/docs",
  host: "next",
  ...documentOptions,
  check: { assetDirs: ["public"] },
}
