/**
 * The cudoc options the site and the collector share: the Astro config hands
 * them to the integration, `collect.mjs` and `cudoc lsp` read this module.
 */
import { createStarlightCompiler } from "cudoc-starlight"
import { portableOptions } from "../fixtures/cudoc-options.mjs"
import { demoBase } from "../fixtures/demo.mjs"

export const documentOptions = portableOptions

export default {
  sourceRoot: "src/content/docs",
  outDir: ".cudoc/documents",
  routeBase: demoBase,
  // Starlight serves each page as a directory: /reference/.
  routeSuffix: "/",
  host: "starlight",
  compilerId: "starlight-0.43.2-portable-v1",
  ...documentOptions,
  compiler: createStarlightCompiler(documentOptions),
}
