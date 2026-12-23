/**
 * What the shell says around a page: the footer's text, links and date, links
 * to the site's own documents, and the header's slot.
 */

import { describe, it, expect, afterEach } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { parse } from "node-html-parser"
import { buildExport, buildSite, type SiteOptions } from "../src/index.js"

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0))
    fs.rmSync(root, { recursive: true, force: true })
})

const FILES = {
  "index.md": "# Home\n\nHi\n",
  "index.ko.md": "# 홈\n\n안녕\n",
  "guide/start.md": "# Start\n\nGo\n",
  "guide/start.ko.md": "# 시작\n\n가기\n",
  "notes/메모장.md": "# Memo\n\nNote\n",
}
const LOCALES = { en: "English", ko: "한국어" }

function project(files: Record<string, string> = FILES) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-shell-"))
  roots.push(root)
  const sourceRoot = path.join(root, "docs")
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(sourceRoot, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
  const outDir = path.join(root, "site")
  return {
    outDir,
    sourceRoot,
    build: (options: Partial<SiteOptions> = {}) =>
      buildSite({ sourceRoot, outDir, title: "T & Co", ...options }),
    read: (file: string) => fs.readFileSync(path.join(outDir, file), "utf8"),
    page: (file: string) =>
      parse(fs.readFileSync(path.join(outDir, file), "utf8")),
    /** The footer element as written, or undefined. */
    footer: (file: string) =>
      fs
        .readFileSync(path.join(outDir, file), "utf8")
        .match(/<footer[^]*?<\/footer>/)?.[0],
  }
}

/** The `[text, href]` of each link under a selector; a removed link has no href. */
const links = (
  page: ReturnType<typeof parse>,
  selector: string,
): (string | undefined)[][] =>
  page
    .querySelectorAll(`${selector} > a, ${selector} > span`)
    .map((node) => [node.text, node.getAttribute("href")])

describe("without the options", () => {
  it("writes the header and the footer 1.9.0 wrote", () => {
    const p = project()
    const link = { title: "GitHub", url: "https://github.com/o/r" }
    p.build({ header: { links: [link] } })
    expect(p.footer("guide/start.html")).toBe("<footer>T &#x26; Co</footer>")
    expect(p.read("guide/start.html")).toContain(
      '<a href="../index.html">T &#x26; Co</a><div class="header-end"><nav class="header-links"><a href="https://github.com/o/r">GitHub</a></nav></div></header>',
    )
    p.build()
    expect(p.read("index.html")).toContain(
      '<a href="index.html">T &#x26; Co</a></header>',
    )
    p.build({ mode: "standalone", header: { links: [link] } })
    expect(p.footer("guide/start.html")).toBe("<footer>T &#x26; Co</footer>")
  })
})

describe("a list of links left empty", () => {
  it("is no link, as a YAML configuration writes one", () => {
    const p = project()
    p.build({
      header: { links: null as never },
      footer: { text: "Foot", links: null as never },
    })
    expect(p.read("index.html")).not.toContain("header-links")
    expect(p.footer("index.html")).toBe(
      '<footer class="cudoc-footer"><span class="cudoc-footer-text">Foot</span></footer>',
    )
  })
})

describe("footer", () => {
  it("is left out of every page when false, dates included", () => {
    const p = project({ ...FILES, "index.ko.md": "" })
    fs.rmSync(path.join(p.sourceRoot, "index.ko.md"))
    let asked = 0
    const lastUpdated = () => {
      asked++
      return "2026-01-02"
    }
    p.build({ footer: false, lastUpdated, locales: LOCALES })
    for (const file of ["index.html", "guide/start.html", "index.ko.html"])
      expect(p.read(file), file).not.toContain("<footer")
    p.build({ footer: false, lastUpdated, mode: "standalone" })
    expect(p.read("index.html")).not.toContain("<footer")
    expect(asked).toBe(0)
  })

  it("says its text in the page's language on pages, landing pages and single pages", () => {
    const { "index.ko.md": _, ...files } = FILES
    const p = project(files)
    const footer = { text: { en: "© Us & co", ko: "© 우리" } }
    p.build({ footer, locales: LOCALES })
    const english =
      '<footer class="cudoc-footer"><span class="cudoc-footer-text">© Us &#x26; co</span></footer>'
    const korean =
      '<footer class="cudoc-footer"><span class="cudoc-footer-text">© 우리</span></footer>'
    expect(p.footer("guide/start.html")).toBe(english)
    expect(p.footer("guide/start.ko.html")).toBe(korean)
    // No Korean home: the page is the generated landing page.
    expect(p.read("index.ko.html")).toContain('class="landing"')
    expect(p.footer("index.ko.html")).toBe(korean)
    p.build({ footer, locales: LOCALES, mode: "standalone" })
    expect(p.footer("guide/start.ko.html")).toBe(korean)
    p.build({ footer, locales: LOCALES, mode: "annotate" })
    expect(p.footer("guide/start.html")).toBe(english)
  })

  it("leaves out what it is not given, and the element when that is all", () => {
    const p = project()
    p.build({ footer: { links: [{ title: "X", url: "https://x.example/" }] } })
    expect(p.footer("index.html")).toBe(
      '<footer class="cudoc-footer"><span class="cudoc-footer-links"><a href="https://x.example/">X</a></span></footer>',
    )
    p.build({ footer: {} })
    expect(p.read("index.html")).not.toContain("<footer")
  })
})

