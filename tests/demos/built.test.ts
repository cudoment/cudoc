/**
 * Each host demo's own build, read back from disk: the starter's home page
 * still carries its own mark and the three cudoc feature cards, the feature
 * tour shows every fragment of `demos/content/tour/` as its Markdown and as
 * what the host made of it, and no page links a Markdown file.
 */

import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import type { HTMLElement } from "node-html-parser"
import { tourFeatures } from "../../demos/content/tour.mjs"
import { built, LISTED, parse, ROOT } from "./hosts.js"

const features = JSON.parse(
  fs.readFileSync(path.join(ROOT, "demos/content/features.json"), "utf8"),
) as { title: string }[]

type Feature = ReturnType<typeof tourFeatures>[number]

const clean = (text: string) => text.replace(/\s+/g, " ").trim()

/**
 * A tour section's elements, from its heading to the next tour heading. An
 * embedded section brings headings of its own, so only the tour's ids end
 * one.
 */
function section(content: HTMLElement, id: string, ids: Set<string>) {
  const nodes = content.childNodes.filter(
    (node): node is HTMLElement => node.nodeType === 1,
  )
  // A heading, or the wrapper a host puts around it with its anchor link,
  // as Starlight does.
  const h2 = (node: HTMLElement) =>
    node.tagName === "H2"
      ? node
      : node.tagName === "DIV"
        ? (node.childNodes as HTMLElement[]).find(
            (child) => child.tagName === "H2",
          )
        : undefined
  const start = nodes.findIndex((node) => h2(node)?.getAttribute("id") === id)
  if (start < 0) return undefined
  const end = nodes.findIndex(
    (node, index) =>
      index > start && ids.has(h2(node)?.getAttribute("id") ?? ""),
  )
  return nodes.slice(start + 1, end < 0 ? undefined : end)
}

/** The section's Markdown panel and the result after it. */
function panels(nodes: HTMLElement[]) {
  const at = (label: string) =>
    nodes.findIndex(
      (node) => node.tagName === "P" && clean(node.text) === label,
    )
  const markdown = at("Markdown")
  const result = at("Result")
  // Without both labels the result would take in the Markdown panel, whose
  // text holds everything the result is meant to show.
  expect(markdown, "a Markdown label").toBeGreaterThanOrEqual(0)
  expect(result, "a Result label after it").toBeGreaterThan(markdown + 1)
  return {
    source: nodes.slice(markdown + 1, result),
    result: nodes.slice(result + 1),
  }
}

/** Every Markdown file a page links, relative or from its root. */
const markdownLinks = (page: HTMLElement) =>
  page
    .querySelectorAll("a[href], img[src]")
    .map((node) => node.getAttribute("href") ?? node.getAttribute("src")!)
    .filter((url) => !/^[a-z][\w+.-]*:/i.test(url))
    .filter((url) => /\.mdx?$/.test(url.split(/[#?]/)[0]!))

if (!LISTED.length) throw new Error("docs-site/demos.mjs lists no host demo")

for (const demo of LISTED) {
  const build = built(demo)
  describe(`${demo.name} demo`, () => {
    if ("missing" in build) {
      it.skip(`needs a build (${build.missing})`, () => {})
      return
    }
    const { host, out } = build
    const read = (file: string) =>
      parse(fs.readFileSync(path.join(out, file), "utf8"))

    it("keeps the starter's home page and puts the cudoc features on it", () => {
      const home = read(host.home)
      expect(home.querySelector(host.landmark), host.landmark).toBeTruthy()
      const text = clean(home.text)
      for (const { title } of features) expect(text).toContain(title)
    })

    const tour = read(host.tour)
    const content = tour.querySelector(host.content)
    const all = tourFeatures()
    const ids = new Set([...all.map(({ id }) => id), "host-limits"])

    it("holds the tour in the host's content element", () => {
      expect(content, host.content).toBeTruthy()
    })

    it.each(all.map((feature) => [feature.id, feature] as const))(
      "shows %s as Markdown and as its result",
      (_, feature: Feature) => {
        const nodes = section(content!, feature.id, ids)
        expect(nodes, `a section #${feature.id}`).toBeDefined()
        const { source, result } = panels(nodes!)
        expect(source.length, "the Markdown panel").toBeGreaterThan(0)
        expect(result.length, "the result").toBeGreaterThan(0)
        // The panel is the fragment's own Markdown in a code block. A host
        // draws each line as an element of its own, which may leave no white
        // space between lines, so white space is not compared.
        const code = source.flatMap((node) =>
          node.tagName === "CODE" ? [node] : node.querySelectorAll("code"),
        )
        expect(code.length, "a code block in the Markdown panel").toBe(1)
        expect(code[0]!.text.replace(/\s+/g, "")).toBe(
          feature.body.replace(/\s+/g, ""),
        )
        const matched = feature.result.filter((selector) =>
          result.some(
            (node) =>
              node.matches?.(selector) || node.querySelector(selector) !== null,
          ),
        )
        expect(matched, `one of ${feature.result.join(", ")}`).not.toEqual([])
        const shown = clean(result.map((node) => node.text).join(" "))
        for (const text of feature.shows) expect(shown).toContain(text)
      },
    )

    it("spells a variable in the Markdown and replaces it in the result", () => {
      const { source, result } = panels(section(content!, "variables", ids)!)
      expect(clean(source.map((node) => node.text).join(" "))).toContain(
        "(=sdk.version)",
      )
      const shown = clean(result.map((node) => node.text).join(" "))
      expect(shown).toContain("2.8.3")
      expect(shown).not.toContain("(=")
    })

    it("titles the code block and marks its line where the host does", () => {
      const nodes = section(content!, "code-titles", ids)!
      const { result } = panels(nodes)
      const wrap = parse(result.map((node) => node.outerHTML).join(""))
      expect(
        wrap.querySelectorAll(host.codeTitle).map((node) => clean(node.text)),
      ).toEqual(["retry.js"])
      if (host.highlighted)
        expect(
          wrap
            .querySelectorAll(host.highlighted)
            .map((node) => clean(node.text)),
        ).toEqual(["const delay = Math.min(1000 * 2 ** attempt, 30_000)"])
    })

    it("links no Markdown file from any page", () => {
      const pages = fs
        .readdirSync(out, { recursive: true })
        .map(String)
        .filter((file) => file.endsWith(".html"))
      expect(pages.length).toBeGreaterThan(5)
      const found = pages.flatMap((file) =>
        markdownLinks(read(file)).map((url) => `${file}: ${url}`),
      )
      expect(found).toEqual([])
    })
  })
}
