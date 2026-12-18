/**
 * The `docs` host's headings on screen: the id and badge go onto the
 * profile's `Anchor`, named as `HeadingMetadataOptions.anchor` names it by
 * default, the same element normalization reads them from.
 */

import { describe, it, expect } from "vitest"
import { compileDocument } from "../src/markdown.js"
import type { DocumentNode } from "../src/document.js"
import { presentDocument, withoutPresentation } from "../src/present.js"

const docs = (source: string) =>
  compileDocument(source, { format: "mdx", host: "docs" }).tree

/** A heading's children and id, the anchor as its attributes. */
const drawn = (heading: DocumentNode) => ({
  id: heading.data?.hProperties?.id,
  children: (heading.children ?? []).map((child) =>
    child.type === "mdxJsxTextElement"
      ? Object.fromEntries(
          (child.attributes as { name: string; value: string }[]).map(
            ({ name, value }) => [name, value],
          ),
        )
      : (child.value ?? child.data?.cudoc?.kind ?? child.type),
  ),
})

describe("headings on the docs host", () => {
  it("moves the id and badge onto an Anchor and takes them off again", () => {
    const tree = docs("## Rate limits (#limits) (@New)\n\nText.\n")
    const stored = JSON.stringify(tree)
    presentDocument(tree, { host: "docs", format: "mdx" })
    const heading = tree.children[0] as unknown as DocumentNode
    expect(drawn(heading)).toEqual({
      id: undefined,
      children: [
        "Rate limits",
        { headerLevel: "h2", id: "limits", badge: "New" },
      ],
    })
    // A second run, as after an embed is spliced in, leaves it as it is.
    presentDocument(tree, { host: "docs", format: "mdx" })
    expect(heading.children).toHaveLength(2)
    withoutPresentation(tree)
    expect(JSON.stringify(tree)).toBe(stored)
  })

  it("moves the last badge alone, keeping the ones before it in the text", () => {
    const tree = docs("## Title (@beta) (@new) (#id)\n")
    const stored = JSON.stringify(tree)
    presentDocument(tree, { host: "docs", format: "mdx" })
    const heading = tree.children[0] as unknown as DocumentNode
    expect(drawn(heading)).toEqual({
      id: undefined,
      children: [
        "Title ",
        "badge",
        { headerLevel: "h2", id: "id", badge: "new" },
      ],
    })
    withoutPresentation(tree)
    expect(JSON.stringify(tree)).toBe(stored)
  })

  it("reads the Anchor a heading is written with as the one it draws", () => {
    const tree = compileDocument(
      '## Rate limits <Anchor id="limits" badge="New" />\n\nText.\n',
      { format: "mdx", host: "docs", syntax: { headingAnchor: "both" } },
    ).tree
    const heading = tree.children[0] as unknown as DocumentNode
    expect(heading.data?.hProperties?.id).toBe("limits")
    presentDocument(tree, { host: "docs", format: "mdx" })
    expect(drawn(heading).children).toEqual([
      "Rate limits",
      { headerLevel: "h2", id: "limits", badge: "New" },
    ])
  })

  it("gives an Anchor normalization did not read the id, keeping its badge", () => {
    // With badges off, an Anchor's badge is the host's and stays on it.
    const tree = compileDocument(
      '## Rate limits <Anchor badge="New" /> (#limits)\n',
      {
        format: "mdx",
        host: "docs",
        syntax: { headingAnchor: "both", badge: "off" },
      },
    ).tree
    const stored = JSON.stringify(tree)
    presentDocument(tree, { host: "docs", format: "mdx" })
    const heading = tree.children[0] as unknown as DocumentNode
    expect(drawn(heading).children).toEqual([
      "Rate limits ",
      { badge: "New", headerLevel: "h2", id: "limits" },
    ])
    withoutPresentation(tree)
    expect(JSON.stringify(tree)).toBe(stored)
  })

  it("keeps the id an unread Anchor gives, and the heading its own", () => {
    for (const written of ['id="written"', "id={written}"]) {
      const tree = compileDocument(
        `## Title <Anchor ${written} badge="B" />\n`,
        {
          format: "mdx",
          host: "docs",
          syntax: { headingAnchor: "both", badge: "off" },
        },
      ).tree
      presentDocument(tree, { host: "docs", format: "mdx" })
      const heading = tree.children[0] as unknown as DocumentNode
      const anchor = heading.children!.find(
        (child) => child.type === "mdxJsxTextElement",
      )!
      const names = (anchor.attributes as { name: string }[]).map(
        (attribute) => attribute.name,
      )
      expect(names.filter((name) => name === "id")).toHaveLength(1)
      expect(names).not.toContain("headerLevel")
      expect(heading.data?.hProperties?.id).toBe("title")
      if (written === 'id="written"')
        expect(
          (anchor.attributes as { name: string; value: unknown }[]).find(
            (attribute) => attribute.name === "id",
          )!.value,
        ).toBe("written")
    }
  })

  it("leaves a title, a depth past five and every other host alone", () => {
    const source = "# Title\n\n###### Deep (#deep)\n\n## Two (#two)\n"
    const tree = docs(source)
    presentDocument(tree, { host: "docs", format: "mdx" })
    const [title, deep] = tree.children as unknown as DocumentNode[]
    expect(drawn(title!)).toEqual({ id: "title", children: ["Title"] })
    expect(drawn(deep!)).toEqual({ id: "deep", children: ["Deep"] })
    const other = compileDocument(source, {
      format: "mdx",
      host: "docusaurus",
    }).tree
    const before = JSON.stringify(other)
    presentDocument(other, { host: "docusaurus", format: "mdx" })
    expect(JSON.stringify(other)).toBe(before)
  })
})
