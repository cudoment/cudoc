/**
 * How the content rules read a source: callouts wherever the host reads
 * them, links in a document MDX refuses, the text a rule is given as prose,
 * an element or an expression that never closes, the format a host compiles
 * `.md` in, and the options and findings the rules accept.
 */

import { describe, it, expect, afterEach } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { buildDocuments } from "../src/node/library.js"
import { checkReferences, type CheckOptions } from "../src/node/check.js"
import { checkSources, resolveSourceChecks } from "../src/node/source-rules.js"
import { listSources } from "../src/node/collect.js"
import { resolveRoots } from "../src/node/roots.js"
import { withoutCode } from "../src/node/source-tables.js"

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0))
    fs.rmSync(root, { recursive: true, force: true })
})

const workspace = (files: Record<string, string>) => {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-source-reading-")),
  )
  roots.push(root)
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, "docs", name)), {
      recursive: true,
    })
    fs.writeFileSync(path.join(root, "docs", name), text)
  }
  return root
}

/** The issues of the files on disk, as `[code, reference, line, column]`. */
const on = (
  files: Record<string, string>,
  check: CheckOptions,
  config: Record<string, unknown> = {},
) => {
  const root = workspace(files)
  return checkSources(
    { sourceRoot: path.join(root, "docs"), ...config },
    check,
  ).issues.map((issue) => [
    issue.code,
    issue.reference,
    issue.position?.start.line,
    issue.position?.start.column,
  ])
}

/** A rule that reports every `TODO` the text a rule reads as prose holds. */
const todo: CheckOptions = {
  rules: [
    {
      name: "todo",
      source: (file) =>
        [...file.visibleText.matchAll(/TODO/g)].map((match) => {
          const before = file.visibleText.slice(0, match.index)
          const line = before.split("\n").length
          const column = match.index - before.lastIndexOf("\n")
          return {
            message: "todo",
            reference: "TODO",
            position: {
              start: { line, column },
              end: { line, column: column + 4 },
            },
          }
        }),
    },
  ],
}

