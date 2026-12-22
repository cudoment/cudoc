/**
 * `localLinks` on the embed plugin: a relative link to a collected document
 * becomes its route, and a relative image an import, as `@next/mdx` leaves
 * both as written. Content an embed splices in already carries the page's
 * addresses, so only its images are found again.
 */

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { compile } from "@mdx-js/mdx"
import { Parser } from "acorn"
import remarkGfm from "remark-gfm"
import { buildDocuments } from "@cudoment/cudoc/node/library"
import { prepareEmbeds } from "@cudoment/cudoc/node/prepare-embeds"
import cudocPrepare from "../src/prepare.js"
import embed from "../src/embed.js"

let root: string
let outDir: string
const docs = () => path.join(root, "docs")

const write = (name: string, value: string | Buffer) => {
  const file = path.join(root, name)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, value)
}

const START = [
  "# Start",
  "",
  "[Limits](../reference/limits.md#limits)",
  "[Query](../reference/limits.md?tab=1#limits)",
  "[Itself](start.md)",
  "[Home](../index.md)",
  "[Spaced](../reference/two%20words.md)",
  "[External](https://example.com/reference/limits.md)",
  "[Rooted](/reference/limits.md)",
  "[Fragment](#start)",
  "[Missing](missing.md)",
  "[Climbing](../../outside.md)",
  "[Asset](../assets/flow.png)",
  "[Shared][rules]",
  "",
  "[rules]: ../reference/limits.md#retry",
  "",
  '![Flow](../assets/flow.png "Request flow")',
  "![Again](../assets/flow.png)",
  "![Versioned](../assets/flow.png?v=2)",
  "![Remote](https://example.com/flow.png)",
  "![Gone](./gone.png)",
  "![Logo][logo]",
  "",
  "[logo]: ../assets/logo.svg",
  "",
  "```md",
  "[Kept](../reference/limits.md)",
  "```",
  "",
].join("\n")

beforeAll(async () => {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-local-links-")),
  )
  outDir = path.join(root, ".cudoc/documents")
  write("docs/guide/start.md", START)
  write(
    "docs/reference/limits.md",
    "# Limits\n\n## Limits (#limits)\n\nRead [the start](../guide/start.md#start) first.\n\n![Flow](../assets/flow.png)\n\n## Retry (#retry)\n\nWait.\n",
  )
  write("docs/reference/two words.md", "# Two words\n")
  write(
    "docs/index.md",
    "# Home\n\n```cudoc-embed\nsources: [reference/limits.md#limits]\n```\n",
  )
  write("docs/assets/flow.png", Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  write("docs/assets/logo.svg", "<svg xmlns='http://www.w3.org/2000/svg'/>")
  const cwd = process.cwd()
  process.chdir(root)
  try {
    await prepareEmbeds(
      buildDocuments({
        sourceRoot: "docs",
        outDir,
        host: "next",
        routeBase: "/handbook",
        routeSuffix: "/",
      }),
      outDir,
    )
  } finally {
    process.chdir(cwd)
  }
})

afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

const compilePage = async (
  name: string,
  options: Record<string, unknown> = {},
) =>
  String(
    await compile(
      {
        value: fs.readFileSync(path.join(docs(), name), "utf8"),
        path: path.join(docs(), name),
      },
      {
        format: "md",
        remarkPlugins: [
          remarkGfm,
          [cudocPrepare, { host: "next" }],
          [embed, { sourceRoot: docs(), outDir, localLinks: true, ...options }],
        ],
      },
    ),
  )

