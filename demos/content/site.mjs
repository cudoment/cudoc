/**
 * What every host demo says about itself in its notice bar: the host release
 * that built it, the official starter it began from, and where its feature
 * tour, its setup guide, its source and the other demos are. The
 * documentation site publishes each demo under `demos/<name>/`
 * (`docs-site/demos.mjs`), and this is how a reader who lands on one finds
 * the rest.
 *
 * Plain values only, so a Next.js config can hand them to its pages through
 * `env`, which a bundler worker has to be able to serialize.
 */

import fs from "node:fs"
import path from "node:path"

export const SITE = "https://cudoment.github.io/cudoc/"
const REPOSITORY = "https://github.com/cudoment/cudoc/"

/**
 * The path a published demo is served under, such as
 * `/cudoc/demos/docusaurus/`, or `/` for a build of the demo on its own.
 */
export const demoBase = process.env.CUDOC_DEMO_BASE || "/"

/**
 * The commit the source link names: the one a published demo was built
 * from, or `main` for a build of the demo on its own.
 */
const commit = process.env.CUDOC_DEMO_COMMIT || "main"

/** The release of `name` installed in the demo at `dir`. */
export function installedVersion(dir, name) {
  return JSON.parse(
    fs.readFileSync(path.join(dir, "node_modules", name, "package.json"), {
      encoding: "utf8",
    }),
  ).version
}

/**
 * What a demo says about itself. `host` and `version` name the release,
 * `starter` the official starter it began from, `name` its directory under
 * `demos/`, `guide` its guide under `docs/` without the extension, and
 * `tour` the feature tour's address on the demo, from its base.
 */
export function about({ host, version, starter, name, guide, tour }) {
  const notice = `Built by ${host} ${version} from the ${starter}, with cudoc`
  const links = [
    { text: "Feature tour", url: `${demoBase}${tour}` },
    { text: "Setup guide", url: `${SITE}docs/${guide}.html` },
    { text: "Source", url: `${REPOSITORY}tree/${commit}/demos/${name}` },
    { text: "Other demos", url: `${SITE}docs/README.html#host-demos` },
  ]
  return {
    title: `cudoc on ${host} ${version}`,
    notice,
    links,
    html: `${notice}: ${links.map((link) => `<a href="${link.url}">${link.text}</a>`).join(", ")}`,
  }
}