describe("callout containers, read where the host reads them", () => {
  const allowed = { allowedCallouts: ["note"] }

  it("reads VitePress's ::: containers, in quotes and list items too", () => {
    const text = [
      "# T",
      "",
      "::: tip Hint",
      "a",
      ":::",
      "",
      "::: info",
      "b",
      ":::",
      "",
      "> ::: danger",
      "> c",
      "> :::",
      "",
      "- item",
      "",
      "  ::: warning",
      "  d",
      "  :::",
      "",
      "::: details",
      "e",
      ":::",
      "",
      "```md",
      "::: danger",
      "```",
      "",
    ].join("\n")
    const host = { host: "vitepress", syntax: { callout: "host" } }
    expect(on({ "a.md": text }, allowed, host)).toEqual([
      ["disallowed-callout", "tip", 3, 5],
      ["disallowed-callout", "danger", 11, 7],
      ["disallowed-callout", "warning", 17, 7],
    ])
    // Under cudoc's own syntax the host's containers are not callouts.
    expect(
      on({ "a.md": text }, allowed, { ...host, syntax: { callout: "cudoc" } }),
    ).toEqual([])
  })

  it("reads an Eleventy site's containers by the names cudoc maps", () => {
    const text =
      "# T\n\n::: warning\na\n:::\n\n::: note\nb\n:::\n\n::: success\nc\n:::\n\n::: aside\nd\n:::\n"
    expect(
      on({ "a.md": text }, allowed, {
        host: "eleventy",
        syntax: { callout: "host" },
        calloutTypes: ["success"],
      }),
    ).toEqual([
      ["disallowed-callout", "warning", 3, 5],
      ["disallowed-callout", "success", 11, 5],
    ])
  })

  it("reads Docusaurus's and Starlight's directives in quotes, lists and deeper", () => {
    const text = [
      "# T",
      "",
      "> :::danger",
      "> a",
      "> :::",
      "",
      "- item",
      "",
      "  :::tip[Title]",
      "  b",
      "  :::",
      "",
      "1. item",
      "   - nested",
      "",
      "     :::warning",
      "     c",
      "     :::",
      "",
      "## Code",
      "",
      "    :::tip",
      "    indented code",
      "    :::",
      "",
    ].join("\n")
    expect(
      on({ "a.md": text }, allowed, {
        host: "docusaurus",
        syntax: { callout: "host" },
      }),
    ).toEqual([
      ["disallowed-callout", "danger", 3, 6],
      ["disallowed-callout", "tip", 9, 6],
      ["disallowed-callout", "warning", 16, 9],
    ])
    // MDX has no indented code, so the last one is a directive there.
    expect(
      on({ "a.mdx": text }, allowed, {
        host: "starlight",
        syntax: { callout: "host" },
      }),
    ).toEqual([
      ["disallowed-callout", "danger", 3, 6],
      ["disallowed-callout", "tip", 9, 6],
      ["disallowed-callout", "warning", 16, 9],
      ["disallowed-callout", "tip", 22, 8],
    ])
  })

  it("reads Docusaurus's `:::type Title`, which its mdx1Compat rewrites to a label", () => {
    const text = [
      "# T",
      "",
      ":::danger Take care",
      "a",
      ":::",
      "",
      "> :::warning   See [docs](https://bad.example/in-title)",
      "> b",
      "> :::",
      "",
      "- item",
      "",
      "  :::note Fine",
      "  c [after](https://bad.example/after)",
      "  :::",
      "",
    ].join("\n")
    const check = { ...allowed, forbiddenHosts: ["bad.example"] }
    expect(
      on({ "a.md": text }, check, {
        host: "docusaurus",
        syntax: { callout: "host" },
      }),
    ).toEqual([
      ["disallowed-callout", "danger", 3, 4],
      ["disallowed-callout", "warning", 7, 6],
      ["forbidden-host", "https://bad.example/in-title", 7, 20],
      ["forbidden-host", "https://bad.example/after", 14, 5],
    ])
    // Starlight reads only `:::type[Title]`; the line stays a paragraph.
    expect(
      on({ "a.mdx": text }, check, {
        host: "starlight",
        syntax: { callout: "host" },
      }),
    ).toEqual([
      ["forbidden-host", "https://bad.example/in-title", 7, 20],
      ["forbidden-host", "https://bad.example/after", 14, 5],
    ])
  })
})

describe("a document MDX refuses", () => {
  it("checks links and images in a JSX block Markdown reads as raw HTML", () => {
    const text = [
      "Open {oops",
      "",
      '<Card href="https://bad.example/card">',
      "[inside](https://bad.example/in) and ![pic](/img/x.png)",
      "<!-- [commented](https://bad.example/comment) -->",
      "</Card>",
      "",
    ].join("\n")
    expect(
      on(
        { "a.mdx": text },
        { forbiddenHosts: ["bad.example"], requiredAssetPrefix: "/public/" },
      ),
    ).toEqual([
      ["forbidden-host", "https://bad.example/card", 3, 13],
      ["forbidden-host", "https://bad.example/in", 4, 10],
      ["missing-asset-prefix", "/img/x.png", 4, 45],
    ])
  })

  it("reads no link or image in the attributes of a JSX tag", () => {
    const text = [
      "Open {oops",
      "",
      "<Card title=\"![x](/img/t.png)\" note='[y](https://bad.example/t)'>",
      "[inside](https://bad.example/in)",
      "</Card>",
      "",
    ].join("\n")
    expect(
      on(
        { "a.mdx": text },
        { forbiddenHosts: ["bad.example"], requiredAssetPrefix: "/public/" },
      ),
    ).toEqual([["forbidden-host", "https://bad.example/in", 4, 10]])
    // An address in angle brackets is a destination, not a tag.
    expect(
      on(
        {
          "a.mdx": [
            "Open {oops",
            "",
            "<Card>",
            "[a](<https://bad.example/x>) ![b](</img/b.png>) <Inner/>",
            "</Card>",
            "",
          ].join("\n"),
        },
        { forbiddenHosts: ["bad.example"], requiredAssetPrefix: "/public/" },
      ),
    ).toEqual([
      ["forbidden-host", "https://bad.example/x", 4, 6],
      ["missing-asset-prefix", "/img/b.png", 4, 36],
    ])
  })

  it("keeps the text after an expression that never closes", () => {
    const text = "# T\n\nOpen {oops and TODO\n\nTODO later\n\n{/* TODO */}\n"
    expect(on({ "a.mdx": text }, todo)).toEqual([
      ["custom-rule", "TODO", 3, 16],
      ["custom-rule", "TODO", 5, 1],
    ])
    // The line reader used for tables in MDX keeps it too.
    expect(withoutCode(text, "micromark", true)).toContain("TODO later")
  })

  it("keeps the text after a tag that never closes", () => {
    expect(
      on({ "a.mdx": "# T\n\nless <b and {x\n\nTODO later\n" }, todo),
    ).toEqual([["custom-rule", "TODO", 5, 1]])
  })
})

