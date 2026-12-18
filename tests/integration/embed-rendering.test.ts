/**
 * A copied section renders as the section it was copied from.
 *
 * The `docs` profile draws callouts and tabs with the site's own
 * components, and pages carry components of their own. A copy is spliced
 * into another page after both pages were normalized, so it is drawn by the
 * same presentation step and the same MDX compile as the original. Here the
 * library is collected with the profile's compiler and both pages are then
 * compiled by MDX with the remark plugins and rendered by React, so what is
 * compared is the HTML a reader gets.
 */

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, it, expect, beforeAll, afterAll } from "vitest"
import { evaluate } from "@mdx-js/mdx"
import * as runtime from "react/jsx-runtime"
import { renderToStaticMarkup } from "react-dom/server"
import remarkGfm from "remark-gfm"
import cudocPrepare from "cudoc-remark"
import cudocEmbed from "cudoc-remark/embed"
import { collectDocuments } from "@cudoment/cudoc/node/watch"
import { checkReferences } from "@cudoment/cudoc/node/check"
import type { Library } from "@cudoment/cudoc/node/library"
import {
  readExpandedDocument,
  type PreparedEmbeds,
} from "@cudoment/cudoc/node/prepare-embeds"
import type { DocumentNode } from "@cudoment/cudoc/document"
import { HOST_CASES, OPTIONS as HOST_OPTIONS, SYNTAX } from "./hosts.js"

const SOURCE = [
  "# Source (#source)",
  "",
  "## Notice (#notice)",
  "",
  '<Infobox type="warning" title="Before you start">',
  "",
  "Keep the key **secret**.",
  "",
  "</Infobox>",
  "",
  "## Install (#install)",
  "",
  "> [!TAB] Shell",
  ">",
  "> ### Shell steps (#shell-steps)",
  ">",
  "> Run `cudoc collect`, then repeat [this step](#shell-steps).",
  "",
  "> [!TAB] Node",
  ">",
  "> ### Node steps (#node-steps)",
  ">",
  "> Call `collectDocuments`.",
  "",
  "## Chart (#chart)",
  "",
  '<Chart points="3" />',
  "",
  "{/* A note for authors, shown to nobody. */}",
  "",
  "Read the chart left to right.",
  "",
].join("\n")

const COPY = [
  "# Copy (#copy)",
  "",
  "```cudoc-embed",
  "sources: [source.mdx#notice, source.mdx#chart]",
  "```",
  "",
  "```cudoc-embed",
  "sources: [source.mdx#shell-steps]",
  "```",
  "",
].join("\n")

/** The site's components, each drawn so its props show in the HTML. */
const components = {
  Infobox: (props: { type: string; title?: string; children?: unknown }) =>
    runtime.jsxs("aside", {
      className: `infobox infobox-${props.type}`,
      children: [
        props.title ? runtime.jsx("strong", { children: props.title }) : null,
        runtime.jsx("div", { children: props.children as never }),
      ],
    }),
  Tabs: (props: { children?: unknown }) =>
    runtime.jsx("div", {
      className: "tabs",
      children: props.children as never,
    }),
  TabsContent: (props: { id: string; label: string; children?: unknown }) =>
    runtime.jsx("section", {
      "data-tab": props.id,
      children: props.children as never,
    }),
  Chart: (props: { points: string }) =>
    runtime.jsx("figure", { "data-points": props.points }),
  // The profile draws a heading's id and badge with its Anchor, at the end
  // of the heading.
  Anchor: (props: { id?: string; headerLevel?: string; badge?: string }) =>
    runtime.jsx("a", {
      id: props.id,
      "data-level": props.headerLevel,
      children: props.badge,
    }),
}

const OPTIONS = { host: "docs" as const, syntax: { ...SYNTAX } }

