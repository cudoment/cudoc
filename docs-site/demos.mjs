// Builds the host demos for the documentation site, which publishes each one
// under demos/<name>/. A demo under demos/ is the host's official starter
// with cudoc set up as its guide says, showing the Northlight handbook and
// the feature tour that `demos/content/sync.mjs` copies in; it installs from
// its own lockfile, so it shows the host release the support table says is
// tested. Each build is told the path it is served under through
// CUDOC_DEMO_BASE and leaves its static files in .cudoc/docs-demos/<name>/,
// which `npm run docs:site` publishes when CUDOC_SITE_DEMOS names that
// directory. Install each demo (`npm ci` inside it) and build the packages
// first; `node docs-site/demos.mjs --dirs` lists the directories to install.
//
// The site once published the test examples instead, and the addresses the
// guides and the submissions gave for them stay: each demo lists them in
// `moved`, and a page written there sends the reader to its feature tour.
//
// Until every host has its demo, the hosts without one still publish their
// example as it is. Docusaurus, VitePress and Eleventy write it to another
// directory, and the two Next.js examples, which build in .next whatever
// they export, have their .next moved aside meanwhile and put back
// afterwards, or on the next run if this one was stopped.
//
// Each demo links its source at the commit the site is built from, which
// CUDOC_DEMO_COMMIT carries to its navigation.
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"

export const ROOT = path.resolve(import.meta.dirname, "..")

/**
 * The demos: the folder each is published in, the directory it builds from,
 * the page a reader starts from, its feature tour, the build that writes it
 * into `out`, and the pages an earlier site published under its folder,
 * each of which now leads to the tour.
 */
export const DEMOS = [
  {
    name: "docusaurus",
    dir: "demos/docusaurus",
    page: "index.html",
    tour: "docs/tour/",
    build: (out) => ["run", "build", "--", "--out-dir", out],
    moved: ["docs/portable/index.html"],
  },
  {
    name: "vitepress",
    dir: "demos/vitepress",
    page: "index.html",
    tour: "handbook/tour.html",
    build: (out) => ["run", "build", "--", "--outDir", out],
    moved: ["portable.html"],
  },
  {
    name: "eleventy",
    dir: "demos/eleventy",
    page: "index.html",
    tour: "handbook/tour/",
    build: (out) => ["run", "build", "--", `--output=${out}`],
    moved: ["portable/index.html"],
  },
  // TODO(demos): each entry below is the host's test example, published as
  // it was before the host demos. Replace it with the host's demo under
  // demos/<name>/ as the Docusaurus entry above is written, with the
  // example's old page as `moved` (demos/README.md, "Add a host demo").
  {
    name: "next",
    dir: "demos/next",
    page: "index.html",
    tour: "docs/tour/",
    exported: "out",
    build: () => ["run", "build"],
    moved: ["portable/index.html"],
  },
  {
    name: "nextra",
    dir: "demos/nextra",
    page: "index.html",
    tour: "docs/tour",
    exported: "out",
    build: () => ["run", "build"],
    moved: ["portable.html"],
  },
  {
    name: "starlight",
    dir: "demos/starlight",
    page: "index.html",
    tour: "handbook/tour/",
    build: (out) => ["run", "build", "--", "--outDir", out],
    moved: ["portable/index.html"],
  },
]

/** Whether a demo is a host demo under demos/ rather than a test example. */
export const isHostDemo = (demo) => demo.dir.startsWith("demos/")

/**
 * The page that sends a reader from an address the site no longer serves to
 * `target`: a refresh for a browser, and a plain link for anything else.
 */
export function movedPage(target) {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    `<meta http-equiv="refresh" content="0; url=${target}">`,
    `<link rel="canonical" href="${target}">`,
    "<title>Moved to the feature tour</title>",
    "</head>",
    "<body>",
    `<p>This demo page has moved to the <a href="${target}">feature tour</a>.</p>`,
    "</body>",
    "</html>",
    "",
  ].join("\n")
}

/**
 * The site's mounts for the demos built into `dir`, or none without one. A
 * demo missing there stops the site build rather than publishing fewer.
 */