describe("the text a rule reads as prose", () => {
  it("leaves out inline HTML, JSX tags and their attributes, and ESM", () => {
    expect(
      on(
        {
          "a.md": '# T\n\nText <span title="TODO">TODO here</span>\n',
          "b.mdx": [
            'import TODO from "./todo.js"',
            'export const meta = { note: "TODO" }',
            "",
            "# T",
            "",
            '<Card title="TODO" data={{ a: "TODO" }}>',
            "",
            "TODO inside",
            "",
            "</Card>",
            "",
            'Inline <Badge label="TODO" /> and TODO.',
            "",
          ].join("\n"),
        },
        todo,
      ),
    ).toEqual([
      ["custom-rule", "TODO", 3, 25],
      ["custom-rule", "TODO", 8, 1],
      ["custom-rule", "TODO", 12, 35],
    ])
  })

  it("leaves out an inner element's closing tag that ends where the outer one's starts", () => {
    expect(
      on({ "a.mdx": "# T\n\n<Outer><TODO>x</TODO></Outer>\n" }, todo),
    ).toEqual([])
  })
})

describe("an element whose text runs to its closing tag", () => {
  it("does not hide what follows when it never closes", () => {
    const check = { forbiddenHosts: ["bad.example"] }
    expect(
      on(
        {
          "inline.md":
            "# T\n\nA <textarea> never closed.\n\n[after](https://bad.example/a)\n",
          "block.md":
            "# T\n\n<pre>\nnever closed\n\n[after](https://bad.example/b)\n",
          "title.md":
            "# T\n\nA <title> never closed.\n\n[after](https://bad.example/c)\n",
        },
        check,
      ),
    ).toEqual([
      ["forbidden-host", "https://bad.example/b", 6, 1],
      ["forbidden-host", "https://bad.example/a", 5, 1],
      ["forbidden-host", "https://bad.example/c", 5, 1],
    ])
    // One that closes holds what is inside it.
    expect(
      on(
        {
          "a.md":
            "# T\n\nA <textarea>\n\n[in](https://bad.example/in)\n\n</textarea> done.\n",
        },
        check,
      ),
    ).toEqual([])
    // The line reader ends the block at a blank line too.
    const blanked = withoutCode("<pre>\nx\n\nTODO\n")
    expect(blanked).toContain("TODO")
  })
})

