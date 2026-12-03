/**
 * What cudoc's plugins change in how Docusaurus itself reads a page.
 *
 * Each case runs the installed Docusaurus twice, alone and with cudoc
 * registered as the guide registers it, and requires the two to agree
 * wherever cudoc adds nothing: ordinary text must parse the same, and the
 * title and description Docusaurus reads from the file must be the ones the
 * page shows.
 */

import path from "node:path"
import { createRequire } from "node:module"
import { describe, it, expect, beforeAll } from "vitest"
import type { Root } from "mdast"
import type { Plugin } from "unified"
import { nodeText, type DocumentNode } from "@cudoment/cudoc/document"
import { cudocParseFrontMatter, cudocRemarkPlugins } from "cudoc-docusaurus"
import { HOST_CASES, OPTIONS, ROOT } from "./hosts.js"

const SITE = path.join(ROOT, "examples/docusaurus")
const host = HOST_CASES.find((h) => h.name === "docusaurus")!

type Processor = {
  process(input: {
    content: string
    filePath: string
    frontMatter: Record<string, unknown>
    compilerName: "server"
  }): Promise<{ content: string; data: { contentTitle?: string } }>
}
type ParseMarkdownFile = (params: {
  filePath: string
  fileContent: string
  parseFrontMatter: unknown
}) => Promise<{ contentTitle?: string; excerpt?: string }>

/** The tree after every remark plugin, Docusaurus's own included. */
const remarkTree = (): { plugin: Plugin<[], Root>; read: () => Root } => {
  let tree: Root | undefined
  return {
    plugin: () => (value) => {
      tree = structuredClone(value)
    },
    read: () => tree!,
  }
}

/** Every node type in a tree, so a stray directive shows by name. */
const types = (node: DocumentNode): string[] => [
  node.type,
  ...(node.children ?? []).flatMap(types),
]

const suite = host.compiler ? describe : describe.skip

