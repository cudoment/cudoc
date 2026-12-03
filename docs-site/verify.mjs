// Checks a built documentation site before it is uploaded, on the very
// directory that is uploaded: every link and image inside it resolves to a
// file and an id that exist, nothing is spelled from the domain root (the
// site is served under /cudoc/), and version.json names the release and the
// commit being deployed.
//
// The host demos under demos/ are each host's own build for that path, and
// spell their links from it: /cudoc/demos/nextra/reference is checked as the
// file GitHub Pages serves for it, reference.html. A host demo links no
// Markdown file, relative or from the path: its handbook writes `.md` links,
// and a link the host left that way is a page the reader cannot open. A
// demo's link to the documentation site names a page and an id this build
// has, and each address an earlier site published for a demo sends the
// reader on to its feature tour.
//
// A host still published as its test example (see `docs-site/demos.mjs`)
// may leave a Markdown link as the host wrote it, as Next.js and Eleventy
// do; those are listed as kept rather than failed.
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parse as parseLoose } from "node-html-parser"
import * as parse5 from "parse5"
import { DEMOS, isHostDemo } from "./demos.mjs"

/**
 * A page as a browser reads it. A host that minifies its pages leaves out
 * the closing tags HTML lets it omit, which node-html-parser does not infer,
 * so parse5 writes each one out first.
 */
const read = (file) =>
  parseLoose(parse5.serialize(parse5.parse(fs.readFileSync(file, "utf8"))))

/**
 * The problems in a built site; an empty list is a site that may deploy.
 * `base` is the path the site is served under, from which demo pages spell
 * their links, and `demos` the demos it may hold.
 *
 * @param {string} dir
 * @param {{ version?: string, commit?: string, base?: string, demos?: { name: string, dir: string, tour?: string, moved?: string[] }[] }} [options]
 */
export function verifySite(
  dir,
  { version, commit, base = "/cudoc/", demos = DEMOS } = {},
) {
  const problems = []
  const kept = []
  const site = `https://cudoment.github.io${base}`
  const pages = fs
    .readdirSync(dir, { recursive: true })
    .map((file) => String(file).split(path.sep).join("/"))
    .filter((file) => file.endsWith(".html") && !file.includes(".print."))
  const ids = new Map()
  const idsOf = (file) => {
    if (!ids.has(file))
      ids.set(
        file,
        new Set(
          read(path.join(dir, file))
            .querySelectorAll("[id]")
            .map((element) => element.getAttribute("id")),
        ),
      )
    return ids.get(file)
  }
  /** The demo a page belongs to, if any. */
  const demoOf = (page) =>
    page.startsWith("demos/")
      ? demos.find(({ name }) => page.startsWith(`demos/${name}/`))
      : undefined
  /** Problems with `target`, a file under the site, and its `fragment`. */
  const resolve = (page, value, target, fragment, demo) => {
    const full = path.join(dir, target)
    if (fs.existsSync(full) && fs.statSync(full).isDirectory())
      target = path.posix.join(target, "index.html")
    // GitHub Pages serves page.html for a request for page, the address
    // Next.js gives a page it exports.
    else if (demo && !fs.existsSync(full) && fs.existsSync(`${full}.html`))
      target = `${target}.html`
    if (!fs.existsSync(path.join(dir, target)))
      problems.push(`${page}: ${value} names a missing file`)
    // A browser looks for the fragment as written first, then decoded, so
    // an id that holds `%40` itself, as markdown-it-anchor writes one, opens.
    else if (
      fragment &&
      target.endsWith(".html") &&
      !idsOf(target).has(fragment) &&
      !idsOf(target).has(decodeURIComponent(fragment))
    )
      problems.push(`${page}: ${value} names a missing id`)
  }
  let links = 0
  for (const page of pages) {
    const html = read(path.join(dir, page))
    const demo = demoOf(page)
    for (const element of html.querySelectorAll("[href], [src]")) {
      for (const attribute of ["href", "src"]) {
        const value = element.getAttribute(attribute)
        if (!value || value === "#") continue
        // A demo's link to the documentation site has to land on it.
        if (demo && value.startsWith(site)) {
          links += 1
          const [file, fragment] = value.slice(site.length).split("#")
          const name = decodeURIComponent((file ?? "").split("?")[0])
          // GitHub Pages serves the site's page.html for page, as a demo's.
          resolve(page, value, name || ".", fragment, demo)
          continue
        }
        if (/^[a-z][\w+.-]*:/i.test(value)) continue
        const fromBase = demo && value.startsWith(base)
        if (value.startsWith("/") && !fromBase) {
          problems.push(`${page}: ${value} is spelled from the domain root`)
          continue
        }
        links += 1
        const [file, fragment] = value.split("#")
        const name = decodeURIComponent((file ?? "").split("?")[0])
        if (demo && /\.mdx?$/.test(name)) {
          if (isHostDemo(demo))
            problems.push(`${page}: ${value} links a Markdown file`)
          else if (!fromBase) kept.push(`${page}: ${value}`)
          else problems.push(`${page}: ${value} links a Markdown file`)
          continue
        }
        const target = fromBase
          ? path.posix.normalize(name.slice(base.length)) || "."
          : file
            ? path.posix.normalize(
                path.posix.join(path.posix.dirname(page), name),
              )
            : page
        resolve(page, value, target, fragment, demo)
      }
    }
  }
  // Every address an earlier site published for a demo moves the reader on
  // to the page that replaced it, by refresh and by a plain link.
  for (const demo of demos)
    for (const from of demo.moved ?? []) {
      const page = `demos/${demo.name}/${from}`
      const file = path.join(dir, page)
      if (!fs.existsSync(path.join(dir, `demos/${demo.name}`))) continue
      if (!fs.existsSync(file)) {
        problems.push(`${page} is missing, so its old address is a 404`)
        continue
      }
      const expected = `${base}demos/${demo.name}/${demo.tour}`
      const html = read(file)
      const refresh = html
        .querySelector('meta[http-equiv="refresh"]')
        ?.getAttribute("content")
        ?.match(/url=(.*)$/)?.[1]
      if (refresh !== expected)
        problems.push(
          `${page} refreshes to ${refresh ?? "nothing"}, not ${expected}`,
        )
      const anchors = html.querySelectorAll("a[href]")
      if (!anchors.some((a) => a.getAttribute("href") === expected))
        problems.push(`${page} has no plain link to ${expected}`)
    }
  if (version !== undefined || commit !== undefined) {
    const file = path.join(dir, "version.json")
    const stated = fs.existsSync(file)
      ? JSON.parse(fs.readFileSync(file, "utf8"))
      : {}
    if (version !== undefined && stated.version !== version)
      problems.push(
        `version.json states ${stated.version ?? "nothing"}, not ${version}`,
      )
    if (commit !== undefined && stated.commit !== commit)
      problems.push(
        `version.json states commit ${stated.commit ?? "nothing"}, not ${commit}`,
      )
  }
  return { problems, kept, pages: pages.length, links }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [dir, version, commit] = process.argv.slice(2)
  const { problems, kept, pages, links } = verifySite(dir, {
    version,
    commit,
  })
  for (const link of kept)
    console.log(`docs-site: kept as the host wrote it: ${link}`)
  if (problems.length) {
    console.error(problems.join("\n"))
    process.exitCode = 1
  } else console.log(`docs-site: ${pages} pages and ${links} links verified`)
}