describe("the format a host compiles .md in", () => {
  it("reads .md as MDX on Docusaurus with markdownFormat: mdx", () => {
    const files = {
      "a.md": "# T\n\n<Legacy />\n\nValue {count}\n",
    }
    const check = {
      forbiddenComponents: ["Legacy"],
      mdxExpressions: true,
    }
    expect(on(files, check, { host: "docusaurus" })).toEqual([
      ["forbidden-component", "Legacy", 3, 1],
    ])
    expect(
      on(files, check, { host: "docusaurus", markdownFormat: "mdx" }),
    ).toEqual([
      ["forbidden-component", "Legacy", 3, 1],
      ["mdx-expression", "{count}", 5, 7],
    ])
    const root = workspace(files)
    const entries = listSources(
      resolveRoots({ sourceRoot: path.join(root, "docs") }),
      { host: "docusaurus", markdownFormat: "mdx" },
    )
    expect(entries.map((entry) => entry.format)).toEqual(["mdx"])
  })

  it("refuses markdownFormat on another host, or a value it does not know", () => {
    const root = workspace({ "a.md": "# T\n" })
    const list = (options: object) => () =>
      listSources(
        resolveRoots({ sourceRoot: path.join(root, "docs") }),
        options,
      )
    expect(list({ host: "nextra", markdownFormat: "mdx" })).toThrow(
      /markdownFormat "mdx" is for Docusaurus/,
    )
    expect(list({ host: "docusaurus", markdownFormat: "md" })).toThrow(
      /must be "detect" or "mdx"/,
    )
    expect(list({ host: "nextra", markdownFormat: "detect" })).not.toThrow()
  })
})

describe("allowedCallouts", () => {
  it("accepts only a list or { exact: [...] }", () => {
    const resolve = (value: unknown) => () =>
      resolveSourceChecks({
        allowedCallouts: value as CheckOptions["allowedCallouts"],
      })
    expect(resolve({})).toThrow(/needs a list of callout type names/)
    expect(resolve({ exat: ["NOTE"] })).toThrow(/unknown key "exat"/)
    expect(resolve({ exact: ["NOTE"], other: 1 })).toThrow(
      /unknown key "other"/,
    )
    expect(resolve({ exact: "NOTE" })).toThrow(/allowedCallouts must list/)
    expect(resolve({ exact: undefined })).toThrow(/allowedCallouts must list/)
    expect(resolve(null)).toThrow(/allowedCallouts must list/)
    expect(resolve("note")).toThrow(/allowedCallouts must list/)
    // The two shapes, an empty list allowing none.
    expect(resolve([])().callouts?.types.size).toBe(0)
    expect(resolve({ exact: [] })().callouts?.exact).toBe(true)
  })
})

describe("addresses", () => {
  it("reads backslashes and missing slashes as a browser does", () => {
    const text = [
      "# T",
      "",
      "[a](https:\\\\bad.example/a) [b](https:bad.example/b)",
      "",
      '<a href="\\\\bad.example/c">c</a> <a href="/\\bad.example/d">d</a>',
      "",
      "[e](/local/path) [f](mailto:me@bad.example)",
      "",
    ].join("\n")
    expect(
      on(
        { "a.md": text },
        {
          forbiddenHosts: ["bad.example"],
          forbiddenAssetPrefixes: ["/bad.example"],
        },
      ).map(([code, reference]) => [code, reference]),
    ).toEqual([
      ["forbidden-host", "https:\\bad.example/a"],
      ["forbidden-host", "https:bad.example/b"],
      ["forbidden-host", "\\\\bad.example/c"],
      ["forbidden-host", "/\\bad.example/d"],
    ])
  })

  it("matches a host name in any script, written either way", () => {
    const text =
      "# T\n\n[a](https://예시.kr/a) [b](https://xn--vv4b11d.kr/b) [c](https://docs.예시.kr/c) [d](https://other.kr/)\n"
    const shown = (hosts: string[]) =>
      on({ "a.md": text }, { forbiddenHosts: hosts }).map(([, ref]) => ref)
    const all = [
      "https://예시.kr/a",
      "https://xn--vv4b11d.kr/b",
      "https://docs.예시.kr/c",
    ]
    expect(shown(["예시.kr"])).toEqual(all)
    expect(shown(["xn--vv4b11d.kr"])).toEqual(all)
    expect(shown(["*.예시.kr"])).toEqual(["https://docs.예시.kr/c"])
    const root = workspace({ "a.md": text })
    const [issue] = checkSources(
      { sourceRoot: path.join(root, "docs") },
      { forbiddenHosts: ["예시.kr"] },
    ).issues
    expect(issue!.message).toMatch(/^예시\.kr is on the forbiddenHosts list/)
    expect(() => resolveSourceChecks({ forbiddenHosts: ["bad host"] })).toThrow(
      /forbiddenHosts must list host names/,
    )
  })
})

