/**
 * The host demos under `demos/`, as the tests in this folder read them: each
 * demo's own build (`npm run build` inside it, served from `/`), and where
 * its starter puts what the tests look for.
 *
 * The demos listed are the ones `docs-site/demos.mjs` publishes from
 * `demos/`. A listed demo that is not installed or not built skips its cases
 * with the command that builds it, and `CUDOC_STRICT=1` turns those skips
 * into a failure; a demo listed there without a row below fails outright.
 */

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { parse as parseLoose, type HTMLElement } from "node-html-parser"
import * as parse5 from "parse5"
import { DEMOS, isHostDemo } from "../../docs-site/demos.mjs"

export const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
)

/** What a demo's starter calls the parts the tests look at. */
export type DemoHost = {
  /** The build output, relative to the demo. */
  out: string
  /** The home page and the feature tour, relative to `out`. */
  home: string
  tour: string
  /** The same two as addresses, from the root the build is served at. */
  homeUrl: string
  tourUrl: string
  /** The starter's own mark on its home page. */
  landmark: string
  /** The element holding a document's body. */
  content: string
  /** A code block's title, where this host draws it. */
  codeTitle: string
  /** A highlighted code line, or nothing where the host draws none. */
  highlighted?: string
  /**
   * The control that switches between light and dark, and how the page says
   * which theme it shows: `[attribute, dark value]`, where a `class` holds the
   * dark value among other names and lacks it in the light theme. A starter
   * that only follows the system setting has neither. A toggle may be
   * the controls one switch clicks in turn, such as a menu and its entry.
   */
  themeToggle?: string | string[]
  themeState?: [string, string]
  /**
   * The button that opens the menu on a phone, and the menu it opens. A
   * starter whose menu stays on the page at every width has neither.
   */
  menuButton?: string
  menu?: string
  /** The page that has that button, where the home page has none. */
  menuUrl?: string
  /**
   * The starter's search: the button that opens it, where the field is not
   * on the page already, its field and a result link.
   */
  search?: { open?: string; input: string; result: string }
  /** An element present once the page's script has taken over. */
  hydrated?: string
}

export const HOSTS: Record<string, DemoHost> = {
  docusaurus: {
    out: "build",
    home: "index.html",
    tour: "docs/tour/index.html",
    homeUrl: "/",
    tourUrl: "/docs/tour",
    landmark: ".hero",
    content: ".theme-doc-markdown",
    codeTitle: '[class*="codeBlockTitle"]',
    highlighted: ".theme-code-block-highlighted-line",
    themeToggle: 'button[class*="toggleButton"]',
    themeState: ["data-theme", "dark"],
    menuButton: "button.navbar__toggle",
    menu: ".navbar-sidebar",
    hydrated: 'html[data-has-hydrated="true"]',
  },
  starlight: {
    out: "dist",
    home: "index.html",
    tour: "handbook/tour/index.html",
    homeUrl: "/",
    tourUrl: "/handbook/tour/",
    landmark: ".hero",
    content: ".sl-markdown-content",
    codeTitle: "figure.has-title figcaption",
    highlighted: ".ec-line.mark",
    // A select: light, dark or the system's.
    themeToggle: "starlight-theme-select select",
    themeState: ["data-theme", "dark"],
    menuButton: "button.sl-menu-button",
    menu: "#starlight__sidebar",
    // The splash home page has no sidebar, so no menu button.
    menuUrl: "/handbook/tour/",
    search: {
      open: "site-search button[data-open-modal]",
      input: "site-search input",
      result: "site-search a.pagefind-ui__result-link",
    },
  },
  vitepress: {
    out: "docs/.vitepress/dist",
    home: "index.html",
    tour: "handbook/tour.html",
    homeUrl: "/",
    tourUrl: "/handbook/tour.html",
    landmark: ".VPHome",
    content: ".vp-doc > div",
    codeTitle: ".cudoc-code-title",
    highlighted: ".line.highlighted",
    themeToggle: ".VPNavBarAppearance .VPSwitchAppearance",
    themeState: ["class", "dark"],
    menuButton: "button.VPNavBarHamburger",
    menu: ".VPNavScreen",
  },
  eleventy: {
    out: "_site",
    home: "index.html",
    tour: "handbook/tour/index.html",
    homeUrl: "/",
    tourUrl: "/handbook/tour/",
    landmark: ".message-box",
    content: "main",
    codeTitle: ".cudoc-code-title",
    // The Prism plugin does not read the lines cudoc marks, the starter
    // follows the system's theme alone, and its menu stays on the page.
  },
  nextra: {
    out: "out",
    home: "index.html",
    tour: "docs/tour.html",
    homeUrl: "/",
    tourUrl: "/docs/tour",
    landmark: ".nextra-navbar",
    content: "main[data-pagefind-body]",
    // A `.md` page gets no code title from Nextra, so cudoc draws it; nor
    // does Nextra mark a line there, which the tour says.
    codeTitle: ".cudoc-code-title",
    themeToggle: [
      'button[title="Change theme"]:visible',
      '[role="option"]:has-text("Dark")',
    ],
    themeState: ["class", "dark"],
    menuButton: "button.nextra-hamburger",
    menu: ".nextra-mobile-nav",
    search: {
      input: 'input[type="search"]:visible',
      result: 'a[role="option"]',
    },
  },
  next: {
    out: "out",
    home: "index.html",
    tour: "docs/tour/index.html",
    homeUrl: "/",
    tourUrl: "/docs/tour/",
    landmark: 'img[alt="Next.js logo"]',
    content: "article.prose",
    codeTitle: ".cudoc-code-title",
    highlighted: "[data-highlighted-line]",
    // The starter follows the system's theme and has no menu: its header
    // fits a phone.
  },
  // TODO(demos): a row for each host demo added to DEMOS.
}

/** The host demos `docs-site/demos.mjs` publishes from `demos/`. */
export const LISTED = (DEMOS as { name: string; dir: string }[]).filter(
  isHostDemo,
)

/** A page as a browser reads it, closing tags a minifier left out included. */
export const parse = (html: string): HTMLElement =>
  parseLoose(parse5.serialize(parse5.parse(html)), {
    // By default a <pre> is kept as raw text; its lines are elements here.
    blockTextElements: { script: true, noscript: true, style: true },
  })

export type Built =
  | { name: string; dir: string; host: DemoHost; out: string }
  | { name: string; dir: string; missing: string }

/** A listed demo's build, or the command that makes it. */
export function built(demo: { name: string; dir: string }): Built {
  const host = HOSTS[demo.name]
  if (!host) throw new Error(`tests/demos/hosts.ts has no row for ${demo.name}`)
  const dir = path.join(ROOT, demo.dir)
  const out = path.join(dir, host.out)
  if (!fs.existsSync(path.join(dir, "package.json")))
    return { ...demo, missing: `${demo.dir} does not exist yet` }
  if (!fs.existsSync(path.join(dir, "node_modules")))
    return { ...demo, missing: `cd ${demo.dir} && npm ci && npm run build` }
  if (
    !fs.existsSync(path.join(out, host.home)) ||
    !fs.existsSync(path.join(out, host.tour))
  )
    return { ...demo, missing: `cd ${demo.dir} && npm run build` }
  return { ...demo, host, out }
}
