/// <reference lib="dom" />
/**
 * `styles.css` laid out in a host's page, in the browser `cudoc-export`
 * installs for PDF. The host is VitePress's default theme, whose own code
 * block rules outrank a plain class selector: the stylesheet still keeps a
 * code title on its block and a code block inside its tab, at a desktop's
 * width and a phone's, light and dark, whichever stylesheet the page loads
 * first. Skips, naming the command, when that browser is absent.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest"
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import type { Browser } from "playwright-core"
import {
  browserAvailable,
  browserInstallCommand,
  launchBrowser,
} from "cudoc-export/pdf"

const available = await browserAvailable()
if (!available)
  console.log(
    `styles-browser: browser not installed; run ${browserInstallCommand().join(" ")}`,
  )
const suite = available ? describe : describe.skip

const packageDir = path.resolve(import.meta.dirname, "..")
const cudocStyles = fs.readFileSync(path.join(packageDir, "styles.css"), "utf8")

/** The default theme's variables and its rules for a page's content. */
const vitePressStyles = () => {
  const require = createRequire(
    path.resolve(packageDir, "../cudoc-vitepress/package.json"),
  )
  const theme = path.join(
    path.dirname(require.resolve("vitepress/package.json")),
    "dist/client/theme-default/styles",
  )
  return ["vars.css", "components/vp-doc.css", "components/custom-block.css"]
    .map((file) => fs.readFileSync(path.join(theme, file), "utf8"))
    .join("\n")
}

/** A code block as VitePress writes it. */
const block = (code: string) =>
  `<div class="language-sh vp-adaptive-theme"><button title="Copy Code" class="copy"></button><span class="lang">sh</span><pre class="shiki vp-code"><code><span class="line">${code}</span></code></pre></div>`
/** A titled code block, as cudoc-vitepress renders ```sh title="…". */
const titled = (title: string) =>
  `<div class="cudoc-code"><div class="cudoc-code-title">${title}</div>${block("npm run build")}</div>`

const BODY = `<div class="vp-doc" style="padding: 0 24px">
  <p>Text before.</p>
  <div id="plain">${titled("build.sh")}</div>
  <div class="tip custom-block" id="contained"><p class="custom-block-title">TIP</p>${titled("inside.sh")}</div>
  <div class="cudoc-tabs" id="tabs">
    <input type="radio" name="t" id="t-0" class="cudoc-tab-input cudoc-tab-default"><label for="t-0" class="cudoc-tab-label">npm</label>
    <div class="cudoc-tab">${block("npm install @cudoment/cudoc cudoc-vitepress")}</div>
    <input type="radio" name="t" id="t-1" class="cudoc-tab-input"><label for="t-1" class="cudoc-tab-label">titled</label>
    <div class="cudoc-tab">${titled("tab.sh")}</div>
  </div>
</div>`

suite("styles.css in VitePress's default theme", () => {
  let browser: Browser
  beforeAll(async () => {
    browser = await launchBrowser()
  }, 60_000)
  afterAll(async () => {
    await browser?.close()
  })

  const cases = [1280, 390].flatMap((width) =>
    (["light", "dark"] as const).flatMap((scheme) =>
      (["host first", "cudoc first"] as const).map(
        (order) => [width, scheme, order] as const,
      ),
    ),
  )

  it.each(cases)(
    "at %ipx, %s, %s: a title touches its block and a tab holds its code",
    async (width, scheme, order) => {
      const host = vitePressStyles()
      const sheets =
        order === "host first" ? [host, cudocStyles] : [cudocStyles, host]
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        colorScheme: scheme,
      })
      try {
        await page.setContent(
          `<!doctype html><html class="${scheme}"><head>${sheets
            .map((css) => `<style>${css}</style>`)
            .join("")}</head><body style="margin:0">${BODY}</body></html>`,
        )
        await page.click("label[for=t-1]")
        const measured = await page.evaluate(() => {
          const titles = Array.from(
            document.querySelectorAll(".cudoc-code-title"),
          )
          return {
            titles: titles.map((title) => {
              const t = title.getBoundingClientRect()
              const b = title.nextElementSibling!.getBoundingClientRect()
              return {
                gap: b.top - t.bottom,
                left: b.left - t.left,
                right: b.right - t.right,
              }
            }),
            tabs: Array.from(document.querySelectorAll(".cudoc-tab")).map(
              (tab) => {
                const box = tab.getBoundingClientRect()
                const style = getComputedStyle(tab)
                const left = box.left + parseFloat(style.borderLeftWidth)
                const right = box.right - parseFloat(style.borderRightWidth)
                const shown = Array.from(tab.children).map((child) =>
                  child.getBoundingClientRect(),
                )
                return {
                  // A tab hidden by the stylesheet has nothing to measure.
                  shown: box.width > 0,
                  past: Math.max(
                    0,
                    ...shown.map((r) =>
                      Math.max(left - r.left, r.right - right),
                    ),
                  ),
                }
              },
            ),
            // The host's own block rules are in force, or this measures
            // nothing: VitePress's margin is 16px on a code block.
            hostMargin: getComputedStyle(document.querySelector(".vp-doc > p")!)
              .marginTop,
          }
        })
        expect(measured.titles).toHaveLength(3)
        for (const title of measured.titles)
          expect(title).toEqual({ gap: 0, left: 0, right: 0 })
        const shown = measured.tabs.filter((tab) => tab.shown)
        expect(shown).toHaveLength(1)
        expect(measured.tabs.map((tab) => tab.past)).toEqual([0, 0])
        expect(measured.hostMargin).toBe("16px")
      } finally {
        await page.close()
      }
    },
  )

  it("lets the host's block margins apply outside a title and a tab", async () => {
    // The overrides are scoped: a bare block keeps VitePress's phone margins.
    const page = await browser.newPage({
      viewport: { width: 390, height: 900 },
    })
    try {
      await page.setContent(
        `<!doctype html><html><head><style>${vitePressStyles()}</style><style>${cudocStyles}</style></head><body><div class="vp-doc">${block("x")}</div></body></html>`,
      )
      const margins = await page.evaluate(() => {
        const style = getComputedStyle(document.querySelector(".vp-doc > div")!)
        return [style.marginTop, style.marginLeft]
      })
      expect(margins).toEqual(["16px", "-24px"])
    } finally {
      await page.close()
    }
  })
})