describe("component diagnostics", () => {
  it("stand on the opening tag's name and on the attribute's value", () => {
    const text = [
      "# T",
      "",
      "<Legacy>",
      "",
      "Long content",
      "",
      "</Legacy>",
      "",
      'Text <Card title="x" href="https://bad.example/a">y</Card>',
      "",
    ].join("\n")
    const root = workspace({ "a.mdx": text })
    const issues = checkSources(
      { sourceRoot: path.join(root, "docs") },
      { forbiddenComponents: ["Legacy"], forbiddenHosts: ["bad.example"] },
    ).issues
    expect(issues.map((issue) => [issue.code, issue.position])).toEqual([
      [
        "forbidden-component",
        {
          start: { line: 3, column: 1, offset: 5 },
          end: { line: 3, column: 8, offset: 12 },
        },
      ],
      [
        "forbidden-host",
        {
          start: { line: 9, column: 28, offset: 67 },
          end: { line: 9, column: 49, offset: 88 },
        },
      ],
    ])
  })
})

describe("a rule's finding", () => {
  // Shapes a rule written in JavaScript may return, checked at run time.
  const rule = (position: object, fix?: object): CheckOptions =>
    ({
      rules: [
        {
          name: "place",
          source: () => [{ message: "here", position, ...(fix && { fix }) }],
        },
      ],
    }) as unknown as CheckOptions
  const run = (check: CheckOptions) => () =>
    on({ "a.md": "# T\n\nshort\n" }, check)

  it("must stand inside the file", () => {
    const at = (line: number, column: number) => ({
      start: { line, column },
      end: { line, column },
    })
    expect(run(rule(at(3, 6)))).not.toThrow()
    expect(run(rule(at(4, 1)))).not.toThrow()
    expect(run(rule(at(5, 1)))).toThrow(
      /a position outside the file, line 5 column 1 of 4 lines/,
    )
    expect(run(rule(at(3, 7)))).toThrow(/outside the file/)
    expect(run(rule(at(1, 1), { text: "x", range: at(9, 1) }))).toThrow(
      /a fix outside the file/,
    )
    expect(run(rule(at(1, 1), { text: 1 }))).toThrow(/an invalid fix/)
  })
})

describe("the two stages agree on a collected library", () => {
  it("reads host containers from the library as from the files", () => {
    const root = workspace({ "a.md": "# T\n\n> ::: danger\n> x\n> :::\n" })
    const settings = {
      sourceRoot: path.join(root, "docs"),
      syntax: { callout: "host" as const },
    }
    const library = buildDocuments({
      ...settings,
      outDir: path.join(root, ".cudoc"),
    })
    // A standalone library is read as the vitepress host would be.
    library.options = { ...library.options, host: "vitepress" }
    const check = { allowedCallouts: ["note"] }
    const collected = checkReferences(library, check).issues
    const onDisk = checkSources(
      { ...settings, host: "vitepress" },
      check,
    ).issues
    expect(collected.map((issue) => issue.position)).toEqual(
      onDisk.map((issue) => issue.position),
    )
    expect(onDisk).toHaveLength(1)
  })
})