export function demoMounts(dir) {
  if (!dir) return []
  return DEMOS.map(({ name, page }) => {
    const from = path.resolve(dir, name)
    if (!fs.existsSync(path.join(from, page)))
      throw new Error(
        `docs-site: ${from} holds no built ${name} demo; run npm run docs:demos`,
      )
    return { from, to: `demos/${name}` }
  })
}

/**
 * Builds every demo for the site served at `siteUrl` into `outDir`, linking
 * its sources at `commit`.
 */
export function buildDemos({ siteUrl, outDir, commit }) {
  const sitePath = new URL(siteUrl).pathname.replace(/\/?$/, "/")
  fs.rmSync(outDir, { recursive: true, force: true })
  for (const demo of DEMOS) {
    const dir = path.join(ROOT, demo.dir)
    const out = path.join(outDir, demo.name)
    const base = `${sitePath}demos/${demo.name}/`
    if (!fs.existsSync(path.join(dir, "node_modules")))
      throw new Error(
        `docs-site: ${demo.dir} is not installed; run npm ci there`,
      )
    const kept = path.join(dir, ".next.before-demo")
    const next = path.join(dir, ".next")
    if (demo.exported) {
      // A run stopped mid-build left the example's own .next aside and a
      // demo build in its place.
      if (fs.existsSync(kept)) {
        fs.rmSync(next, { recursive: true, force: true })
        fs.renameSync(kept, next)
      }
      if (fs.existsSync(next)) fs.renameSync(next, kept)
    }
    // A host that takes an output directory writes into one outside the
    // repository, which is then copied in: Docusaurus renders its pages from
    // CommonJS chunks it leaves in that directory, which Node would read as
    // ES modules below the repository's `"type": "module"`.
    const staging = demo.exported
      ? undefined
      : fs.mkdtempSync(path.join(os.tmpdir(), `cudoc-demo-${demo.name}-`))
    try {
      execFileSync("npm", demo.build(staging ?? out), {
        cwd: dir,
        stdio: "inherit",
        env: {
          ...process.env,
          CUDOC_DEMO_BASE: base,
          ...(commit ? { CUDOC_DEMO_COMMIT: commit } : {}),
          NEXT_TELEMETRY_DISABLED: "1",
        },
      })
      if (staging) fs.cpSync(staging, out, { recursive: true })
      if (demo.exported) {
        fs.cpSync(path.join(dir, demo.exported), out, { recursive: true })
        fs.rmSync(path.join(dir, demo.exported), {
          recursive: true,
          force: true,
        })
      }
    } finally {
      if (staging) fs.rmSync(staging, { recursive: true, force: true })
      if (demo.exported) {
        fs.rmSync(next, { recursive: true, force: true })
        if (fs.existsSync(kept)) fs.renameSync(kept, next)
      }
    }
    // GitHub Pages serves the site's own 404.html for every missing path, so
    // the one each host writes would never be shown under demos/.
    for (const page of ["404.html", "404"])
      fs.rmSync(path.join(out, page), { recursive: true, force: true })
    if (!fs.existsSync(path.join(out, demo.page)))
      throw new Error(`docs-site: the ${demo.name} demo has no ${demo.page}`)
    for (const from of demo.moved ?? []) {
      const file = path.join(out, from)
      if (fs.existsSync(file))
        throw new Error(
          `docs-site: the ${demo.name} demo writes ${from} itself, where the page that moves readers on belongs`,
        )
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, movedPage(`${base}${demo.tour}`))
    }
    console.log(`docs-site: built the ${demo.name} demo into ${out}`)
  }
}

// The site configuration imports this module for its mounts, so it is read
// once this module has finished loading rather than awaited while it loads.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (process.argv[2] === "--dirs")
    console.log(DEMOS.map((demo) => demo.dir).join("\n"))
  else
    import("./site.config.mjs").then(({ default: config }) =>
      buildDemos({
        siteUrl: config.siteUrl,
        outDir: path.join(ROOT, ".cudoc/docs-demos"),
        commit: config.sourceLinks.url.split("/blob/")[1].replace(/\/$/, ""),
      }),
    )
}