describe("localLinks", () => {
  /**
   * Compiles `name` with a freshly loaded embed plugin, its warning not yet
   * given, and returns what it warned.
   */
  const warnings = async (name: string, suffix: string, times = 1) => {
    vi.resetModules()
    const fresh = (await import("../src/embed.js")).default
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    try {
      for (let i = 0; i < times; i++)
        await compile(
          {
            value: fs.readFileSync(path.join(docs(), name), "utf8") + suffix,
            path: path.join(docs(), name),
          },
          {
            format: "md",
            remarkPlugins: [
              remarkGfm,
              [cudocPrepare, { host: "next" }],
              [fresh, { sourceRoot: docs(), outDir, localLinks: true }],
            ],
          },
        )
      return warn.mock.calls.map((call) => String(call[0]))
    } finally {
      warn.mockRestore()
    }
  }

  it("warns once when it rewrites a page the library loader did not mark", async () => {
    const given = await warnings("guide/start.md", "", 2)
    expect(given).toHaveLength(1)
    expect(given[0]).toContain("libraryLoader(outDir, { localLinks: true })")
    // The page, from the working directory.
    expect(given[0]).toContain(
      ` on ${path.relative(process.cwd(), path.join(docs(), "guide/start.md"))}, `,
    )
  })

  it("does not warn for a page the library loader marked", async () => {
    expect(
      await warnings("guide/start.md", "\n\n[cudoc-library]: #0123abcd\n"),
    ).toEqual([])
  })

  it("points a relative link to a collected document at its route, keeping the query and fragment", async () => {
    const code = await compilePage("guide/start.md")
    expect(code).toContain('href: "/handbook/reference/limits/#limits"')
    expect(code).toContain('href: "/handbook/reference/limits/?tab=1#limits"')
    expect(code).toContain('href: "/handbook/guide/start/"')
    expect(code).toContain('href: "/handbook/"')
    expect(code).toContain('href: "/handbook/reference/two%20words/"')
    expect(code).toContain('href: "/handbook/reference/limits/#retry"')
  })

  it("leaves external, rooted, fragment, missing, climbing and non-document links as written", async () => {
    const code = await compilePage("guide/start.md")
    for (const href of [
      "https://example.com/reference/limits.md",
      "/reference/limits.md",
      "#start",
      "missing.md",
      "../../outside.md",
      "../assets/flow.png",
    ])
      expect(code).toContain(`href: "${href}"`)
    // A link in a code block is text.
    expect(code).toContain("[Kept](../reference/limits.md)")
  })

  it("imports each local image once and draws it from the import", async () => {
    const code = await compilePage("guide/start.md")
    expect(code).toContain('import _cudocImage0 from "../assets/flow.png"')
    expect(code).toContain('import _cudocImage1 from "../assets/logo.svg"')
    expect(code.match(/from "\.\.\/assets\/flow\.png"/g)).toHaveLength(1)
    expect(code).toContain(
      'src: typeof _cudocImage0 === "string" ? _cudocImage0 : _cudocImage0.src',
    )
    expect(code).toContain('title: "Request flow"')
    expect(code).toContain('alt: "Logo"')
    // Drawn through the page's components, as a Markdown image is.
    expect(code).toContain("_components.img")
    expect(code).toContain('src: "https://example.com/flow.png"')
    expect(code).toContain('src: "./gone.png"')
    // An import has no query, so a versioned address stays as written.
    expect(code).toContain('src: "../assets/flow.png?v=2"')
  })

  it("keeps an embedded section's links and finds its image from the embedding page", async () => {
    const code = await compilePage("index.md")
    // The resolver wrote the link for this page already: the route the
    // collection gave it, not rewritten a second time.
    expect(code).toContain('href: "/handbook/guide/start/#start"')
    expect(code).toContain('import _cudocImage0 from "./assets/flow.png"')
    expect(code).not.toContain('"/assets/flow.png"')
  })

  it("names an image import apart from every binding the page's own module code declares", async () => {
    const value = [
      'export const _cudocImage0 = "my exported data"',
      'import _cudocImage1, { a as _cudocImage2 } from "./data.js"',
      "export function _cudocImage3() {}",
      "export class _cudocImage4 {}",
      "export const { _cudocImage5, list: [_cudocImage6] } = {}",
      "",
      "# Page",
      "",
      "![Flow](../assets/flow.png)",
      "![Logo](../assets/logo.svg)",
      "",
    ].join("\n")
    const code = String(
      await compile(
        { value, path: path.join(docs(), "guide/module.mdx") },
        {
          remarkPlugins: [
            [embed, { sourceRoot: docs(), outDir, localLinks: true }],
          ],
        },
      ),
    )
    expect(code).toContain('import _cudocImage7 from "../assets/flow.png"')
    expect(code).toContain('import _cudocImage8 from "../assets/logo.svg"')
    // The module the bundler reads declares each name once.
    expect(() =>
      Parser.parse(code, { ecmaVersion: "latest", sourceType: "module" }),
    ).not.toThrow()
  })

  it("names an embedded image's import apart from the page's own bindings too", async () => {
    // The page as collected embeds a section with an image; compiled here
    // with a binding of its own, the snapshot read from the file.
    const value = `export const _cudocImage0 = 1\n\n${fs.readFileSync(path.join(docs(), "index.md"), "utf8")}`
    const code = String(
      await compile(
        { value, path: path.join(docs(), "index.md") },
        {
          format: "mdx",
          remarkPlugins: [
            [
              embed,
              {
                sourceRoot: docs(),
                outDir,
                localLinks: true,
                sourceFromFile: true,
              },
            ],
          ],
        },
      ),
    )
    expect(code).toMatch(
      /import _cudocImage[1-9]\d* from "\.\/assets\/flow\.png"/,
    )
    expect(() =>
      Parser.parse(code, { ecmaVersion: "latest", sourceType: "module" }),
    ).not.toThrow()
  })

  it("is off by default", async () => {
    const code = String(
      await compile(
        {
          value: START,
          path: path.join(docs(), "guide/start.md"),
        },
        {
          format: "md",
          remarkPlugins: [[embed, { sourceRoot: docs(), outDir }]],
        },
      ),
    )
    expect(code).toContain('href: "../reference/limits.md#limits"')
    expect(code).not.toContain("_cudocImage")
  })

  it("refuses a value that is not a boolean, and a library that was never collected", async () => {
    await expect(
      compilePage("guide/start.md", { localLinks: "yes" }),
    ).rejects.toThrow("localLinks must be a boolean")
    await expect(
      compilePage("guide/start.md", { outDir: path.join(root, "nowhere") }),
    ).rejects.toThrow(/pages\.json does not exist/)
  })
})
