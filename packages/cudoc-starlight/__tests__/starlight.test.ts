/**
 * The Starlight integration and the collector's compiler, run on Astro's own
 * `unified()` processor: the site's paths are read from Astro's root, and
 * the collector takes the Markdown options that change what it keeps.
 */

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { unified } from "@astrojs/markdown-remark"
import { buildDocumentsAsync } from "@cudoment/cudoc/node/library"
import { prepareEmbeds } from "@cudoment/cudoc/node/prepare-embeds"
import cudocStarlight, { createStarlightCompiler } from "../src/index.js"

let site: string
const docs = () => path.join(site, "src/content/docs")

const write = (name: string, value: string) => {
  const file = path.join(site, name)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, value)
}

const PAGE = "# Page\n\n```cudoc-embed\nsources: [leaf.md]\n```\n"

beforeAll(async () => {
  site = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-starlight-")),
  )
  write("src/content/docs/leaf.md", "# Leaf (#leaf)\n\nLEAF_BODY\n")
  write("src/content/docs/page.md", PAGE)
  write(`src/content/docs/${"가이드".normalize("NFD")}.md`, "# Guide\n")
  const outDir = path.join(site, ".cudoc/documents")
  await prepareEmbeds(
    await buildDocumentsAsync({
      sourceRoot: docs(),
      outDir,
      host: "starlight",
      compilerId: "starlight-test",
      compiler: createStarlightCompiler(),
    }),
    outDir,
  )
})

afterAll(() => fs.rmSync(site, { recursive: true, force: true }))

describe("the integration", () => {
  it("finds the library and the collection from Astro's root, wherever Astro runs", async () => {
    // The test runs in the repository, not in the site.
    expect(process.cwd()).not.toBe(site)
    const processor = unified()
    cudocStarlight().hooks["astro:config:setup"]({
      config: { root: pathToFileURL(`${site}/`), markdown: { processor } },
      addWatchFile: () => {},
    })
    const renderer = await processor.createRenderer({ syntaxHighlight: false })
    const page = path.join(docs(), "page.md")
    const result = (await renderer.render(PAGE, {
      fileURL: pathToFileURL(page),
      frontmatter: {},
    })) as { code: string }
    expect(result.code).toContain("LEAF_BODY")
    // A name typed composed finds the file the disk keeps decomposed.
    const linked = (await renderer.render("[g](./가이드.md)\n", {
      fileURL: pathToFileURL(page),
      frontmatter: {},
    })) as { code: string }
    expect(linked.code).not.toContain(".md")
  })
})

describe("createStarlightCompiler", () => {
  const SOURCE = '# Text\n\n~~strike~~ with "quoted" -- text.\n'
  const collected = async (options = {}) =>
    JSON.stringify(
      await createStarlightCompiler(options)(SOURCE, {
        documentId: "text",
        filePath: path.join(docs(), "text.md"),
        options: { format: "md" },
      } as unknown as Parameters<
        ReturnType<typeof createStarlightCompiler>
      >[1]),
    )

  it("names a heading by the words a directive ends up as", async () => {
    // A site plugin that runs after cudoc draws `:kbd[Esc]` as its label.
    const compiled = await createStarlightCompiler()(
      '# T\n\n## Styling :hover\n\n## Press :kbd[Esc] twice\n\n## New :badge[x]{variant="tip"}\n',
      {
        documentId: "text",
        filePath: path.join(docs(), "text.md"),
        options: { format: "md" },
      } as unknown as Parameters<ReturnType<typeof createStarlightCompiler>>[1],
    )
    expect(
      compiled.tree.children.map(
        (node) =>
          (node.data as { hProperties?: { id?: string } } | undefined)
            ?.hProperties?.id,
      ),
    ).toEqual(["t", "styling-hover", "press-esc-twice", "new-x"])
  })

  it("collects as the site's unified() renders with gfm and smartypants off", async () => {
    const plain = await collected({ gfm: false, smartypants: false })
    expect(plain).not.toContain('"delete"')
    expect(plain).toContain('~~strike~~ with \\"quoted\\" -- text.')
  })

  it("applies both by default, as unified() does", async () => {
    const styled = await collected()
    expect(styled).toContain('"delete"')
    expect(styled).toContain("“quoted”")
    // `--` is an em dash by SmartyPants's default.
    expect(styled).toContain("—")
  })
})
