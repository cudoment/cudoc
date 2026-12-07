import { describe, expect, it } from "vitest"
import fs from "node:fs"
import path from "node:path"
import cudocDocusaurus, {
  cudocParseFrontMatter,
  cudocRemarkPlugins,
} from "cudoc-docusaurus"

describe("cudocRemarkPlugins", () => {
  it("builds the shared plugin list", () => {
    // The arrangement itself is cudoc-remark's `createHostPlugins`, tested
    // there; this is the wiring around it.
    // The transforms, the id promotion, and the hand-over of every settled id
    // in Docusaurus's own `{#id}` form.
    expect(cudocRemarkPlugins()).toHaveLength(3)
    expect(cudocRemarkPlugins({ promoteHeadingIds: false })).toHaveLength(2)
  })

  it("hands Docusaurus only the entry shapes its config validation accepts", () => {
    // `beforeDefaultRemarkPlugins` takes a plugin or a `[plugin, options]`
    // pair; a one-element array fails `docusaurus build` before any page.
    for (const entry of cudocRemarkPlugins())
      expect(
        typeof entry === "function" ||
          (Array.isArray(entry) &&
            entry.length === 2 &&
            typeof entry[0] === "function"),
        String(entry),
      ).toBe(true)
  })

  it("rejects removed options at the adapter entry point", () => {
    expect(() =>
      cudocRemarkPlugins({ toc: true } as Parameters<
        typeof cudocRemarkPlugins
      >[0]),
    ).toThrow('cudoc-docusaurus: unknown option "toc"')
  })

  it("rejects an unknown option while the config is loading", () => {
    expect(() =>
      cudocRemarkPlugins({ badgeDelimiters: ["(@", ")"] } as Parameters<
        typeof cudocRemarkPlugins
      >[0]),
    ).toThrow(/unknown option/)
  })
})

describe("the Docusaurus plugin", () => {
  it("points at a theme directory that exists", () => {
    const plugin = cudocDocusaurus()

    expect(plugin.name).toBe("cudoc-docusaurus")
    const themePath = plugin.getThemePath()
    expect(fs.existsSync(themePath)).toBe(true)
    // MDXComponents is the whole point of the theme: without it the capitalized
    // elements cudoc emits have nothing to resolve to.
    expect(fs.existsSync(path.join(themePath, "MDXComponents/index.jsx"))).toBe(
      true,
    )
  })

  it("takes its components from cudoc-remark rather than a copy", () => {
    // Docusaurus does not transpile JSX inside node_modules unless the path
    // contains "docusaurus", so the shared implementations have to arrive
    // compiled — and there must be no second copy to drift from.
    const themePath = cudocDocusaurus().getThemePath()
    const source = fs.readFileSync(
      path.join(themePath, "MDXComponents/index.jsx"),
      "utf-8",
    )

    expect(source).toContain('from "cudoc-remark/components"')
    expect(fs.existsSync(path.join(themePath, "components.jsx"))).toBe(false)
  })
})

describe("cudocParseFrontMatter", () => {
  /** The text the hook hands Docusaurus for a page, front matter left out. */
  const metadata = async (fileContent: string) =>
    (
      await cudocParseFrontMatter()({
        filePath: "docs/page.md",
        fileContent,
        defaultParseFrontMatter: async ({ fileContent }) => ({
          frontMatter: {},
          content: fileContent,
        }),
      })
    ).content

  it("takes the markers out of the heading's own text", async () => {
    expect(await metadata("# Features (#features) (@New)\n")).toBe(
      "# Features\n",
    )
    expect(await metadata("# A (@New) B (#ab)\n")).toBe("# A B\n")
    expect(await metadata("## **Bold (#bold)**\n")).toBe("## **Bold**\n")
  })

  it("leaves a marker inside a link, and the link's syntax, as written", async () => {
    expect(await metadata("# [Read (#example)](https://example.com)\n")).toBe(
      "# [Read (#example)](https://example.com)\n",
    )
    expect(await metadata("# See [the list](#list) (#see)\n")).toBe(
      "# See [the list](#list)\n",
    )
    expect(await metadata("# Use [Ref (#r)][ref] (#use)\n")).toBe(
      "# Use [Ref (#r)][ref]\n",
    )
  })

  it("leaves inline code as written, its spaces included", async () => {
    expect(await metadata("# Call `a  b` and `f(#x)` (#call)\n")).toBe(
      "# Call `a  b` and `f(#x)`\n",
    )
    expect(await metadata("# Run ``a ` (#b)`` (#run)\n")).toBe(
      "# Run ``a ` (#b)``\n",
    )
  })
})
