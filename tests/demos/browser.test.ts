/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
/**
 * Each host demo's feature tour in the browser cudoc-export installs, at a
 * desktop's width and a phone's, in the light theme and the dark one, as
 * computed styles say it looks: merged cells show their borders, a code
 * title sits on its code block, nothing runs past the page or a tab group,
 * body text, links and code titles keep a 4.5:1 contrast, the tabs switch
 * from the keyboard with a visible focus ring, the theme control switches the
 * theme and the phone menu opens. Skips, naming the command, when the browser
 * or a demo's build is absent.
 */

import fs from "node:fs"
import http from "node:http"
import type { AddressInfo } from "node:net"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Browser, Page } from "playwright-core"
import {
  browserAvailable,
  browserInstallCommand,
  launchBrowser,
} from "cudoc-export/pdf"
import { built, LISTED, ROOT, type DemoHost } from "./hosts.js"

const available = await browserAvailable()

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
}

/**
 * Serves a build as a static host does: a folder's index.html, and
 * page.html for a request for page, below `base`.
 */
function serve(root: string, base = "/"): Promise<http.Server> {
  const server = http.createServer((request, response) => {
    const full = decodeURIComponent(new URL(request.url!, "http://x").pathname)
    // A build for a base answers only below it, as the site serves it.
    if (!full.startsWith(base)) {
      response.writeHead(404).end()
      return
    }
    const url = `/${full.slice(base.length)}`
    const candidates = [url, `${url}/index.html`, `${url}.html`].map((file) =>
      path.join(root, file),
    )
    const file = candidates.find(
      (candidate) =>
        candidate.startsWith(root) &&
        fs.existsSync(candidate) &&
        fs.statSync(candidate).isFile(),
    )
    if (!file) {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, {
      "content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
    })
    fs.createReadStream(file).pipe(response)
  })
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(server)),
  )
}

const WIDTHS = [
  ["desktop", 1280],
  ["phone", 390],
] as const
const SCHEMES = ["light", "dark"] as const

/** What the page measures; runs in the browser. */
type Measured = {
  overflow: number
  tabsOverflow: number[]
  mergedBorders: { cell: string; visible: boolean }[]
  titleGap: number | null
  contrast: { what: string; ratio: number }[]
}

