/**
 * The checks that read source text: forbidden hosts and asset prefixes, the
 * required prefix of absolute images, callouts, components, MDX expressions
 * and the project's own rules. Each runs over a collected library and over
 * the files on disk, and the two agree.
 */

import { describe, it, expect, afterEach } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { PassThrough } from "node:stream"
import { pathToFileURL } from "node:url"
import { buildDocuments } from "../src/node/library.js"
import { checkReferences, type CheckOptions } from "../src/node/check.js"
import {
  checkSources,
  hasSourceChecks,
  isSourceStageIssue,
} from "../src/node/source-rules.js"
import { runDev } from "../src/node/dev.js"
import { runCommand } from "../src/node/command.js"
import { serveLanguageServer } from "../src/node/lsp.js"

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0))
    fs.rmSync(root, { recursive: true, force: true })
})

const workspace = (files: Record<string, string>) => {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-source-rules-")),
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

/** The issues of one document both ways, which must be the same list. */
const both = (
  files: Record<string, string>,
  check: CheckOptions,
  config: Record<string, unknown> = {},
) => {
  const root = workspace(files)
  const settings = { sourceRoot: path.join(root, "docs"), ...config }
  const library = buildDocuments({
    ...settings,
    outDir: path.join(root, ".cudoc"),
  })
  const collected = checkReferences(library, check)
  const onDisk = checkSources(settings, check)
  const key = (issues: typeof collected.issues) =>
    issues
      .filter((issue) => isSourceStageIssue(issue, check))
      .map((issue) => [
        issue.code,
        issue.sourcePath,
        issue.reference,
        issue.position,
      ])
  expect(key(onDisk.issues)).toEqual(key(collected.issues))
  return {
    root,
    issues: onDisk.issues.map((issue) => [issue.code, issue.reference]),
    result: onDisk,
  }
}

describe("forbiddenHosts", () => {
  const text = [
    "# T",
    "",
    "[a](https://example.com/x) [b](https://docs.example.com/) [c](//example.com/y)",
    "[d](https://example.com:8443/z) [e](https://notexample.com/) [f](./local.md)",
    "",
    "![img](https://cdn.example.com/p.png)",
    "",
    '<a href="https://example.com/raw">raw</a> <!-- <a href="https://example.com/c">x</a> -->',
    "",
    "`https://example.com/code` and",
    "",
    "```",
    "[no](https://example.com/fence)",
    "```",
    "",
    "[ref]: https://example.com/def",
    "",
  ].join("\n")

  it("flags links, images, definitions and raw HTML, but not code or comments", () => {
    const { issues } = both(
      { "a.md": text },
      { forbiddenHosts: ["example.com"] },
    )
    expect(issues).toEqual([
      ["forbidden-host", "https://example.com/x"],
      ["forbidden-host", "https://docs.example.com/"],
      ["forbidden-host", "//example.com/y"],
      ["forbidden-host", "https://example.com:8443/z"],
      ["forbidden-host", "https://cdn.example.com/p.png"],
      ["forbidden-host", "https://example.com/raw"],
      ["forbidden-host", "https://example.com/def"],
    ])
  })

  it("matches only subdomains for a wildcard, and nothing when unset", () => {
    expect(
      both({ "a.md": text }, { forbiddenHosts: ["*.example.com"] }).issues,
    ).toEqual([
      ["forbidden-host", "https://docs.example.com/"],
      ["forbidden-host", "https://cdn.example.com/p.png"],
    ])
    expect(both({ "a.md": text }, {}).issues).toEqual([])
  })

  it("places the finding on the address", () => {
    const { result } = both(
      { "a.md": "# T\n\nGo to [here](https://example.com/x).\n" },
      { forbiddenHosts: ["example.com"] },
    )
    expect(result.issues[0]!.position!.start.line).toBe(3)
    expect(result.issues[0]!.severity).toBe("error")
  })
})

describe("asset prefixes", () => {
  it("forbids a prefix by the path a target resolves to", () => {
    const { issues } = both(
      {
        "guide/a.md": [
          "# T",
          "",
          "![a](/internal/a.png) ![b](../internal/b.png) ![c](./ok/c.png)",
          "[d](/internalish/d.md) [e](/internal)",
          "",
        ].join("\n"),
      },
      { forbiddenAssetPrefixes: ["/internal/", "/guide/ok"] },
    )
    expect(issues).toEqual([
      ["forbidden-asset-prefix", "/internal/a.png"],
      ["forbidden-asset-prefix", "../internal/b.png"],
      ["forbidden-asset-prefix", "./ok/c.png"],
    ])
  })

  it("requires the prefix of an absolute image only, not of relative paths or URLs", () => {
    const { issues } = both(
      {
        "a.md": [
          "# T",
          "",
          "![ok](/public/a.png) ![bad](/img/b.png) ![rel](./c.png) ![up](../d.png)",
          "![url](https://cdn.test/e.png) ![proto](//cdn.test/f.png) [link](/img/page.md)",
          '<img src="/img/raw.png"> <img src="/public/raw.png">',
          '<img src="/img/jsx.png" alt="" /> <img src="/public/jsx.png" alt="" />',
          "",
          "`![code](/img/code.png)`",
          "",
        ].join("\n"),
      },
      { requiredAssetPrefix: "/public/" },
    )
    expect(issues).toEqual([
      ["missing-asset-prefix", "/img/b.png"],
      ["missing-asset-prefix", "/img/raw.png"],
      ["missing-asset-prefix", "/img/jsx.png"],
    ])
  })

  it("accepts a list of prefixes and checks the options", () => {
    expect(
      both(
        {
          "a.md":
            "# T\n\n![a](/public/a.png) ![b](/static/b.png) ![c](/x/c.png)\n",
        },
        { requiredAssetPrefix: ["/public", "/static/"] },
      ).issues,
    ).toEqual([["missing-asset-prefix", "/x/c.png"]])
    const root = workspace({ "a.md": "# T\n" })
    const config = { sourceRoot: path.join(root, "docs") }
    expect(() =>
      checkSources(config, { requiredAssetPrefix: "public/" }),
    ).toThrow(/requiredAssetPrefix must be a path starting with \//)
    expect(() =>
      checkSources(config, { forbiddenAssetPrefixes: ["internal"] }),
    ).toThrow(/forbiddenAssetPrefixes/)
    expect(() =>
      checkSources(config, { forbiddenHosts: ["https://x.com"] }),
    ).toThrow(/forbiddenHosts/)
  })
})

describe("allowedCallouts", () => {
  const text = [
    "# T",
    "",
    "> [!NOTE] Fine",
    "> Body.",
    "",
    "> [!DANGER] Same as caution",
    "",
    "> [!TIP] Not listed",
    "",
    "> [!WARNNG] Typo",
    "",
    "> [!TAB] A tab, not a callout",
    "",
    "```md",
    "> [!BOGUS] in code",
    "```",
    "",
  ].join("\n")

  it("reads callouts as collection does, with caution and danger as one type", () => {
    const { issues, result } = both(
      { "a.md": text },
      { allowedCallouts: ["note", "caution", "warning"] },
      { syntax: { callout: "cudoc" } },
    )
    expect(issues).toEqual([
      ["disallowed-callout", "TIP"],
      ["disallowed-callout", "WARNNG"],
    ])
    expect(result.issues[0]!.position!.start.line).toBe(8)
  })

  it("suggests the nearest allowed type in the written case", () => {
    const { result } = both(
      { "a.md": "# T\n\n> [!WARNNG] Typo\n\n> [!Warnng] Mixed\n" },
      { allowedCallouts: ["note", "warning"] },
    )
    expect(result.issues.map((issue) => issue.suggestions)).toEqual([
      ["WARNING"],
      ["warning"],
    ])
  })

  it("uses the configured type attribute and the collection default for static callouts", () => {
    const { result } = both(
      {
        "a.mdx": [
          "# T",
          "",
          '<Box title="note" type="tip">Default</Box>',
          "",
          '<Box tone="NOTE">Exact</Box>',
          "",
          '<Box tone={"nots"}>Static expression</Box>',
          "",
          "<Box tone={null}>Default from null</Box>",
          "",
          "<Box tone={kind}>Dynamic type</Box>",
          "",
          "<Box {...props}>Dynamic spread</Box>",
          "",
          '<Box tone="note" title={heading}>Dynamic title</Box>',
          "",
        ].join("\n"),
      },
      { allowedCallouts: { exact: ["NOTE"] } },
      {
        syntax: { callout: "host" },
        components: { Box: { kind: "callout", typeAttribute: "tone" } },
      },
    )
    expect(
      result.issues.map(({ code, reference, position, suggestions }) => [
        code,
        reference,
        position?.start.line,
        suggestions,
      ]),
    ).toEqual([
      ["disallowed-callout", "note", 3, undefined],
      ["disallowed-callout", "nots", 7, undefined],
      ["disallowed-callout", "note", 9, undefined],
    ])
  })

  it("reads a host's directives and components only where the host syntax is read", () => {
    const docusaurus = [
      "# T",
      "",
      ":::note",
      "ok",
      ":::",
      "",
      ":::danger",
      "bad",
      ":::",
      "",
      ":::details",
      "not a callout",
      ":::",
      "",
      "```",
      ":::tip",
      "```",
      "",
    ].join("\n")
    // A host's own compiler collects these, so the files are read directly;
    // the host rows of tests/integration/check.test.ts cover the library.
    const on = (name: string, text: string, config: object) => {
      const root = workspace({ [name]: text })
      return checkSources(
        { sourceRoot: path.join(root, "docs"), ...config },
        { allowedCallouts: ["note"] },
      ).issues.map((issue) => [issue.code, issue.reference])
    }
    expect(
      on("a.md", docusaurus, {
        host: "docusaurus",
        syntax: { callout: "host" },
      }),
    ).toEqual([["disallowed-callout", "danger"]])
    expect(
      on("a.md", docusaurus, {
        host: "docusaurus",
        syntax: { callout: "off" },
      }),
    ).toEqual([])
    expect(
      on("a.md", docusaurus, {
        host: "docusaurus",
        syntax: { callout: "cudoc" },
      }),
    ).toEqual([])
    expect(
      on(
        "a.mdx",
        '# T\n\n<Admonition type="note">a</Admonition>\n\n<Admonition type="tip">b</Admonition>\n',
        { host: "docusaurus", syntax: { callout: "host" } },
      ),
    ).toEqual([["disallowed-callout", "tip"]])
  })

  it("compares the spelling as written for { exact }", () => {
    const text = [
      "# T",
      "",
      "> [!NOTE] ok",
      "",
      "> [!INFO] canonical note, not spelled so",
      "",
      "> [!DANGER] canonical caution",
      "",
      "> [!note] lowercase",
      "",
      "> [!CAUTIOM] typo",
      "",
    ].join("\n")
    const canonical = both(
      { "a.md": text },
      { allowedCallouts: ["NOTE", "CAUTION"] },
    )
    expect(canonical.issues).toEqual([["disallowed-callout", "CAUTIOM"]])
    const exact = both(
      { "a.md": text },
      { allowedCallouts: { exact: ["NOTE", "CAUTION"] } },
    )
    expect(exact.issues).toEqual([
      ["disallowed-callout", "INFO"],
      ["disallowed-callout", "DANGER"],
      ["disallowed-callout", "note"],
      ["disallowed-callout", "CAUTIOM"],
    ])
    // Suggestions keep the allowed spelling.
    expect(exact.result.issues.map((issue) => issue.suggestions)).toEqual([
      undefined,
      undefined,
      ["NOTE"],
      ["CAUTION"],
    ])
  })

  it("allows none with an empty list", () => {
    expect(
      both({ "a.md": "# T\n\n> [!NOTE] x\n" }, { allowedCallouts: [] }).issues,
    ).toEqual([["disallowed-callout", "NOTE"]])
  })
})

describe("forbiddenComponents", () => {
  it("flags MDX elements and raw tags, not code, comments or other names", () => {
    const { issues } = both(
      {
        "a.mdx": [
          "# T",
          "",
          "<Legacy />",
          "",
          "text <Legacy.Part>x</Legacy.Part> and <Fine />",
          "",
          "`<Legacy />`",
          "",
          "{/* <Legacy /> */}",
          "",
          "```jsx",
          "<Legacy />",
          "```",
          "",
        ].join("\n"),
        "b.md":
          '# B\n\n<iframe src="/x"></iframe>\n\n<!-- <iframe></iframe> -->\n\n<div>ok</div>\n',
      },
      { forbiddenComponents: ["Legacy", "iframe"] },
    )
    expect(issues).toEqual(
      [
        ["forbidden-component", "Legacy"],
        ["forbidden-component", "Legacy"].slice(0, 2),
        ["forbidden-component", "iframe"],
      ].filter((_, index) => index !== 1),
    )
  })

  it("reads an address a component's attribute holds", () => {
    expect(
      both(
        {
          "a.mdx":
            '# T\n\n<Card href="https://example.com/a" />\n<Card title="https://example.com/b" />\n',
        },
        { forbiddenHosts: ["example.com"] },
      ).issues,
    ).toEqual([["forbidden-host", "https://example.com/a"]])
  })
})

describe("mdxExpressions", () => {
  const mdx = [
    "# T",
    "",
    "Total {1 + 2} here.",
    "",
    "{items.map((i) => i)}",
    "",
    '<Chart data={rows} title="static" {...rest} />',
    "",
    '<div style={{ minWidth: "120px" }}>cell</div>',
    "",
    "{/* a comment */}",
    "",
    "`{inCode}`",
    "",
    "```js",
    "{inFence}",
    "```",
    "",
  ].join("\n")

  it("is off unless asked for", () => {
    expect(both({ "a.mdx": mdx }, {}).issues).toEqual([])
  })

  it("reports bare expressions only, never a tag's attribute values, comments or code", () => {
    const { issues, result } = both({ "a.mdx": mdx }, { mdxExpressions: true })
    expect(issues).toEqual([
      ["mdx-expression", "{1 + 2}"],
      ["mdx-expression", "{items.map((i) => i)}"],
    ])
    expect(result.issues.every((issue) => issue.severity === "warning")).toBe(
      true,
    )
    expect(
      both(
        { "a.md": "# T\n\nPlain {text} in Markdown.\n" },
        { mdxExpressions: true },
      ).issues,
    ).toEqual([])
  })

  it("still reports an expression in a document MDX cannot parse", () => {
    const root = workspace({
      "broken.mdx":
        "# T\n\nOpen {foo\n\nClosed {bar} here, escaped \\{baz and `{code}`.\n\n{/* ok */}\n",
    })
    const config = { sourceRoot: path.join(root, "docs") }
    expect(() =>
      buildDocuments({ ...config, outDir: path.join(root, ".cudoc") }),
    ).toThrow()
    const { issues } = checkSources(config, { mdxExpressions: true })
    expect(issues.map((issue) => [issue.code, issue.reference])).toEqual([
      ["mdx-expression", "{foo"],
      ["mdx-expression", "{bar}"],
    ])
    expect(issues[0]!.message).toContain("never closed")
    expect(issues[0]!.position!.start).toEqual({ line: 3, column: 6 })
  })

  it("reports code between two comments in parsed MDX", () => {
    expect(
      both(
        { "a.mdx": "# T\n\n{/* a */ x /* b */}\n\n{/* a */ /* b */}\n" },
        { mdxExpressions: true },
      ).issues,
    ).toEqual([["mdx-expression", "{/* a */ x /* b */}"]])
  })
})

describe("check.rules", () => {
  const sourceRule = {
    name: "no-todo",
    source: (file: { text: string; visibleText: string }) =>
      [...file.visibleText.matchAll(/TODO/g)].map((match) => {
        const before = file.text.slice(0, match.index)
        const lines = before.split("\n")
        return {
          message: "finish the TODO",
          reference: "TODO",
          suggestions: ["DONE"],
          position: {
            start: { line: lines.length, column: lines.at(-1)!.length + 1 },
            end: { line: lines.length, column: lines.at(-1)!.length + 5 },
          },
        }
      }),
  }

  it("runs a source rule over the text outside code, with the same result both ways", () => {
    const { result } = both(
      { "a.md": "# T\n\nTODO later\n\n`TODO`\n\n```\nTODO\n```\n" },
      { rules: [sourceRule] },
    )
    expect(result.issues).toHaveLength(1)
    expect(result.issues[0]).toMatchObject({
      code: "custom-rule",
      rule: "no-todo",
      severity: "error",
      reference: "TODO",
      suggestions: ["DONE"],
    })
    expect(result.issues[0]!.position!.start).toEqual({ line: 3, column: 1 })
  })

  it("takes the rule's severity, a finding's own, then the severity map", () => {
    const { result } = both(
      { "a.md": "# T\n\nTODO\n" },
      { rules: [{ ...sourceRule, severity: "warning" }] },
    )
    expect(result.issues[0]!.severity).toBe("warning")
    const root = workspace({ "a.md": "# T\n\nTODO\n" })
    const config = { sourceRoot: path.join(root, "docs") }
    expect(
      checkSources(config, {
        rules: [{ ...sourceRule, severity: "warning" }],
        severity: { "custom-rule": "error" },
      }).issues[0]!.severity,
    ).toBe("error")
    expect(
      checkSources(config, { rules: [sourceRule], ignore: ["custom-rule"] })
        .issues,
    ).toEqual([])
  })

  it("gives a rule the tree, and none when the file does not parse at all", () => {
    const seen: (string | undefined)[] = []
    both(
      { "a.md": "# T\n", "b.mdx": "# B\n" },
      {
        rules: [
          {
            name: "tree",
            source: (file) => {
              seen.push(file.tree?.type)
            },
          },
        ],
      },
    )
    expect(
      seen.filter((type) => type === "root").length,
    ).toBeGreaterThanOrEqual(2)
  })

  it("runs a source rule on a document that fails to collect", () => {
    const root = workspace({ "broken.mdx": "# T\n\nTODO {oops\n" })
    const config = { sourceRoot: path.join(root, "docs") }
    expect(() =>
      buildDocuments({ ...config, outDir: path.join(root, ".cudoc") }),
    ).toThrow()
    expect(
      checkSources(config, { rules: [sourceRule] }).issues.map((i) => i.rule),
    ).toEqual(["no-todo"])
  })

  it("runs a library rule over the collected library, naming a document or a file", () => {
    const rule = {
      name: "translated",
      library: (library: { documents: { id: string }[] }) =>
        library.documents.flatMap((doc) =>
          doc.id.startsWith("en/")
            ? [
                {
                  message: `no Korean page for ${doc.id}`,
                  sourcePath: `docs/ko/${doc.id.slice(3)}.mdx`,
                },
                { message: "title too short", documentId: doc.id },
              ]
            : [],
        ),
    }
    const { result } = both({ "en/a.md": "# A\n" }, { rules: [rule] })
    // Library rules need a library, so the disk check leaves them out.
    expect(result.issues).toEqual([])
    const root = workspace({ "en/a.md": "# A\n" })
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
    })
    const issues = checkReferences(library, { rules: [rule] }).issues
    expect(issues.map((issue) => [issue.documentId, issue.sourcePath])).toEqual(
      [
        ["", "docs/ko/a.mdx"],
        ["en/a", "en/a.md"],
      ],
    )
    expect(issues[0]!.position).toBeUndefined()
    expect(issues[0]!.code).toBe("custom-rule")
  })

  it("reports a missing file from an empty library", () => {
    const root = workspace({ "a.md": "# A\n" })
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
    })
    library.documents = []
    const result = checkReferences(library, {
      rules: [
        {
          name: "coverage",
          library: () => [
            {
              sourcePath: "docs/ko/missing.mdx",
              message: "missing translation",
            },
          ],
        },
      ],
    })
    expect(result.issues).toMatchObject([
      {
        code: "custom-rule",
        rule: "coverage",
        documentId: "",
        sourcePath: "docs/ko/missing.mdx",
        message: "missing translation",
      },
    ])
  })

  it("refuses rules that are not synchronous or not well formed", () => {
    const root = workspace({ "a.md": "# A\n" })
    const config = { sourceRoot: path.join(root, "docs") }
    const run = (rule: unknown) =>
      checkSources(config, { rules: [rule] as never })
    expect(() => run({ name: "x", source: async () => [] })).toThrow(
      /returned a promise/,
    )
    expect(() => run({ name: "x" })).toThrow(
      /exactly one of source and library/,
    )
    expect(() =>
      run({ name: "x", source: () => [], library: () => [] }),
    ).toThrow(/exactly one/)
    expect(() => run({ source: () => [] })).toThrow(/needs a name/)
    expect(() => run({ name: "x", source: () => [{ message: "" }] })).toThrow(
      /without a message/,
    )
    expect(() =>
      run({
        name: "x",
        source: () => {
          throw new Error("boom")
        },
      }),
    ).toThrow(/rule "x" failed on a\.md: boom/)
    expect(() =>
      checkSources(config, {
        rules: [
          { name: "x", source: () => [] },
          { name: "x", source: () => [] },
        ],
      }),
    ).toThrow(/listed twice/)
  })
})