describe("docs profile: a copied section renders as its original", () => {
  let workspace: string
  let docs: string
  let outDir: string
  let library: Library
  let prepared: PreparedEmbeds

  const render = async (name: string) => {
    const file = path.join(docs, name)
    const module = await evaluate(
      { value: fs.readFileSync(file, "utf8"), path: file },
      {
        ...runtime,
        remarkPlugins: [
          remarkGfm,
          [cudocPrepare, OPTIONS],
          [cudocEmbed, { outDir, sourceRoot: docs }],
        ],
      },
    )
    return renderToStaticMarkup(runtime.jsx(module.default, { components }))
  }

  beforeAll(async () => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-embed-render-"))
    docs = path.join(workspace, "docs")
    outDir = path.join(workspace, "library")
    fs.mkdirSync(docs)
    fs.writeFileSync(path.join(docs, "source.mdx"), SOURCE)
    fs.writeFileSync(path.join(docs, "copy.mdx"), COPY)
    const compile = await HOST_CASES.find((host) => host.name === "docs")!
      .compiler!()
    ;({ library, prepared } = await collectDocuments({
      ...OPTIONS,
      sourceRoot: docs,
      outDir,
      compilerId: "docs-rendering",
      async compiler(text, context) {
        return compile(text, context)
      },
    }))
  })

  afterAll(() => fs.rmSync(workspace, { recursive: true, force: true }))

  it("draws the callout, the tab's content and the component the same way", async () => {
    const original = await render("source.mdx")
    const copy = await render("copy.mdx")
    const between = (html: string, from: string, to?: string) => {
      const start = html.indexOf(from)
      expect(start, from).toBeGreaterThanOrEqual(0)
      const end = to === undefined ? html.length : html.indexOf(to, start)
      expect(end, to).toBeGreaterThan(start)
      return html.slice(start, end)
    }
    // Markup only: the line breaks MDX leaves between blocks differ with
    // where a block stood.
    const tight = (html: string) => html.replace(/>\s+</g, "><").trim()
    const expected = tight(
      between(original, "<h2>Notice", "<h2>Install") +
        between(original, "<h2>Chart") +
        between(original, "<h3>Shell steps", "</section>"),
    )
    // The page's own heading ends where the copies begin. Each copy's ids
    // carry its block's prefix, and so do the links to them.
    const copied = tight(
      copy
        .slice(copy.indexOf("</h1>") + "</h1>".length)
        .replace(/(id="|href="#)embed-\d+-\d+-/g, "$1"),
    )

    expect(copied).toBe(expected)
    expect(original).toContain(
      '<h2>Notice<a id="notice" data-level="h2"></a></h2>',
    )
    // What is compared is the site's drawing, not cudoc's fallback: the
    // callout through Infobox with its written title, the tab's text from
    // its TabsContent, the component, and no trace of the comment.
    expect(expected).toContain(
      '<aside class="infobox infobox-warning"><strong>Before you start</strong><div><p>Keep the key <strong>secret</strong>.</p></div></aside>',
    )
    expect(expected).not.toContain("cudoc-callout")
    expect(original).toContain('<section data-tab="shell">')
    expect(expected).toContain('<figure data-points="3"></figure>')
    expect(expected).toContain('<a href="#shell-steps">this step</a>')
    expect(copy).toMatch(/href="#embed-\d+-\d+-shell-steps"/)
    expect(expected).not.toContain("A note for authors")
  })

  it("allows the copy when its components are on the list, and refuses it when not", () => {
    const allowed = checkReferences(
      library,
      { embedComponents: ["Infobox", "Chart"], embedTabs: "single" },
      prepared,
    )
    expect(
      allowed.issues.filter((issue) => issue.severity === "error"),
    ).toEqual([])
    // A comment is no component, so only the chart is named.
    for (const issue of allowed.issues)
      expect(issue.message).not.toContain("mdxFlowExpression")
    const refused = checkReferences(library, { embedComponents: [] }, prepared)
    expect(
      refused.issues
        .filter((issue) => issue.code === "disallowed-embed-component")
        .map((issue) => [issue.documentId, issue.reference]),
    ).toEqual([["copy", "source.mdx#chart"]])
  })
})

/** Each MDX host's own compiler, for what a copied component's addresses become. */
for (const host of HOST_CASES.filter((entry) => entry.format === "mdx")) {
  const suite = host.compiler ? describe : describe.skip
  suite(`${host.name}: a copied component's addresses`, () => {
    let workspace: string
    let outDir: string

    beforeAll(async () => {
      workspace = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-embed-urls-"))
      const docs = path.join(workspace, "docs")
      outDir = path.join(workspace, "library")
      const files: Record<string, string> = {
        "guides/setup/source.mdx": [
          "# Source (#source)",
          "",
          "## Part (#part)",
          "",
          '<Button href="../next.md">Next</Button>',
          "",
          '<Figure src="./pic.png" caption="Picture" />',
          "",
        ].join("\n"),
        "guides/next.md": "# Next (#next)\n",
        "page.md":
          "# Page (#page)\n\n```cudoc-embed\nsources: [guides/setup/source.mdx#part]\n```\n",
        "guides/setup/pic.png": "png",
      }
      for (const [name, content] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(docs, name)), { recursive: true })
        fs.writeFileSync(path.join(docs, name), content)
      }
      const compile = await host.compiler!()
      await collectDocuments({
        ...HOST_OPTIONS,
        host: host.host,
        sourceRoot: docs,
        outDir,
        compilerId: `${host.name}-urls`,
        async compiler(text, context) {
          return compile(text, context)
        },
      })
    }, 120_000)

    afterAll(() => fs.rmSync(workspace, { recursive: true, force: true }))

    it("moves them with the copy, in the prepared block", () => {
      const attributes = new Map<string, unknown>()
      const walk = (node: DocumentNode) => {
        if (node.type.startsWith("mdxJsx"))
          for (const attribute of node.attributes as {
            name: string
            value: unknown
          }[])
            attributes.set(`${node.name}.${attribute.name}`, attribute.value)
        node.children?.forEach(walk)
      }
      walk(readExpandedDocument(outDir, "page") as unknown as DocumentNode)
      expect(attributes.get("Button.href")).toBe("/guides/next")
      expect(attributes.get("Figure.src")).toBe("/guides/setup/pic.png")
      expect(attributes.get("Figure.caption")).toBe("Picture")
    })
  })
}