function measure(selectors: { content: string; codeTitle: string }): Measured {
  // A colour the browser reports in another space, such as Tailwind 4's
  // oklch(), as the sRGB pixel a canvas paints with it.
  const canvas = document.createElement("canvas").getContext("2d", {
    willReadFrequently: true,
  })!
  const painted = (color: string) => {
    canvas.clearRect(0, 0, 1, 1)
    canvas.fillStyle = color
    canvas.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data
    return { r: r!, g: g!, b: b!, a: a! / 255 }
  }
  const parse = (color: string) => {
    const match = color.match(/rgba?\(([^)]+)\)/)
    if (!match) return /^[a-z-]+\(/.test(color) ? painted(color) : null
    const [r, g, b, a = 1] = match[1]!
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number)
    return { r: r!, g: g!, b: b!, a }
  }
  const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
    const channel = (value: number) => {
      const c = value / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
  }
  /** The colour behind an element: the first opaque background above it. */
  const background = (element: Element) => {
    for (let at: Element | null = element; at; at = at.parentElement) {
      const color = parse(getComputedStyle(at).backgroundColor)
      if (color && color.a > 0.5) return color
    }
    return { r: 255, g: 255, b: 255, a: 1 }
  }
  const ratio = (element: Element) => {
    const fore = luminance(parse(getComputedStyle(element).color)!)
    const back = luminance(background(element))
    return (Math.max(fore, back) + 0.05) / (Math.min(fore, back) + 0.05)
  }
  const content = document.querySelector(selectors.content)!
  const section = (id: string) => {
    const found = content.querySelector(`h2[id="${id}"]`)!
    // A host may wrap a heading with its anchor link, as Starlight does.
    const heading =
      found.parentElement === content ? found : found.parentElement!
    const ends = (at: Element) => {
      const h2 = at.tagName === "H2" ? at : at.querySelector(":scope > h2")
      return !!h2 && !!h2.id && !h2.id.startsWith("embed-")
    }
    const nodes: Element[] = []
    for (
      let at = heading.nextElementSibling;
      at && !ends(at);
      at = at.nextElementSibling
    )
      nodes.push(at)
    return nodes
  }
  const within = (id: string, selector: string) =>
    section(id).flatMap((node) => [
      ...(node.matches(selector) ? [node] : []),
      ...node.querySelectorAll(selector),
    ])
  const visible = (style: CSSStyleDeclaration, side: string) =>
    style.getPropertyValue(`border-${side}-style`) !== "none" &&
    parseFloat(style.getPropertyValue(`border-${side}-width`)) >= 1 &&
    (parse(style.getPropertyValue(`border-${side}-color`))?.a ?? 0) > 0
  const mergedBorders = within("merged-cells", "td[rowspan], td[colspan]").map(
    (cell) => {
      const style = getComputedStyle(cell)
      const row = getComputedStyle(cell.parentElement!)
      return {
        cell: cell.textContent!.trim(),
        visible:
          (visible(style, "bottom") || visible(row, "bottom")) &&
          (cell.hasAttribute("colspan") ||
            visible(style, "left") ||
            visible(style, "right")),
      }
    },
  )
  const title = within("code-titles", selectors.codeTitle)[0]
  const block = title?.parentElement?.querySelector("pre")
  const titleGap =
    title && block
      ? block.getBoundingClientRect().top - title.getBoundingClientRect().bottom
      : null
  const callout = within("callouts", ".cudoc-callout > p:last-child")[0]
  const link = content.querySelector("p a[href]")!
  return {
    overflow:
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
    tabsOverflow: [...content.querySelectorAll(".cudoc-tabs")].map((tabs) =>
      Math.max(
        tabs.scrollWidth - tabs.clientWidth,
        tabs.getBoundingClientRect().right -
          content.getBoundingClientRect().right,
      ),
    ),
    mergedBorders,
    titleGap,
    contrast: [
      { what: "body text", ratio: ratio(content.querySelector("p")!) },
      ...(callout ? [{ what: "callout text", ratio: ratio(callout) }] : []),
      { what: "link", ratio: ratio(link) },
      ...(title ? [{ what: "code title", ratio: ratio(title) }] : []),
    ],
  }
}

/** Every measurement, for the report. */
const report: Record<string, unknown> = {}

const suite = available ? describe : describe.skip
if (!available)
  console.log(
    `demos browser: browser not installed; run ${browserInstallCommand().join(" ")}`,
  )