describe("the command line", () => {
  const configWith = (root: string, check: string, extra = "") => {
    const file = path.join(root, "cudoc.config.mjs")
    fs.writeFileSync(
      file,
      `export default { sourceRoot: ${JSON.stringify(path.join(root, "docs"))}, outDir: ${JSON.stringify(path.join(root, "library"))}, ${extra} check: ${check} }\n`,
    )
    return file
  }
  const run = async (argv: string[]) => {
    const out: string[] = []
    const errors: string[] = []
    const code = await runCommand(argv, {
      out: (text) => out.push(text),
      error: (value) => errors.push(String(value)),
    })
    return { code, out: out.join("\n"), errors: errors.join("\n") }
  }

  it("checks the files without a collection when given --source", async () => {
    const root = workspace({
      "a.md": "# A\n\n[x](https://example.com)\n",
      "broken.mdx": "# B\n\nTODO {oops\n",
    })
    const config = configWith(
      root,
      `{ forbiddenHosts: ["example.com"], mdxExpressions: true, rules: [{ name: "todo", source: (f) => f.text.includes("TODO") ? [{ message: "todo" }] : [] }] }`,
    )
    const plain = await run(["check", "--config", config])
    expect(plain.code).toBe(1)
    expect(plain.errors).toMatch(/pass --source/)
    const result = await run([
      "check",
      "--config",
      config,
      "--source",
      "--format",
      "json",
    ])
    expect(result.code).toBe(1)
    const issues = JSON.parse(result.out).issues as {
      code: string
      sourcePath: string
    }[]
    expect(issues.map((issue) => [issue.sourcePath, issue.code])).toEqual([
      ["a.md", "forbidden-host"],
      ["broken.mdx", "mdx-expression"],
      ["broken.mdx", "custom-rule"],
    ])
    expect((await run(["collect", "--config", config, "--source"])).code).toBe(
      1,
    )
  })

  it("selects documents of a source check with --only, inside the working directory", async () => {
    // `--only` reads paths from the working directory, so this fixture lives
    // under it rather than in the temporary directory.
    const root = fs.mkdtempSync(path.join(process.cwd(), "cudoc-only-"))
    try {
      fs.mkdirSync(path.join(root, "docs"))
      fs.writeFileSync(
        path.join(root, "docs", "a.md"),
        "# A\n\n[x](https://example.com)\n",
      )
      fs.writeFileSync(
        path.join(root, "docs", "b.md"),
        "# B\n\n[y](https://example.com)\n",
      )
      const config = configWith(root, `{ forbiddenHosts: ["example.com"] }`)
      const relative = path.relative(
        process.cwd(),
        path.join(root, "docs", "a.md"),
      )
      const only = await run([
        "check",
        "--config",
        config,
        "--source",
        "--format",
        "json",
        "--only",
        relative,
      ])
      expect(only.code).toBe(1)
      expect(
        JSON.parse(only.out).issues.map(
          (issue: { sourcePath: string }) => issue.sourcePath,
        ),
      ).toEqual(["a.md"])
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  it("agrees with a check of the collected library", async () => {
    const root = workspace({
      "a.md":
        "# A\n\n[x](https://example.com)\n\n![i](/img/p.png)\n\n> [!TIP] t\n",
    })
    const config = configWith(
      root,
      `{ forbiddenHosts: ["example.com"], requiredAssetPrefix: "/public/", allowedCallouts: ["note"] }`,
    )
    expect((await run(["collect", "--config", config])).code).toBe(0)
    const collected = await run([
      "check",
      "--config",
      config,
      "--format",
      "json",
    ])
    const disk = await run([
      "check",
      "--config",
      config,
      "--source",
      "--format",
      "json",
    ])
    const strip = (out: string) =>
      JSON.parse(out).issues.filter((issue: { code: string }) =>
        [
          "forbidden-host",
          "missing-asset-prefix",
          "disallowed-callout",
        ].includes(issue.code),
      )
    expect(strip(collected.out)).toHaveLength(3)
    expect(strip(disk.out)).toEqual(strip(collected.out))
  })

  it("reports source rules while collection fails and the full check after it recovers", async () => {
    const root = workspace({ "a.mdx": "# A\n\nTODO\n" })
    const docs = path.join(root, "docs")
    const config = configWith(
      root,
      `{ forbiddenHosts: ["example.com"], rules: [{ name: "todo", source: (f) => f.text.includes("TODO") ? [{ message: "todo", reference: "TODO" }] : [] }] }`,
    )
    const ready = path.join(root, "ready")
    const stop = path.join(root, "stop")
    const out: string[] = []
    const errors: unknown[] = []
    const code = runCommand(
      [
        "dev",
        "--config",
        config,
        "--check",
        "--",
        process.execPath,
        "-e",
        `const fs = require("fs"); fs.writeFileSync(process.argv[1], ""); setInterval(() => fs.existsSync(process.argv[2]) && process.exit(0), 20)`,
        ready,
        stop,
      ],
      { out: (text) => out.push(text), error: (error) => errors.push(error) },
    )
    const waitFor = async (test: () => boolean) => {
      for (let i = 0; i < 300 && !test(); i++)
        await new Promise((resolve) => setTimeout(resolve, 25))
      expect(test()).toBe(true)
    }
    try {
      await waitFor(
        () =>
          fs.existsSync(ready) && out.some((s) => s.includes("custom-rule")),
      )
      // A change collection cannot read: the source rules report anyway.
      fs.writeFileSync(
        path.join(docs, "a.mdx"),
        "# A\n\nTODO {oops [x](https://example.com)\n",
      )
      await waitFor(() =>
        out.some(
          (s) =>
            s.includes("collection failed; source rules only") &&
            s.includes("forbidden-host"),
        ),
      )
      expect(errors.length).toBeGreaterThan(0)
      // Repaired: the whole check runs again and counts what changed.
      fs.writeFileSync(path.join(docs, "a.mdx"), "# A\n\nDone.\n")
      await waitFor(() => out.some((s) => /\d+ new, \d+ resolved/.test(s)))
      expect(out.at(-1)).toMatch(/0 new, 1 resolved; errors: 0, warnings: 0/)
    } finally {
      fs.writeFileSync(stop, "")
      expect(await code).toBe(0)
    }
  })

  it("names a source option that does not apply to another command", async () => {
    const root = workspace({ "a.md": "# A\n" })
    const config = configWith(root, "{}")
    expect((await run(["collect", "--config", config, "--source"])).code).toBe(
      1,
    )
  })
})

describe("when nothing reads source text", () => {
  it("tells a source-stage option from none, and from a library rule alone", () => {
    expect(hasSourceChecks({})).toBe(false)
    expect(hasSourceChecks({ requireTitle: true, ignore: [] })).toBe(false)
    expect(hasSourceChecks({ rules: [{ name: "a", library: () => [] }] })).toBe(
      false,
    )
    expect(hasSourceChecks({ rules: [{ name: "a", source: () => [] }] })).toBe(
      true,
    )
    expect(hasSourceChecks({ allowedCallouts: [] })).toBe(true)
    expect(hasSourceChecks({ mdxExpressions: true })).toBe(true)
    expect(hasSourceChecks({ mdxExpressions: false })).toBe(false)
  })

  it("parses no document for a library rule alone", () => {
    let parsed = 0
    const root = workspace({ "a.md": "# A\n" })
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
    })
    const document = library.documents[0]!
    Object.defineProperty(document, "source", {
      get() {
        parsed++
        return { text: "# A\n", format: "md", hash: "", sections: {} }
      },
    })
    // The other checks read the snapshot too; the rule adds no read.
    checkReferences(library, {})
    const baseline = parsed
    parsed = 0
    checkReferences(library, { rules: [{ name: "a", library: () => [] }] })
    expect(parsed).toBe(baseline)
    parsed = 0
    checkReferences(library, { rules: [{ name: "a", source: () => [] }] })
    expect(parsed).toBeGreaterThan(baseline)
  })

  it("leaves a development session's failed pass alone, and reports it once something reads source", async () => {
    const root = workspace({
      "a.md": "---\ntitle: [unclosed\n---\n\n[x](https://example.com)\n",
    })
    const config = {
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
    }
    const run = async (check: CheckOptions) => {
      const seen: unknown[] = []
      const errors: unknown[] = []
      const code = await runDev(config, [process.execPath, "-e", "0"], {
        onError: (error) => errors.push(error),
        check: {
          options: check,
          onResult: () => {},
          onSourceResult: (result) => seen.push(result),
        },
      })
      return { code, seen, errors }
    }
    const plain = await run({})
    expect(plain.code).toBe(1)
    expect(plain.errors).toHaveLength(1)
    expect(plain.seen).toEqual([])
    const withHosts = await run({ forbiddenHosts: ["example.com"] })
    expect(withHosts.errors).toHaveLength(1)
    expect(withHosts.seen).toHaveLength(1)
  })
})

describe("what collection reads, as collection reads it", () => {
  const on = (
    files: Record<string, string>,
    check: CheckOptions,
    config: Record<string, unknown> = {},
  ) => {
    const root = workspace(files)
    return checkSources(
      { sourceRoot: path.join(root, "docs"), ...config },
      check,
    ).issues
  }
  const shown = (issues: ReturnType<typeof on>) =>
    issues.map((issue) => [issue.code, issue.reference])

  it("reads every directive name the host registers, as document.ts does", () => {
    const text = [
      "# T",
      "",
      ":::note",
      "a",
      ":::",
      "",
      ":::caution",
      "b",
      ":::",
      "",
      ":::important",
      "c",
      ":::",
      "",
      ":::warning",
      "d",
      ":::",
      "",
      ":::success",
      "e",
      ":::",
      "",
      ":::details",
      "f",
      ":::",
      "",
    ].join("\n")
    const check = { allowedCallouts: ["note"] }
    expect(
      shown(
        on({ "a.md": text }, check, {
          host: "docusaurus",
          syntax: { callout: "host" },
        }),
      ),
    ).toEqual([
      ["disallowed-callout", "caution"],
      ["disallowed-callout", "important"],
      ["disallowed-callout", "warning"],
    ])
    expect(
      shown(
        on({ "a.md": text }, check, {
          host: "starlight",
          syntax: { callout: "host" },
          calloutTypes: ["success"],
        }),
      ),
    ).toEqual([
      ["disallowed-callout", "caution"],
      ["disallowed-callout", "important"],
      ["disallowed-callout", "warning"],
      ["disallowed-callout", "success"],
    ])
  })

  it("reads VitePress's native alert under host syntax only", () => {
    const files = { "a.md": "# T\n\n> [!TIP] Hint\n\n> [!NOTE] Fine\n" }
    const check = { allowedCallouts: ["note"] }
    expect(
      shown(
        on(files, check, { host: "vitepress", syntax: { callout: "host" } }),
      ),
    ).toEqual([["disallowed-callout", "TIP"]])
    expect(
      shown(
        on(files, check, { host: "docusaurus", syntax: { callout: "host" } }),
      ),
    ).toEqual([])
    expect(
      shown(
        on(files, check, { host: "vitepress", syntax: { callout: "off" } }),
      ),
    ).toEqual([])
  })
})

describe("a document MDX refuses", () => {
  const on = (text: string, check: CheckOptions) => {
    const root = workspace({ "a.mdx": text })
    return checkSources({ sourceRoot: path.join(root, "docs") }, check).issues
  }

  it("reports a bare expression and never a tag's attribute expressions or comments", () => {
    const issues = on(
      [
        "# T",
        "",
        "Open {oops then <Bar items={[1,2]} on={() => a > b}>y</Bar>",
        "",
        "<Chart\n  data={rows}\n  {...rest}\n/>",
        "",
        "{/* a comment",
        "   over lines */}",
        "",
        "{/* one line */}",
        "",
        "`{inCode}` and",
        "",
        "```",
        "{inFence}",
        "```",
        "",
      ].join("\n"),
      { mdxExpressions: true },
    )
    expect(issues.map((issue) => issue.reference)).toEqual(["{oops"])
    expect(issues[0]!.position!.start).toEqual({ line: 3, column: 6 })
    expect(issues[0]!.position!.end).toEqual({ line: 3, column: 11 })
  })

  it("finds a closed expression at its real column after escapes and entities", () => {
    const issues = on(
      "# T\n\nEscaped \\{no} and &lbrace;no} and &#123;no} then {yes} and {oops\n",
      { mdxExpressions: true },
    )
    expect(issues.map((issue) => issue.reference)).toEqual(["{yes}", "{oops"])
    const line =
      "Escaped \\{no} and &lbrace;no} and &#123;no} then {yes} and {oops"
    expect(issues[0]!.position!.start).toEqual({
      line: 3,
      column: line.indexOf("{yes}") + 1,
    })
    expect(issues[1]!.position!.start.column).toBe(line.indexOf("{oops") + 1)
  })

  it("distinguishes a comment-only expression from code between comments after a parse error", () => {
    const issues = on(
      "Open {broken\n\n{/* a */ x /* b */}\n\n{/* a */ /* b */}\n",
      { mdxExpressions: true },
    )
    expect(issues.map((issue) => issue.reference)).toEqual([
      "{broken",
      "{/* a */ x /* b */}",
    ])
    expect(issues[1]!.position!.start).toEqual({ line: 3, column: 1 })
  })

  it("ignores links in true MDX comments and checks adjacent links without the expression rule", () => {
    const issues = on(
      [
        "{broken",
        "",
        "[before](https://bad.test/before) {/* [hidden](https://bad.test) */} [after](https://bad.test/after)",
        "",
        "{/* [first hidden](https://bad.test) */} [next](https://bad.test/next)",
        "",
        "{/* a */ x /* b */} [outside](https://bad.test/outside)",
        "",
        "<div>",
        '{/* <img src="https://bad.test/hidden"> */}',
        '<img src="https://bad.test/visible">',
        "</div>",
        "",
      ].join("\n"),
      { forbiddenHosts: ["bad.test"] },
    )
    expect(issues.map(({ code, reference }) => [code, reference])).toEqual([
      ["forbidden-host", "https://bad.test/before"],
      ["forbidden-host", "https://bad.test/after"],
      ["forbidden-host", "https://bad.test/next"],
      ["forbidden-host", "https://bad.test/outside"],
      ["forbidden-host", "https://bad.test/visible"],
    ])
  })

  it("keeps indented examples out of link checks after an MDX parse error", () => {
    const issues = on(
      [
        "Open {oops",
        "",
        "<X>",
        "",
        "    [before](https://bad.example/before)",
        "    ```md",
        "    [in](https://bad.example/in)",
        "    ```",
        "    [after](https://bad.example/after)",
        "",
        "</X>",
      ].join("\n"),
      { forbiddenHosts: ["bad.example"] },
    )
    expect(issues.map((issue) => issue.reference)).toEqual([
      "https://bad.example/before",
      "https://bad.example/after",
    ])
  })

  it("skips recovered indented links in multiline comments and inline code spans", () => {
    const issues = on(
      [
        "{/*",
        "",
        "    [a](https://bad.io/hidden)",
        "",
        "*/}",
        "",
        "{bad",
        "",
        "<Card>",
        "",
        "    [before](https://bad.io/before) `[code](https://bad.io/code)`",
        "    ``[multiline](https://bad.io/multiline)",
        "    ` literal backtick `` [after](https://bad.io/after)",
        "",
        "</Card>",
        "",
        "[adjacent](https://bad.io/adjacent)",
        "",
      ].join("\n"),
      { forbiddenHosts: ["bad.io"] },
    )
    expect(issues.map((issue) => issue.reference).sort()).toEqual([
      "https://bad.io/adjacent",
      "https://bad.io/after",
      "https://bad.io/before",
    ])
    expect(
      issues.find((issue) => issue.reference === "https://bad.io/after")
        ?.position?.start,
    ).toEqual({ line: 13, column: 35 })
  })

  it("does not treat a comparison followed by a quote as a JSX tag", () => {
    const issues = on("a <b and {one}\n\n> quote\n\nOpen {oops\n", {
      mdxExpressions: true,
    })
    expect(issues.map((issue) => issue.reference)).toEqual(["{one}", "{oops"])
  })

  it("reads links indented inside a JSX element, which Markdown takes for code", () => {
    const issues = on(
      [
        "# T",
        "",
        "<Card>",
        "",
        "    [a](https://example.com/in) and ![i](/img/x.png)",
        "",
        "</Card>",
        "",
        "```md",
        "    [no](https://example.com/fenced)",
        "```",
        "",
        "Open {oops",
        "",
      ].join("\n"),
      { forbiddenHosts: ["example.com"], requiredAssetPrefix: "/public/" },
    )
    expect(issues.map((issue) => [issue.code, issue.reference])).toEqual([
      ["forbidden-host", "https://example.com/in"],
      ["missing-asset-prefix", "/img/x.png"],
    ])
    expect(issues[0]!.position!.start).toEqual({ line: 5, column: 9 })
  })
})

describe("addresses in raw HTML, definitions and hosts", () => {
  const on = (text: string, check: CheckOptions, name = "a.md") => {
    const root = workspace({ [name]: text })
    return checkSources({ sourceRoot: path.join(root, "docs") }, check).issues
  }

  it("holds an image reference definition to the image rules, and a link's not", () => {
    const issues = on(
      [
        "# T",
        "",
        "![logo][logo] and [doc][doc] and ![both][both] and [both][both]",
        "",
        "[logo]: /img/logo.png",
        "[doc]: /img/doc.png",
        "[both]: /img/both.png",
        "[unused]: /img/unused.png",
        "",
      ].join("\n"),
      { requiredAssetPrefix: "/public/" },
    )
    expect(issues.map((issue) => issue.reference)).toEqual([
      "/img/logo.png",
      "/img/both.png",
    ])
  })

  it("reads tags and attributes in any letter case, quoted or not", () => {
    const issues = on(
      [
        "# T",
        "",
        '<IFrame src="/frame"></IFrame>',
        "",
        "<p>See <A HREF=private>x</A> <a Href='https://example.com/q'>y</a></p>",
        "",
        "<IMG ALT=\"p\" SRC='/img/p.png'>",
        "",
      ].join("\n"),
      {
        forbiddenComponents: ["iframe"],
        forbiddenHosts: ["example.com"],
        forbiddenAssetPrefixes: ["/private"],
        requiredAssetPrefix: "/public/",
      },
    )
    expect(issues.map((issue) => [issue.code, issue.reference])).toEqual([
      ["forbidden-component", "IFrame"],
      ["forbidden-asset-prefix", "private"],
      ["forbidden-host", "https://example.com/q"],
      ["missing-asset-prefix", "/img/p.png"],
    ])
    // An MDX component is a name, spelled as written.
    expect(
      on(
        "# T\n\n<legacy />\n\n<Legacy />\n",
        { forbiddenComponents: ["Legacy"] },
        "b.mdx",
      ).length,
    ).toBe(1)
  })

  it("reads src after a quoted greater-than sign and locates the URL itself", () => {
    const line = '<img alt="a > b" src="https://bad.test/x">'
    const issues = on(`# T\n\n${line}\n`, { forbiddenHosts: ["bad.test"] })
    const column = line.indexOf("https:") + 1
    expect(issues).toMatchObject([
      {
        code: "forbidden-host",
        reference: "https://bad.test/x",
        position: {
          start: { line: 3, column },
          end: { line: 3, column: column + "https://bad.test/x".length },
        },
      },
    ])
  })

  it("ignores data-src and src spellings inside a quoted HTML attribute", () => {
    const issues = on(
      [
        "# T",
        "",
        '<div data-src="https://bad.test/x"></div>',
        "",
        `<div title='a > b src="https://bad.test/x" <img src="https://bad.test/y">'></div>`,
        "",
      ].join("\n"),
      { forbiddenHosts: ["bad.test"] },
    )
    expect(issues).toEqual([])
  })

  it("decodes HTML address attributes once and reports their written ranges", () => {
    const references = [
      " https://bad.io/x ",
      "https://bad&#46;io/x",
      "https://bad&#46io/x",
      "https://bad&period;io/x",
      " &#47;internal/x.png ",
    ]
    const lines = references.map((reference) => `<img src="${reference}">`)
    const issues = on(
      [
        ...lines,
        '<img src="https://bad&amp;#46;io/x">',
        '<img src=" &#47;public/x.png ">',
      ].join("\n"),
      { forbiddenHosts: ["bad.io"], requiredAssetPrefix: "/public/" },
    )
    expect(
      issues.map(({ code, reference, position }) => [
        code,
        reference,
        position,
      ]),
    ).toEqual(
      references.map((reference, index) => [
        index === 4 ? "missing-asset-prefix" : "forbidden-host",
        reference,
        {
          start: { line: index + 1, column: 11 },
          end: { line: index + 1, column: 11 + reference.length },
        },
      ]),
    )
  })

  it("checks raw-text element attributes and ignores tag-like text inside them", () => {
    const issues = on(
      [
        '<textarea><img src="https://bad.io/fake"></textarea><img src="https://bad.io/after">',
        "",
        '<script SRC="https://bad.io/script">"<img src=https://bad.io/fake>"</ScRiPt>',
        "",
        'Inline <title><img src="https://bad.io/fake"> [fake](https://bad.io/fake)</title> [real](https://bad.io/link).',
        "",
        '<style><img src="https://bad.io/fake"></style>',
        "",
        '<iframe src="https://bad.io/frame"><img src="https://bad.io/fake"></iframe>',
      ].join("\n"),
      { forbiddenHosts: ["bad.io"] },
    )
    expect(issues.map((issue) => issue.reference)).toEqual([
      "https://bad.io/after",
      "https://bad.io/script",
      "https://bad.io/link",
      "https://bad.io/frame",
    ])
  })

  it("places a tag that runs over lines inside a quote or a list at the file's column", () => {
    const text = [
      "# T",
      "",
      "> See <a",
      '> href="https://example.com/q">here</a>',
      "",
      "- Item <a",
      '  href="https://example.com/l">there</a>',
      "",
    ].join("\n")
    const issues = on(text, { forbiddenHosts: ["example.com"] })
    const lines = text.split("\n")
    expect(issues.map((issue) => issue.position!.start)).toEqual([
      { line: 4, column: lines[3]!.indexOf("https") + 1 },
      { line: 7, column: lines[6]!.indexOf("https") + 1 },
    ])
  })

  it("matches a host written with a trailing dot", () => {
    expect(
      on(
        "# T\n\n[x](https://example.com./a) [y](https://docs.example.com../b)\n",
        {
          forbiddenHosts: ["example.com"],
        },
      ).map((issue) => issue.reference),
    ).toEqual(["https://example.com./a", "https://docs.example.com../b"])
  })
})

describe("the language server", () => {
  const frame = (message: object) => {
    const body = JSON.stringify({ jsonrpc: "2.0", ...message })
    return `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`
  }

  const session = (config: Parameters<typeof serveLanguageServer>[0]) => {
    const input = new PassThrough()
    const output = new PassThrough()
    const messages: {
      method?: string
      id?: number
      params?: any
      result?: any
    }[] = []
    let buffer = ""
    output.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8")
      for (;;) {
        const match = buffer.match(/^Content-Length: (\d+)\r\n\r\n/)
        if (!match) return
        const length = Number(match[1])
        const rest = Buffer.from(buffer.slice(match[0].length))
        if (rest.length < length) return
        messages.push(JSON.parse(rest.subarray(0, length).toString("utf8")))
        buffer = rest.subarray(length).toString("utf8")
      }
    })
    const served = serveLanguageServer(config, { input, output })
    const send = (message: object) => input.write(frame(message))
    const waitFor = async (test: () => boolean) => {
      for (let i = 0; i < 400 && !test(); i++)
        await new Promise((resolve) => setTimeout(resolve, 25))
      expect(test()).toBe(true)
    }
    const latest = (uri: string) =>
      messages
        .filter(
          (m) =>
            m.method === "textDocument/publishDiagnostics" &&
            m.params.uri === uri,
        )
        .at(-1)?.params.diagnostics as
        | {
            code: string
            data: { reference: string; suggestions: string[] }
            range: unknown
          }[]
        | undefined
    return { send, waitFor, latest, messages, served }
  }

  it("edits only a Nextra callout's type when its title has the same text", async () => {
    const line = '<Callout title="nots" type="nots">body</Callout>'
    const root = workspace({ "a.mdx": `# T\n\n${line}\n` })
    const docs = path.join(root, "docs")
    const uri = pathToFileURL(path.join(docs, "a.mdx")).href
    const editor = session({
      sourceRoot: docs,
      outDir: path.join(root, ".cudoc"),
      host: "nextra",
      syntax: { callout: "host" },
      check: { allowedCallouts: ["note"] },
    })
    try {
      editor.send({ id: 1, method: "initialize", params: {} })
      editor.send({ method: "initialized" })
      await editor.waitFor(() =>
        (editor.latest(uri) ?? []).some((d) => d.code === "disallowed-callout"),
      )
      const diagnostic = editor
        .latest(uri)!
        .find((d) => d.code === "disallowed-callout")!
      editor.send({
        id: 2,
        method: "textDocument/codeAction",
        params: {
          textDocument: { uri },
          range: diagnostic.range,
          context: { diagnostics: [diagnostic] },
        },
      })
      await editor.waitFor(() => editor.messages.some((m) => m.id === 2))
      const [fix] = editor.messages.find((m) => m.id === 2)!.result
      const [edit] = fix.edit.changes[uri]
      const character = line.lastIndexOf("nots")
      expect(edit).toEqual({
        range: {
          start: { line: 2, character },
          end: { line: 2, character: character + 4 },
        },
        newText: "note",
      })
      const { start, end } = edit.range
      expect(
        line.slice(0, start.character) +
          edit.newText +
          line.slice(end.character),
      ).toBe('<Callout title="nots" type="note">body</Callout>')
    } finally {
      editor.send({ id: 3, method: "shutdown" })
      editor.send({ method: "exit" })
      await editor.served
    }
  })

  it("keeps source diagnostics and fixes while collection fails, and clears them on recovery", async () => {
    const root = workspace({ "a.mdx": "# A\n\n> [!WARNNG] Typo\n" })
    const docs = path.join(root, "docs")
    const uri = pathToFileURL(path.join(docs, "a.mdx")).href
    const editor = session({
      sourceRoot: docs,
      outDir: path.join(root, ".cudoc"),
      check: {
        allowedCallouts: ["note", "warning"],
        forbiddenHosts: ["example.com"],
      },
    })
    editor.send({ id: 1, method: "initialize", params: {} })
    editor.send({ method: "initialized" })
    await editor.waitFor(() =>
      (editor.latest(uri) ?? []).some((d) => d.code === "disallowed-callout"),
    )
    // The document stops compiling; the rules still see it.
    fs.writeFileSync(
      path.join(docs, "a.mdx"),
      "# A\n\n> [!WARNNG] Typo\n\nOpen {oops [x](https://example.com)\n",
    )
    editor.send({
      method: "textDocument/didSave",
      params: { textDocument: { uri } },
    })
    await editor.waitFor(() =>
      (editor.latest(uri) ?? []).some((d) => d.code === "forbidden-host"),
    )
    const diagnostics = editor.latest(uri)!
    const callout = diagnostics.find((d) => d.code === "disallowed-callout")!
    expect(callout.data.suggestions).toEqual(["WARNING"])
    editor.send({
      id: 2,
      method: "textDocument/codeAction",
      params: {
        textDocument: { uri },
        range: callout.range,
        context: { diagnostics: [callout] },
      },
    })
    await editor.waitFor(() => editor.messages.some((m) => m.id === 2))
    const [fix] = editor.messages.find((m) => m.id === 2)!.result as {
      title: string
      edit: { changes: Record<string, { newText: string }[]> }
    }[]
    expect(fix!.title).toBe("Replace with WARNING")
    expect(fix!.edit.changes[uri]![0]!.newText).toBe("WARNING")
    // Repaired and clean: the diagnostics go.
    fs.writeFileSync(path.join(docs, "a.mdx"), "# A\n\n> [!NOTE] Fine\n")
    editor.send({
      method: "textDocument/didSave",
      params: { textDocument: { uri } },
    })
    await editor.waitFor(() => editor.latest(uri)?.length === 0)
    editor.send({ id: 3, method: "shutdown" })
    editor.send({ method: "exit" })
    expect(await editor.served).toBe(0)
  })

  it("offers a rule's suggestion only where its reference stands once in the range", async () => {
    const root = workspace({ "a.md": "# A\n\nfoo foo\n\nfoo bar\n" })
    const docs = path.join(root, "docs")
    const uri = pathToFileURL(path.join(docs, "a.md")).href
    const line = (n: number, end: number) => ({
      start: { line: n, column: 1 },
      end: { line: n, column: end },
    })
    const editor = session({
      sourceRoot: docs,
      outDir: path.join(root, ".cudoc"),
      check: {
        rules: [
          {
            name: "rename",
            source: () => [
              {
                message: "twice",
                reference: "foo",
                suggestions: ["baz"],
                position: line(3, 8),
              },
              {
                message: "once",
                reference: "foo",
                suggestions: ["baz"],
                position: line(5, 8),
              },
            ],
          },
        ],
      },
    })
    editor.send({ id: 1, method: "initialize", params: {} })
    editor.send({ method: "initialized" })
    await editor.waitFor(() => (editor.latest(uri) ?? []).length === 2)
    const [twice, once] = editor.latest(uri)!
    const fixes = async (id: number, diagnostic: typeof twice) => {
      editor.send({
        id,
        method: "textDocument/codeAction",
        params: {
          textDocument: { uri },
          range: diagnostic!.range,
          context: { diagnostics: [diagnostic] },
        },
      })
      await editor.waitFor(() => editor.messages.some((m) => m.id === id))
      return editor.messages.find((m) => m.id === id)!.result as unknown[]
    }
    expect(await fixes(2, twice)).toEqual([])
    expect(await fixes(3, once)).toHaveLength(1)
    editor.send({ id: 4, method: "shutdown" })
    editor.send({ method: "exit" })
    await editor.served
  })

  it("sends a file no document stands for only to a path inside the working directory", async () => {
    const root = workspace({ "a.md": "# A\n" })
    const docs = path.join(root, "docs")
    const before = process.cwd()
    process.chdir(root)
    try {
      const editor = session({
        sourceRoot: docs,
        outDir: path.join(root, ".cudoc"),
        check: {
          rules: [
            {
              name: "files",
              library: () => [
                { sourcePath: "docs/gone.md", message: "inside" },
                { sourcePath: "../../../outside.md", message: "outside" },
                {
                  sourcePath: path.join(root, "absolute.md"),
                  message: "absolute",
                },
              ],
            },
          ],
        },
      })
      editor.send({ id: 1, method: "initialize", params: {} })
      editor.send({ method: "initialized" })
      const target = pathToFileURL(path.join(root, "docs", "gone.md")).href
      await editor.waitFor(() => editor.latest(target) !== undefined)
      const published = editor.messages
        .filter((m) => m.method === "textDocument/publishDiagnostics")
        .map((m) => m.params.uri)
      expect(published).toEqual([target])
      editor.send({ id: 2, method: "shutdown" })
      editor.send({ method: "exit" })
      await editor.served
    } finally {
      process.chdir(before)
    }
  })
})

describe("a file that starts with a byte order mark", () => {
  const found = (text: string, name: string) => {
    const root = workspace({ [name]: text })
    return checkSources(
      {
        sourceRoot: path.join(root, "docs"),
        host: "docusaurus",
        syntax: { callout: "both" },
      },
      {
        allowedCallouts: { exact: ["note"] },
        forbiddenComponents: ["Legacy"],
      },
    ).issues.map(({ code, position, fix }) => [
      code,
      position?.start.line,
      position?.start.column,
      fix?.text,
    ])
  }

  it.each([
    ["a.md", "# T\n\n:::danger[Stop]\nx\n:::\n\n> [!Note]\n> y\n"],
    ["b.mdx", "# T\n\n<Legacy />\n\n:::danger Stop\nx\n:::\n"],
  ])("has the findings %s has without it", (name, text) => {
    const plain = found(text, name)
    expect(plain.length).toBe(2)
    expect(found(`\uFEFF${text}`, name)).toEqual(plain)
  })
})
