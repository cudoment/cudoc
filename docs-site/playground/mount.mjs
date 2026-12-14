// Where the documentation site publishes the Playground: playground/, from
// the bundle `npm run docs:playground` builds into the directory
// CUDOC_SITE_PLAYGROUND names, which the deploy sets. Without it the site has
// no Playground.
import fs from "node:fs"
import path from "node:path"

/** The page the bundle has to hold, under the site's `playground/`. */
export const PLAYGROUND_PAGE = "index.html"

/**
 * The site's mount for the bundle built into `dir`, or none without one. A
 * directory without the page stops the site build rather than publishing a
 * Playground that does not open.
 */
export function playgroundMounts(dir) {
  if (!dir) return []
  const from = path.resolve(dir)
  if (!fs.existsSync(path.join(from, PLAYGROUND_PAGE)))
    throw new Error(
      `docs-site: ${from} holds no built Playground; run npm run docs:playground`,
    )
  return [{ from, to: "playground" }]
}