suite("docusaurus: cudoc leaves the host's own reading alone", () => {
  let createProcessor: (options: object) => Promise<Processor>
  let parseMarkdownFile: ParseMarkdownFile
  let defaultParseFrontMatter: unknown

  beforeAll(() => {
    const require = createRequire(path.join(SITE, "package.json"))
    const {
      createProcessorUncached,
    } = require("@docusaurus/mdx-loader/lib/processor.js")
    createProcessor = createProcessorUncached
    const utils = require("@docusaurus/utils")
    parseMarkdownFile = utils.parseMarkdownFile
    defaultParseFrontMatter = utils.DEFAULT_PARSE_FRONT_MATTER
  })

  /** Compiles a page the way the guide's site does, with or without cudoc. */
  const compile = async (
    source: string,
    format: "md" | "mdx",
    cudoc: boolean,
  ) => {
    const capture = remarkTree()
    const processor = await createProcessor({
      format,
      options: {
        siteDir: SITE,
        staticDirs: [],
        admonitions: true,
        removeContentTitle: false,
        markdownConfig: {
          anchors: { maintainCase: false },
          hooks: {
            onBrokenMarkdownLinks: "throw",
            onBrokenMarkdownImages: "throw",
          },
          mdx1Compat: { comments: true, admonitions: true, headingIds: true },
          emoji: true,
          mermaid: false,
        },
        beforeDefaultRemarkPlugins: cudoc ? cudocRemarkPlugins({}) : [],
        remarkPlugins: [capture.plugin],
      },
    })
    const result = await processor.process({
      content: source,
      filePath: path.join(SITE, `docs/page.${format}`),
      frontMatter: {},
      compilerName: "server",
    })
    return { tree: capture.read(), code: result.content, data: result.data }
  }

  for (const format of ["md", "mdx"] as const)
    for (const source of [
      "Aspect ratio 16:9[the link](https://example.com) here.",
      "Meet at 10:30[the agenda](https://example.com) sharp.",
      "Ratios 4:3 and 21:9 stay text.",
    ])
      it(`parses ${JSON.stringify(source)} in ${format} as Docusaurus alone does`, async () => {
        const alone = await compile(source, format, false)
        const withCudoc = await compile(source, format, true)
        const tree = withCudoc.tree as unknown as DocumentNode
        expect(
          types(tree).filter((type) => type.endsWith("Directive")),
        ).toEqual([])
        expect(types(tree)).toEqual(
          types(alone.tree as unknown as DocumentNode),
        )
        expect(nodeText(tree)).toBe(
          nodeText(alone.tree as unknown as DocumentNode),
        )
        expect(withCudoc.code).not.toContain("_components.div")
      })

  it("collects the same text as the page shows", async () => {
    const compiler = await host.compiler!()
    const { tree } = await compiler(
      "Aspect ratio 16:9[the link](https://example.com) here.",
      {
        id: "page",
        filePath: path.join(SITE, "docs/page.md"),
        options: { format: "md" },
      },
    )
    const paragraph = tree.children[0] as unknown as DocumentNode
    expect(paragraph.children!.map((child) => child.type)).toEqual([
      "text",
      "link",
      "text",
    ])
    expect(nodeText(paragraph)).toBe("Aspect ratio 16:9the link here.")
  })

  it("still reads Docusaurus's own admonitions and directives", async () => {
    const { code } = await compile(
      ":::tip[Before you start]\n\nRead this.\n\n:::",
      "mdx",
      true,
    )
    expect(code).toContain("Before you start")
    expect(code).toContain("_components.admonition")
  })

  const PAGE =
    "# Features (#features) (@New)\n\nThe body paragraph uses SDK (=sdk.version).\n\n## Usage (#use)\n\nMore.\n"

  it("titles and describes the page by what it shows", async () => {
    const parsed = await parseMarkdownFile({
      filePath: "docs/features.md",
      fileContent: PAGE,
      parseFrontMatter: cudocParseFrontMatter(OPTIONS),
    })
    expect(parsed.contentTitle).toBe("Features")
    expect(parsed.excerpt).toBe("The body paragraph uses SDK 2.8.3.")
  })

  it("keeps a marker written inside inline code in the title", async () => {
    const parsed = await parseMarkdownFile({
      filePath: "docs/call.md",
      fileContent: "# Call `f(#x)` (#call)\n\nBody.\n",
      parseFrontMatter: cudocParseFrontMatter(OPTIONS),
    })
    expect(parsed.contentTitle).toBe("Call f(#x)")
  })

  it("reads a link and inline code in a heading as Docusaurus reads them without cudoc", async () => {
    // The heading with cudoc's markers, and the same heading as Docusaurus
    // alone would be given it: only a marker in the heading's own text goes.
    for (const [heading, plain] of [
      [
        "# [Read (#example)](https://example.com)",
        "# [Read (#example)](https://example.com)",
      ],
      ["# Call `a  b` (#call)", "# Call `a  b`"],
    ] as const) {
      const read = (fileContent: string, parseFrontMatter: unknown) =>
        parseMarkdownFile({
          filePath: "docs/page.md",
          fileContent: `${fileContent}\n\nBody.\n`,
          parseFrontMatter,
        })
      const withHook = await read(heading, cudocParseFrontMatter(OPTIONS))
      const alone = await read(plain, defaultParseFrontMatter)
      expect(withHook.contentTitle).toBe(alone.contentTitle)
      expect(withHook.excerpt).toBe(alone.excerpt)
    }
  })

  it("describes a page that opens with an anchored heading by its text", async () => {
    const parsed = await parseMarkdownFile({
      filePath: "docs/reference.md",
      fileContent:
        "---\ntitle: Reference\n---\n\n## Limits (#limits)\n\n```md\n# Kept (#kept)\n```\n",
      parseFrontMatter: cudocParseFrontMatter(OPTIONS),
    })
    expect(parsed.excerpt).toBe("Limits")
  })

  it("leaves the markers to Docusaurus when cudoc does not read them", async () => {
    const parse = (syntax: object) =>
      parseMarkdownFile({
        filePath: "docs/features.md",
        fileContent: PAGE,
        parseFrontMatter: cudocParseFrontMatter({ syntax }),
      })
    expect(
      (await parse({ headingAnchor: "host", badge: "off" })).contentTitle,
    ).toBe("Features (#features) (@New)")
    expect(
      (
        await parseMarkdownFile({
          filePath: "docs/features.md",
          fileContent: PAGE,
          parseFrontMatter: defaultParseFrontMatter,
        })
      ).contentTitle,
    ).toBe("Features (#features) (@New)")
  })

  it("keeps the compiled h1, its contentTitle and the table of contents", async () => {
    const { code, data } = await compile(PAGE, "md", true)
    // Docusaurus reads it from the compiled heading, badge text included,
    // and uses it only to know the page draws its own title.
    expect(data.contentTitle).toMatch(/^Features\b/)
    expect(code).toMatch(/_components\.h1, \{\s*id: "features"/)
    expect(code).toMatch(/"value": "Usage",\s*"id": "use"/)
  })
})

if (!host.compiler)
  it.skip(`docusaurus: host reading needs ${host.unavailable}`, () => {})