suite("host demos in the browser", () => {
  let browser: Browser
  beforeAll(async () => {
    browser = await launchBrowser()
  })
  afterAll(async () => {
    await browser?.close()
    if (Object.keys(report).length && process.env.CUDOC_DEMO_REPORT)
      fs.writeFileSync(
        process.env.CUDOC_DEMO_REPORT,
        `${JSON.stringify(report, null, 2)}\n`,
      )
  })

  for (const demo of LISTED) {
    const build = built(demo)
    describe(`${demo.name} demo`, () => {
      if ("missing" in build) {
        it.skip(`needs a build (${build.missing})`, () => {})
        return
      }
      const host: DemoHost = build.host
      let server: http.Server
      let origin: string
      beforeAll(async () => {
        server = await serve(build.out)
        origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
      })
      afterAll(() => new Promise<void>((done) => server?.close(() => done())))

      const open = async (
        url: string,
        width: number,
        scheme: "light" | "dark",
      ): Promise<Page> => {
        const context = await browser.newContext({
          viewport: { width, height: 900 },
          colorScheme: scheme,
        })
        const page = await context.newPage()
        await page.goto(`${origin}${url}`, { waitUntil: "load" })
        if (host.hydrated)
          await page.waitForSelector(host.hydrated, { state: "attached" })
        return page
      }

      /** The theme the page says it shows, `light` or `dark`. */
      const themeOf = async (page: Page) => {
        const [attribute, dark] = host.themeState!
        const value = await page.getAttribute("html", attribute)
        if (attribute === "class")
          return value?.split(/\s+/).includes(dark) ? "dark" : "light"
        return value === dark ? "dark" : value
      }

      for (const [label, width] of WIDTHS)
        for (const scheme of SCHEMES)
          it(`draws the tour at ${width}px in the ${scheme} theme`, async () => {
            const page = await open(host.tourUrl, width, scheme)
            try {
              if (host.themeState) expect(await themeOf(page)).toBe(scheme)
              const measured = await page.evaluate(measure, {
                content: host.content,
                codeTitle: host.codeTitle,
              })
              report[`${demo.name} ${label} ${scheme}`] = measured
              expect(measured.overflow, "the page scrolls sideways").toBe(0)
              for (const overflow of measured.tabsOverflow)
                expect(
                  overflow,
                  "a tab group runs past the page",
                ).toBeLessThanOrEqual(1)
              expect(measured.mergedBorders.length).toBeGreaterThan(0)
              for (const { cell, visible } of measured.mergedBorders)
                expect(visible, `the border of merged cell ${cell}`).toBe(true)
              expect(measured.titleGap, "the code title").not.toBeNull()
              expect(Math.abs(measured.titleGap!)).toBeLessThanOrEqual(1)
              expect(measured.contrast.map(({ what }) => what)).toEqual([
                "body text",
                "callout text",
                "link",
                "code title",
              ])
              for (const { what, ratio } of measured.contrast)
                expect(ratio, `${what} contrast`).toBeGreaterThanOrEqual(4.5)
            } finally {
              await page.context().close()
            }
          })

      it("switches tabs from the keyboard and shows where the focus is", async () => {
        const page = await open(host.tourUrl, 1280, "light")
        try {
          // Focus whatever comes before the first tab group, then Tab into it.
          const ready = await page.evaluate(() => {
            const radio = document.querySelector(".cudoc-tab-input")!
            const focusable = [
              ...document.querySelectorAll<HTMLElement>(
                'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
              ),
            ]
            // The nearest one that takes the focus: a control the page
            // hides at this width, such as a phone's button, does not.
            const before = focusable
              .slice(0, focusable.indexOf(radio as HTMLElement))
              .reverse()
              .find((element) => {
                element.focus()
                return document.activeElement === element
              })
            return before !== undefined
          })
          expect(ready).toBe(true)
          await page.keyboard.press("Tab")
          const first = await page.evaluate(() => {
            const active = document.activeElement as HTMLInputElement
            return active.classList.contains("cudoc-tab-input")
              ? active.id
              : null
          })
          expect(first, "Tab reaches the first tab").not.toBeNull()
          await page.keyboard.press("ArrowRight")
          const state = await page.evaluate(() => {
            const active = document.activeElement as HTMLInputElement
            const group = active.closest(".cudoc-tabs")!
            const panels = [...group.querySelectorAll(":scope > .cudoc-tab")]
            const label = active.nextElementSibling as HTMLElement
            const ring = getComputedStyle(label)
            return {
              checked: active.checked,
              id: active.id,
              shown: panels.map(
                (panel) => getComputedStyle(panel).display !== "none",
              ),
              ring:
                (ring.outlineStyle !== "none" &&
                  parseFloat(ring.outlineWidth) >= 1) ||
                ring.boxShadow !== "none",
            }
          })
          report[`${demo.name} keyboard`] = state
          expect(state.id).not.toBe(first)
          expect(state.checked).toBe(true)
          expect(state.shown.filter(Boolean)).toHaveLength(1)
          expect(state.shown[0]).toBe(false)
          expect(state.ring, "a focus ring on the chosen tab").toBe(true)
        } finally {
          await page.context().close()
        }
      })

      // A starter without the theme control or the phone menu has no such
      // case, rather than a skipped one, which `CUDOC_STRICT` would fail.
      const itWhen = (present: unknown) => (present ? it : () => undefined)

      itWhen(host.themeToggle)(
        "switches the theme from its control",
        async () => {
          const page = await open(host.homeUrl, 1280, "light")
          // A menu, as Nextra's is, is opened and its entry clicked.
          const controls = [host.themeToggle!].flat()
          const toggle = controls[0]!
          try {
            const [, dark] = host.themeState!
            // A control may cycle through the system setting first, as
            // Docusaurus's does: system, light, dark.
            const seen = [await themeOf(page)]
            expect(seen[0], "the page opens in the light theme").toBe("light")
            // A select, as Starlight's is, is set rather than clicked.
            const select = await page.$eval(
              toggle,
              (control) => control.tagName === "SELECT",
            )
            for (let click = 0; click < 3 && seen.at(-1) !== "dark"; click++) {
              if (select) await page.selectOption(toggle, dark)
              else
                for (const control of controls) {
                  await page.click(control)
                  await page.waitForTimeout(100)
                }
              await page.waitForTimeout(100)
              seen.push(await themeOf(page))
            }
            report[`${demo.name} theme control`] = seen
            expect(seen.at(-1)).toBe("dark")
          } finally {
            await page.context().close()
          }
        },
      )

      // The search reads its index at run time and prefixes each result with
      // the base the page was built for, so it is tried on the build the
      // documentation site publishes, under its base, once
      // `npm run docs:demos` has made it, and on the demo's own otherwise.
      const search = host.search
      if (search)
        it("finds a page through the search and opens it", async () => {
          const sited = path.join(ROOT, ".cudoc/docs-demos", demo.name)
          const published = fs.existsSync(path.join(sited, host.home))
          const base = published ? `/cudoc/demos/${demo.name}/` : "/"
          const server = await serve(published ? sited : build.out, base)
          const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
          const context = await browser.newContext({
            viewport: { width: 1280, height: 900 },
          })
          try {
            const page = await context.newPage()
            await page.goto(`${at}${base}`, { waitUntil: "load" })
            if (search.open) await page.click(search.open)
            await page.fill(search.input, "backoff")
            const result = page.locator(search.result).first()
            await result.waitFor({ state: "visible", timeout: 15_000 })
            const href = (await result.getAttribute("href"))!
            report[`${demo.name} search`] = { base, href }
            expect(href.startsWith(base), `${href} under ${base}`).toBe(true)
            await result.click()
            await page.waitForURL((url) => url.pathname !== base)
            // Loaded afresh: a result that names a section, as Nextra's
            // do, would otherwise only move to it.
            const opened = await page.goto(page.url().split("#")[0]!)
            expect(opened?.status()).toBe(200)
            expect(await page.locator(host.content).count()).toBe(1)
            expect(await page.locator(host.content).innerText()).toMatch(
              /backoff/i,
            )
          } finally {
            await context.close()
            await new Promise<void>((done) => server.close(() => done()))
          }
        })

      itWhen(host.menuButton)("opens the menu on a phone", async () => {
        const page = await open(host.menuUrl ?? host.homeUrl, 390, "light")
        try {
          await page.click(host.menuButton!)
          await page.waitForSelector(host.menu!, { state: "visible" })
          // Once it has slid in, the menu lies on the screen.
          await page.waitForFunction((menu) => {
            const box = document.querySelector(menu)!.getBoundingClientRect()
            return box.left >= 0 && box.right <= window.innerWidth
          }, host.menu!)
          const box = await page.locator(host.menu!).boundingBox()
          report[`${demo.name} phone menu`] = box
          expect(box!.width).toBeGreaterThan(200)
        } finally {
          await page.context().close()
        }
      })
    })
  }
})