it("renders an extracted table inside a Docs tab like a hand-written table", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-table-render-"))
  try {
    const sourceRoot = path.join(root, "docs")
    const outDir = path.join(root, "lib")
    const dir = path.join(sourceRoot, "docs/ko/api")
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, "common.mdx")
    fs.writeFileSync(
      path.join(dir, "rest.mdx"),
      "# REST\n\n## Login (#login)\n\n### Basics (#basic)\n\n**Send** `GET` [here](#login).",
    )
    const value = [
      "| API | Description |",
      "| --- | --- |",
      "| [Login](./rest#login) | **Send** `GET` [here](./rest#login). |",
      "",
      "<Tabs>",
      '  <TabsContent id="api" label="API">',
      "",
      "~~~cudoc-embed",
      "sources: [/docs/ko/api/rest]",
      "select: {depth: 3}",
      "render:",
      "  type: table",
      "  columns:",
      "    - {header: API, value: parent, link: parent}",
      "    - {header: Description, value: {extractor: description}}",
      "~~~",
      "",
      "  </TabsContent>",
      "</Tabs>",
    ].join("\n")
    fs.writeFileSync(file, value)
    const compiler = await HOST_CASES.find((h) => h.name === "docs")!
      .compiler!()
    await collectDocuments({
      ...OPTIONS,
      sourceRoot,
      outDir,
      compilerId: "docs-table",
      async compiler(text, context) {
        return compiler(text, context)
      },
      embedLinks: "relative",
      extractors: {
        description: {
          version: "1",
          extract(row) {
            const p = row.section.tree.children.find(
              (n) => n.type === "paragraph",
            )
            return p ? { text: "Send GET here.", nodes: p.children } : undefined
          },
        },
      },
    })
    const module = await evaluate(
      { value, path: file },
      {
        ...runtime,
        remarkPlugins: [
          remarkGfm,
          [cudocPrepare, OPTIONS],
          [cudocEmbed, { sourceRoot, outDir }],
        ],
      },
    )
    const html = renderToStaticMarkup(
      runtime.jsx(module.default, { components }),
    ).replace(/>\s*\n\s*</g, "><")
    const tables = html.match(/<table>.*?<\/table>/gs)
    expect(tables).toHaveLength(2)
    expect(tables![0]).toContain("<strong>Send</strong> <code>GET</code>")
    expect(tables![0]).toContain('href="./rest#login"')
    expect(tables![1]).toBe(tables![0])
    expect(html).toContain(
      '<section data-tab="api">' + tables![1] + "</section>",
    )
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