describe("links to the site's documents", () => {
  const list = [
    { title: { en: "Start", ko: "시작" }, doc: "guide/start.md" },
    { title: "Memo", doc: "notes/메모장.md" },
    { title: "Out", url: "https://out.example/" },
  ]
  const options = {
    header: { links: list },
    footer: { links: list },
    locales: LOCALES,
  }

  it("are relative to each page, in its language when it is translated", () => {
    const p = project()
    p.build(options)
    for (const selector of [".header-links", ".cudoc-footer-links"]) {
      expect(links(p.page("index.html"), selector)).toEqual([
        ["Start", "guide/start.html"],
        ["Memo", "notes/메모장.html"],
        ["Out", "https://out.example/"],
      ])
      expect(links(p.page("guide/start.ko.html"), selector)).toEqual([
        ["시작", "start.ko.html"],
        // Not translated: the default language's document.
        ["Memo", "../notes/메모장.html"],
        ["Out", "https://out.example/"],
      ])
    }
  })

  it("are written on a generated landing page, and name a home by its file", () => {
    const { "index.ko.md": _, ...files } = FILES
    const p = project(files)
    p.build({
      header: { links: [{ title: "Start", doc: "guide/start.md" }] },
      footer: { links: [{ title: "Home", doc: "index.md" }] },
      locales: LOCALES,
    })
    const landing = p.page("index.ko.html")
    expect(links(landing, ".header-links")).toEqual([
      ["Start", "guide/start.ko.html"],
    ])
    expect(links(landing, ".cudoc-footer-links")).toEqual([
      ["Home", "index.html"],
    ])
  })

  it("take a translation's own file name as the document it translates", () => {
    const p = project()
    p.build({
      footer: { links: [{ title: "Start", doc: "guide/start.ko.md" }] },
      locales: LOCALES,
    })
    expect(links(p.page("index.html"), ".cudoc-footer-links")).toEqual([
      ["Start", "guide/start.html"],
    ])
  })

  it("reach a document the navigation only hides", () => {
    const p = project()
    p.build({
      header: { links: [{ title: "Start", doc: "guide/start.md" }] },
      navigation: { items: ["index.md"], hidden: ["guide/start.md"] },
      locales: LOCALES,
    })
    expect(links(p.page("index.ko.html"), ".header-links")).toEqual([
      ["Start", "guide/start.ko.html"],
    ])
  })

  it("follow the roots' bases and a reused library as the navigation does", () => {
    const p = project()
    const libraryDir = path.join(path.dirname(p.outDir), "library")
    const options = {
      sourceRoot: undefined,
      roots: [{ dir: p.sourceRoot, base: "manual" }],
      home: "manual/index.md",
      footer: { links: [{ title: "Start", doc: "manual/guide/start.md" }] },
      lastUpdated: ({ source }: { source: string }) =>
        source.startsWith("manual/") ? "2026-02-28" : undefined,
      locales: LOCALES,
    }
    const check = () => {
      expect(links(p.page("index.html"), ".cudoc-footer-links")).toEqual([
        ["Start", "manual/guide/start.html"],
      ])
      expect(
        links(p.page("manual/notes/메모장.html"), ".cudoc-footer-links"),
      ).toEqual([["Start", "../guide/start.html"]])
      expect(p.footer("index.html")).toContain('datetime="2026-02-28"')
    }
    p.build({ ...options, libraryDir })
    check()
    p.build({ ...options, library: libraryDir })
    check()
  })

  it("follow the link policy", () => {
    const p = project()
    p.build({ ...options, links: "host", hostUrl: "https://h.example/base/" })
    expect(links(p.page("guide/start.html"), ".header-links")).toEqual([
      ["Start", "https://h.example/base/guide/start"],
      ["Memo", expect.stringMatching(/^https:\/\/h\.example\/base\/notes\//)],
      ["Out", "https://out.example/"],
    ])
    p.build({ ...options, links: "none" })
    for (const selector of [".header-links", ".cudoc-footer-links"])
      expect(links(p.page("index.html"), selector)).toEqual([
        ["Start", undefined],
        ["Memo", undefined],
        ["Out", undefined],
      ])
  })

  it("stay off a single page, which needs nothing beside it, unless they name the host", () => {
    const p = project()
    const single = {
      ...options,
      mode: "standalone" as const,
      documents: ["index.md"],
      strict: true,
    }
    expect(p.build(single).dependencies).toEqual([])
    for (const selector of [".header-links", ".cudoc-footer-links"])
      expect(links(p.page("index.html"), selector)).toEqual([
        ["Out", "https://out.example/"],
      ])
    const result = p.build({
      ...single,
      links: "host",
      hostUrl: "https://h.example/",
    })
    expect(result.dependencies).toEqual([])
    expect(links(p.page("index.html"), ".header-links")[0]).toEqual([
      "Start",
      "https://h.example/guide/start",
    ])
  })

  it.each<[string, Partial<SiteOptions>, RegExp]>([
    [
      "a document that is not there",
      { header: { links: [{ title: "X", doc: "nowhere.md" }] } },
      /header\.links\[0\]\.doc: no document nowhere\.md/,
    ],
    [
      "a private document, under the host policy too",
      {
        footer: {
          links: [
            { title: "Y", url: "https://y.example/" },
            { title: "X", doc: "guide/start.md" },
          ],
        },
        private: ["guide/start.md"],
        links: "host",
        hostUrl: "https://h.example/",
      },
      /footer\.links\[1\]\.doc: guide\/start\.md is private/,
    ],
    [
      "a translation that is not there",
      {
        header: { links: [{ title: "X", doc: "notes/메모장.ko.md" }] },
        locales: LOCALES,
      },
      /header\.links\[0\]\.doc: no document notes\/메모장\.ko\.md/,
    ],
    [
      "a private translation of a public document",
      {
        header: { links: [{ title: "X", doc: "guide/start.ko.md" }] },
        private: ["guide/start.ko.md"],
        locales: LOCALES,
      },
      /header\.links\[0\]\.doc: guide\/start\.ko\.md is private/,
    ],
    [
      "a public translation of a private document",
      {
        header: { links: [{ title: "X", doc: "guide/start.ko.md" }] },
        private: ["guide/start.md"],
        locales: LOCALES,
      },
      /header\.links\[0\]\.doc: guide\/start\.md is private/,
    ],
    [
      "a document the navigation leaves out",
      {
        header: { links: [{ title: "X", doc: "guide/start.md" }] },
        navigation: ["index.md"],
      },
      /header\.links\[0\]\.doc: the site does not publish guide\/start\.md/,
    ],
    [
      "a document without a default-language version",
      {
        header: { links: [{ title: "X", doc: "only.ko.md" }] },
        locales: LOCALES,
      },
      /header\.links\[0\]\.doc: only\.ko\.md has no en version/,
    ],
  ])("refuse %s and write nothing", (_, options, message) => {
    const p = project({ ...FILES, "only.ko.md": "# 한국어만\n" })
    expect(() => p.build(options)).toThrow(message)
    expect(fs.existsSync(p.outDir)).toBe(false)
  })
})

describe("lastUpdated", () => {
  it("dates each page in its language and leaves a page without a date undated", () => {
    const { "index.ko.md": _, ...files } = FILES
    const p = project(files)
    const asked: { id: string; source: string }[] = []
    p.build({
      locales: LOCALES,
      lastUpdated: (document) => {
        asked.push(document)
        return document.id === "index" ? undefined : "2026-02-28"
      },
    })
    expect(p.footer("guide/start.html")).toBe(
      '<footer class="cudoc-footer"><span class="cudoc-footer-text">T &#x26; Co</span> <span class="cudoc-footer-updated">Last updated <time datetime="2026-02-28">2026-02-28</time></span></footer>',
    )
    expect(p.page("guide/start.ko.html").querySelector("footer")!.text).toBe(
      "T & Co 마지막 수정 2026-02-28",
    )
    for (const file of ["index.html", "index.ko.html"])
      expect(p.footer(file), file).toBe(
        '<footer class="cudoc-footer"><span class="cudoc-footer-text">T &#x26; Co</span></footer>',
      )
    // Once per document, never for the generated landing page.
    expect(asked.map(({ id }) => id).sort()).toEqual([
      "guide/start",
      "guide/start.ko",
      "index",
      "notes/메모장",
    ])
    expect(asked).toContainEqual({
      id: "notes/메모장",
      source: "notes/메모장.md",
    })
  })

  it("writes the date where the language's words put it", () => {
    const p = project()
    p.build({
      footer: {},
      lastUpdated: () => "2026-02-28",
      locales: {
        en: { label: "English", ui: { lastUpdated: "{date} & later" } },
        ko: "한국어",
      },
    })
    expect(p.footer("index.html")).toBe(
      '<footer class="cudoc-footer"><span class="cudoc-footer-updated"><time datetime="2026-02-28">2026-02-28</time> &#x26; later</span></footer>',
    )
    expect(() =>
      p.build({
        locales: { en: { label: "E", ui: { lastUpdated: "Updated" } } },
      }),
    ).toThrow(/locales\.en\.ui\.lastUpdated needs \{date\} once/)
  })

  it.each([
    ["2026-2-8"],
    ["2026-02-30"],
    ["2026-02-28T00:00:00Z"],
    [""],
    [null],
    [new Date(0)],
  ])("refuses %j as a date", (value) => {
    const p = project()
    expect(() => p.build({ lastUpdated: () => value as never })).toThrow(
      /lastUpdated gave .* for \S+; it returns a date as YYYY-MM-DD/,
    )
    expect(fs.existsSync(p.outDir)).toBe(false)
  })

  it("refuses a promise and anything but a function", () => {
    const p = project()
    expect(() =>
      p.build({ lastUpdated: (async () => "2026-02-28") as never }),
    ).toThrow(/lastUpdated gave a promise for \S+;/)
    expect(() => p.build({ lastUpdated: "git" as never })).toThrow(
      /lastUpdated is a function/,
    )
  })
})

describe("header.slot", () => {
  const SLOT =
    '<span class="cudoc-header-slot" data-cudoc-slot="header-end"></span>'

  it("writes one empty place before the links, with or without them", () => {
    const { "index.ko.md": _, ...files } = FILES
    const p = project(files)
    p.build({ header: { slot: true } })
    expect(p.read("index.html")).toContain(
      `<div class="header-end">${SLOT}</div></header>`,
    )
    p.build({
      header: {
        slot: true,
        links: [{ title: "X", url: "https://x.example/" }],
      },
      locales: LOCALES,
    })
    expect(p.read("index.html")).toContain(
      `<div class="header-end">${SLOT}<nav class="header-links">`,
    )
    expect(p.read("index.ko.html")).toContain(SLOT)
    p.build({ header: { slot: true }, mode: "standalone" })
    expect(p.read("index.html").split(SLOT)).toHaveLength(2)
    p.build({ header: { slot: false } })
    expect(p.read("index.html")).not.toContain("data-cudoc-slot")
  })
})

describe("wrong values", () => {
  it.each<[unknown, RegExp]>([
    [{ footer: true }, /footer is false or \{ text, links \}/],
    [{ footer: "Text" }, /footer is false or \{ text, links \}/],
    [{ footer: { text: "" } }, /footer is false or \{ text, links \}/],
    [{ footer: { left: "x" } }, /footer is false or \{ text, links \}/],
    [{ footer: { text: { en: "x" } } }, /footer\.text: a title per language/],
    [
      { footer: { links: [{ title: "x" }] } },
      /footer\.links is a list of \{ title, url \}/,
    ],
    [
      {
        header: {
          links: [{ title: "x", url: "https://x.example/", doc: "index.md" }],
        },
      },
      /header\.links is a list of \{ title, url \}/,
    ],
    [
      { header: { links: [{ title: "x", doc: "index" }] } },
      /header\.links is a list of \{ title, url \}/,
    ],
    [{ header: { slot: "yes" } }, /header\.slot must be true or false/],
    [{ header: { place: true } }, /header is \{ links, slot \}/],
  ])("refuses %j", (options, message) => {
    const p = project()
    expect(() => p.build(options as Partial<SiteOptions>)).toThrow(message)
  })
})

it("reaches the site through buildExport, and not the print HTML", async () => {
  const p = project()
  await buildExport({
    sourceRoot: p.sourceRoot,
    outDir: p.outDir,
    formats: ["html"],
    footer: { text: "Foot" },
    lastUpdated: () => "2026-02-28",
    header: { slot: true },
  })
  expect(p.read("index.html")).toContain("cudoc-footer-updated")
  const prints = fs
    .readdirSync(p.outDir)
    .filter((file) => file.endsWith(".print.html"))
  expect(prints).not.toEqual([])
  for (const file of prints) expect(p.read(file)).not.toContain("Foot")
})
