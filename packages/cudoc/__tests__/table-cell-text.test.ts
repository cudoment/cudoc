import { describe, expect, it } from "vitest"
import { toHtml } from "hast-util-to-html"
import { toHast } from "mdast-util-to-hast"
import { compileDocument } from "../src/markdown.js"

const page = (source: string, format: "md" | "mdx") =>
  toHtml(
    toHast(
      compileDocument(source, { host: "markdown", syntax: {}, format }).tree,
      {
        allowDangerousHtml: true,
      },
    ),
    { allowDangerousHtml: true },
  )
/** What the one cell of a table draws. */
const cell = (text: string, format: "md" | "mdx" = "md", after = "") =>
  page(`| h |\n| - |\n| ${text} |\n\n${after}`, format)
    .match(/<td>([\s\S]*?)<\/td>/)![1]!
    .replace(/\n/g, "")

describe.each(["md", "mdx"] as const)(
  "a list in a table cell (%s)",
  (format) => {
    const br = format === "md" ? "<br>" : "<br/>"

    it.each([
      ["- > 100MB", "<ul><li>> 100MB</li></ul>"],
      ["- > 5 `ms`", "<ul><li>> 5 <code>ms</code></li></ul>"],
      ["- # of `users`", "<ul><li># of <code>users</code></li></ul>"],
      ["- + `a`", "<ul><li>+ <code>a</code></li></ul>"],
      ["- 2024. `a`", "<ul><li>2024. <code>a</code></li></ul>"],
      ["- - `a`", "<ul><li>- <code>a</code></li></ul>"],
      ["- [a]: `b`", "<ul><li>[a]: <code>b</code></li></ul>"],
      ["- [^a]: `b`", "<ul><li>[^a]: <code>b</code></li></ul>"],
      ["- import `a`", "<ul><li>import <code>a</code></li></ul>"],
    ])("keeps what opens an item as its text: %s", (text, html) => {
      expect(cell(text, format)).toBe(html)
    })

    it("keeps what opens a line beside a list as its text", () => {
      expect(cell(`> 5${br}- a`, format)).toBe("> 5<br><ul><li>a</li></ul>")
      expect(cell(`- a${br}# b \`c\`${br}- d`, format)).toBe(
        "<ul><li>a</li></ul># b <code>c</code><br><ul><li>d</li></ul>",
      )
    })

    it("keeps an element alone in an item", () => {
      expect(cell("- <b>x</b>", format)).toBe("<ul><li><b>x</b></li></ul>")
      expect(cell("- <div>`x`</div>", format)).toBe(
        "<ul><li><div><code>x</code></div></li></ul>",
      )
    })

    it("makes footnotes and references of the page's own definitions", () => {
      const definitions = "[^note]: The note.\n\n[r]: https://e.com\n"
      const html = cell(
        `- a[^note]${br}- [b][r] [r] [none]`,
        format,
        definitions,
      )
      expect(html).toContain('<li>a<sup><a href="#user-content-fn-note"')
      expect(html).toContain(
        '<li><a href="https://e.com">b</a> <a href="https://e.com">r</a> [none]</li>',
      )
      expect(
        page(`| h |\n| - |\n| - a[^note] |\n\n${definitions}`, format),
      ).toContain("The note.")
    })
  },
)

it("leaves a cell as written where a break divides an element in MDX", () => {
  expect(cell("- <span>one<br />two</span><br />- three", "mdx")).toBe(
    "- <span>one<br>two</span><br>- three",
  )
})

it("keeps an escaped pipe that ends a cell's list", () => {
  expect(cell("- comma<br>- pipe \\|")).toBe(
    "<ul><li>comma</li><li>pipe |</li></ul>",
  )
})

describe("a file with Windows line endings", () => {
  it("titles a callout as any other", () => {
    const html = page(
      "> [!NOTE]\r\n> Body\r\n\r\n> [!WARNING] Careful\r\n> More\r\n",
      "md",
    )
    expect(html).toContain('<p class="cudoc-callout-title">NOTE</p>')
    expect(html).toContain('<p class="cudoc-callout-title">Careful</p>')
    expect(html).toContain("<p>Body</p>")
  })
})

describe.each(["md", "mdx"] as const)("a badge (%s)", (format) => {
  it("stays text in an element for code, a key or an address", () => {
    expect(page("<code>npm i (@scope/pkg)</code> (@New)\n", format)).toContain(
      '<code>npm i (@scope/pkg)</code> <span class="cudoc-badge">New</span>',
    )
    expect(page("<code>**(@a/b)**</code>\n", format)).toContain(
      "<strong>(@a/b)</strong>",
    )
  })
  it("is read after an anchor its author left empty", () => {
    expect(page('<a id="x"/>Install (@New)\n', format)).toContain(
      '<span class="cudoc-badge">New</span>',
    )
  })
})

it("reads a file with a byte order mark as one without", () => {
  const source =
    "# A\n\nWrite \\(=v) as text.\n\n|h|\n|-|\n|- x<br>- yz|\n\n> [!TIP] T\n> b\n"
  for (const format of ["md", "mdx"] as const) {
    const text = format === "mdx" ? source.replace("<br>", "<br/>") : source
    const html = (value: string) =>
      toHtml(
        toHast(
          compileDocument(value, {
            host: "markdown",
            syntax: {},
            variables: { v: "9" },
            format,
          }).tree,
        ),
      )
    expect(html(`\uFEFF${text}`)).toBe(html(text))
    expect(html(text)).toContain("Write (=v) as text.")
  }
})

it("gives a heading with an unused directive the id its words make", () => {
  const { tree } = compileDocument("## Styling :hover\n\n## Styling :focus\n", {
    host: "starlight",
  })
  expect(
    tree.children.map(
      (node) =>
        (node.data as { hProperties?: { id?: string } } | undefined)
          ?.hProperties?.id,
    ),
  ).toEqual(["styling-hover", "styling-focus"])
})
