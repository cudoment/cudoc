/**
 * Reference checking against each host's own compiler.
 *
 * The checker reads a collected library, so what it sees is whatever the host
 * compiler produced: its heading ids, its links, its source snapshot. A host
 * that slugs differently, resolves link destinations during rendering, or
 * strips front matter before parsing gives the checker a different tree for the
 * same Markdown. Each case is therefore asserted per host rather than once.
 *
 * Adding a diagnostic means adding one row to `CASES`. It then runs on every
 * installed host, including any host added to `hosts.ts` afterwards.
 */

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, it, expect, beforeAll, afterAll } from "vitest"
import { buildDocumentsAsync } from "@cudoment/cudoc/node/library"
import type { Library } from "@cudoment/cudoc/node/library"
import type { DocumentNode } from "@cudoment/cudoc/document"
import { checkReferences, checkSources } from "@cudoment/cudoc/node/check"
import { prepareEmbeds } from "@cudoment/cudoc/node/prepare-embeds"
import type {
  CheckOptions,
  CheckResult,
  ReferenceIssueCode,
} from "@cudoment/cudoc/node/check"
import { HOST_CASES, OPTIONS } from "./hosts.js"

/** The document every case links into. Anchors here are explicit and stable. */
const TARGET = [
  "# Reference (#reference)",
  "",
  "## Limits (#limits)",
  "",
  "Body.",
  "",
  "## Repeated",
  "",
  "First.",
  "",
  "## Repeated",
  "",
  "Second.",
  "",
].join("\n")

/** A 1×1 PNG header, which every host's image reader accepts. */
const PNG = (() => {
  const bytes = Buffer.alloc(33)
  bytes.write("\x89PNG\r\n\x1a\n", 0, "latin1")
  bytes.writeUInt32BE(13, 8)
  bytes.write("IHDR", 12, "latin1")
  bytes.writeUInt32BE(1, 16)
  bytes.writeUInt32BE(1, 20)
  return bytes
})()

type Case = {
  /** The diagnostic this document is written to produce. */
  code: ReferenceIssueCode
  markdown: string
  severity?: "error" | "warning"
  /** Files beside `reference.md` and `subject.md`, by name under the root. */
  files?: Record<string, string | Buffer>
  /** Checker options the diagnostic needs. */
  options?: CheckOptions
  /** Library paths collection marks private. */
  private?: string[]
  /** The document reported, when it is not `subject`. */
  documentId?: string
  /** The diagnostic names a whole document or a file, so it has no place. */
  unplaced?: true
  /** Extra assertions beyond the code appearing exactly once. */
  also?: (result: CheckResult) => void
}

/**
 * Whether the options set an embed policy, which the check judges from what
 * preparation took, so a case with one cannot pass without its preparation.
 */
const setsPolicy = (options: CheckOptions | undefined) =>
  options !== undefined &&
  (["embedSources", "embedTabs", "embedComponents", "severity"] as const).some(
    (key) => options[key] !== undefined,
  )

/** Two languages told apart by a file suffix, as `guide.ko.md`. */
const TRANSLATIONS: CheckOptions["translations"] = [
  { code: "en" },
  { code: "ko", suffix: ".ko" },
]

const CASES: Case[] = [
  {
    code: "missing-anchor",
    markdown: "# A (#a)\n\n[typo](reference.md#limit)\n",
    also: (result) => {
      // Real anchor names rather than a guess, so an author can see the fix.
      expect(result.issues[0]!.available).toContain("limits")
      // As the source spells it, whatever form the host stored the link in,
      // so an editor's quick fix finds it.
      expect(result.issues[0]!.reference).toBe("reference.md#limit")
    },
  },
  {
    code: "missing-document",
    markdown: "# A (#a)\n\n[gone](nowhere.md)\n",
    also: (result) => {
      expect(result.issues[0]!.reference).toBe("nowhere.md")
    },
  },
  {
    code: "missing-asset",
    markdown: "# A (#a)\n\n![gone](./missing.png)\n",
  },
  {
    code: "missing-embed-source",
    markdown: "# A (#a)\n\n```cudoc-embed\nsources: [ghost.md]\n```\n",
  },
  {
    code: "missing-embed-anchor",
    markdown:
      "# A (#a)\n\n```cudoc-embed\nsources: [reference.md#nosuch]\n```\n",
  },
  {
    code: "empty-anchor",
    markdown: "# A (#)\n\ntext\n",
  },
  {
    // Docusaurus and Nextra rename the second heading `same-1` before the
    // tree is stored; the source still holds the repeat, and the issue
    // stands on its marker on every host.
    code: "duplicate-anchor",
    markdown: "# A (#a)\n\n## One (#same)\n\nx\n\n## Two (#same)\n\ny\n",
    also: (result) => {
      expect(result.issues[0]!.position?.start).toMatchObject({
        line: 7,
        column: 8,
      })
      expect(result.issues[0]!.reference).toBe("(#same)")
    },
  },
  {
    code: "unstable-anchor-link",
    severity: "warning",
    markdown: "# A (#a)\n\n[moves](reference.md#repeated-1)\n",
  },
  {
    code: "invalid-embed-spec",
    markdown:
      '# A (#a)\n\n```cudoc-embed\nsources: [reference.md#limits]\nreplace:\n  - find: "a"\n    replace: "b"\n    regexp: true\n```\n',
    also: (result) => {
      // The typo is named. It used to pass, turning the pattern into a literal.
      expect(result.issues[0]!.message).toContain('unknown key "regexp"')
    },
  },
  {
    code: "empty-embed-cell",
    severity: "warning",
    markdown:
      "# A (#a)\n\n```cudoc-embed\nsources: [reference.md#limits]\nrender:\n  type: table\n  columns:\n    - { header: Field, value: { row: 1, column: 0 } }\n```\n",
    also: (result) => {
      // What was asked for and what the section has, so a wrong coordinate
      // reads differently from a missing table.
      expect(result.issues[0]!.message).toContain("expected table 0")
      expect(result.issues[0]!.message).toContain("found 0 tables")
    },
  },
  {
    code: "unmatched-embed-replacement",
    severity: "warning",
    markdown:
      '# A (#a)\n\n```cudoc-embed\nsources: [reference.md#limits]\nreplace:\n  - find: "was reworded away"\n    replace: "x"\n```\n',
  },
  {
    code: "unreplaceable-embed-section",
    // The quote's `>` stays on the lines after the heading, so the section's
    // text compiled on its own would be a quote again.
    // Another heading follows in the quote, so the reason is the marks
    // themselves on every host, not the end of the quote.
    markdown:
      "# A (#a)\n\n> ## Quote (#quote)\n>\n> Alpha\n>\n> ## Next (#next)\n>\n> Gamma\n\n```cudoc-embed\nsources: [subject.md#quote]\nreplace:\n  - find: Alpha\n    replace: Beta\n```\n",
    also: (result) => {
      expect(result.issues[0]!.message).toContain(
        "subject#quote starts inside a quote, and the `>` marks stay on the lines after its heading",
      )
    },
  },
  {
    code: "unmatched-tree-order",
    severity: "warning",
    // The tree's first level is the reference document alone.
    markdown:
      "# A (#a)\n\n```cudoc-embed\nsources: [reference.md]\nrender:\n  type: tree\n  order: [Nowhere, ...]\n```\n",
    also: (result) => {
      expect(result.issues[0]!.message).toContain('order names "Nowhere"')
      expect(result.issues[0]!.available).toEqual(["Reference"])
      // On the entry's line inside the fence.
      expect(result.issues[0]!.position?.start).toEqual({
        line: 7,
        column: 11,
      })
    },
  },
  {
    code: "private-embed-source",
    severity: "warning",
    markdown:
      "# A (#a)\n\n```cudoc-embed\nsources: [reference.md#limits]\n```\n",
    private: ["reference.md"],
  },
  {
    code: "excluded-embed-source",
    markdown:
      "# A (#a)\n\n```cudoc-embed\nsources: [reference.md#limits]\n```\n",
    options: {
      embedSources: [{ sources: ["reference.md"], from: ["other/**"] }],
    },
    also: (result) => {
      expect(result.issues[0]!.reference).toBe("reference.md#limits")
    },
  },
  {
    code: "embed-crosses-tabs",
    // The copied section holds a whole group of tabs.
    markdown: "# A (#a)\n\n```cudoc-embed\nsources: [tabs.md#setup]\n```\n",
    files: {
      "tabs.md":
        "# Tabs (#tabs)\n\n## Setup (#setup)\n\n> [!TAB] One\n> First.\n\n> [!TAB] Two\n> Second.\n",
    },
    options: { embedTabs: "single" },
  },
  {
    code: "disallowed-embed-component",
    // A host that cannot read MDX refuses the source, which also stops it.
    markdown: "# A (#a)\n\n```cudoc-embed\nsources: [widget.mdx#live]\n```\n",
    files: {
      "widget.mdx":
        "# W (#w)\n\n## Live (#live)\n\n{/* For authors only. */}\n\n<Chart data={points} />\n",
    },
    options: { embedComponents: ["Table"] },
    also: (result) => {
      expect(result.issues[0]!.message).toContain("<Chart>")
      expect(result.issues[0]!.message).not.toContain("Expression")
    },
  },
  {
    code: "duplicate-embed-section",
    severity: "warning",
    // The second copy puts Limits on the page again.
    markdown:
      "# A (#a)\n\n```cudoc-embed\nsources: [reference.md#limits]\n```\n\n```cudoc-embed\nsources: [reference.md#limits]\n```\n",
    also: (result) => {
      expect(result.issues[0]!.reference).toBe("embed block 2")
      expect(result.issues[0]!.message).toContain("reference#limits")
    },
  },
  {
    code: "cyclic-embed",
    // The document embeds itself whole, so the copy holds the block again.
    markdown: "# A (#a)\n\n```cudoc-embed\nsources: [subject.md]\n```\n",
    also: (result) => {
      expect(result.issues[0]!.message).toContain("subject#* -> subject#*")
    },
  },
  {
    code: "table-column-count",
    markdown: "# A (#a)\n\n| a | b |\n| - | - |\n| 1 | 2 | 3 |\n",
    also: (result) => {
      expect(result.issues[0]!.position?.start).toEqual({ line: 5, column: 1 })
    },
  },
  {
    code: "table-unclosed-code",
    markdown: "# A (#a)\n\n| a | b |\n| - | - |\n| `x | y |\n",
    also: (result) => {
      expect(result.issues[0]!.position?.start).toEqual({ line: 5, column: 3 })
    },
  },
  {
    code: "path-case-mismatch",
    markdown: "# A (#a)\n\n[limits](Reference.md#limits)\n",
    also: (result) => {
      expect(result.issues[0]!.suggestions).toEqual(["reference.md#limits"])
    },
  },
  {
    code: "missing-translation",
    severity: "warning",
    markdown: "# A (#a)\n",
    files: { "reference.ko.md": TARGET },
    options: { translations: TRANSLATIONS },
    also: (result) => {
      expect(result.issues[0]!.reference).toBe("subject.ko")
    },
  },
  {
    code: "translation-anchor-mismatch",
    severity: "warning",
    markdown: "# A (#a)\n",
    files: {
      "reference.ko.md": TARGET,
      // A generated anchor differs between languages by nature.
      "subject.ko.md": "# 가 (#a)\n\n## 나 (#b)\n\n## 다른 제목\n",
    },
    options: { translations: TRANSLATIONS },
    also: (result) => {
      expect(result.issues[0]!.message).toContain("#b")
      expect(result.issues[0]!.message).not.toContain("제목")
    },
  },
  {
    code: "translation-visibility",
    severity: "warning",
    markdown: "# A (#a)\n",
    files: { "reference.ko.md": TARGET, "subject.ko.md": "# 가 (#a)\n" },
    private: ["subject.ko.md"],
    options: { translations: TRANSLATIONS },
  },
  {
    code: "invalid-anchor-format",
    severity: "warning",
    // Every host's slugger keeps this id as written, so the pattern sees it;
    // the generated `step-3` is no anchor the author chose.
    markdown: "# A (#a)\n\n## Step (#step-2)\n\n## Step 3\n",
    options: { anchorPattern: "[a-z]+(?:-[a-z]+)*" },
  },
  {
    code: "missing-title",
    severity: "warning",
    markdown: "Introduction.\n\n[limits](reference.md#limits)\n",
    options: { requireTitle: true },
  },
  {
    code: "empty-alt",
    severity: "warning",
    markdown: "# A (#a)\n\n![](./picture.png)\n",
    files: { "picture.png": PNG },
    options: { requireAlt: true },
  },
  {
    code: "undefined-variable",
    markdown: "# A (#a)\n\nVersion (=sdk.versoin).\n",
    also: (result) => {
      expect(result.issues[0]!.suggestions).toEqual(["(=sdk.version)"])
    },
  },
  {
    code: "undefined-link-reference",
    severity: "warning",
    markdown: "# A (#a)\n\nThe [rules][retry-rule].\n",
    also: (result) => {
      expect(result.issues[0]!.suggestions).toEqual(["[retry-rules]"])
    },
  },
  {
    code: "unmatched-table-note",
    severity: "warning",
    markdown:
      "# A (#a)\n\n| Field | Required |\n| ----- | -------- |\n| title | X\\*      |\n",
    also: (result) => {
      expect(result.issues[0]!.reference).toBe("X*")
    },
  },
  {
    code: "unused-asset",
    severity: "warning",
    markdown: "# A (#a)\n\n![Used](./used.png)\n",
    files: { "used.png": PNG, "unused.png": PNG },
    options: { unusedAssets: ["docs/*.png"] },
    documentId: "",
    unplaced: true,
    also: (result) => {
      expect(result.issues[0]!.sourcePath).toBe("docs/unused.png")
    },
  },
  {
    code: "forbidden-host",
    markdown: "# A (#a)\n\n[out](https://blocked.example.org/page)\n",
    options: { forbiddenHosts: ["blocked.example.org"] },
    also: (result) => {
      expect(result.issues[0]!.reference).toBe(
        "https://blocked.example.org/page",
      )
      expect(result.issues[0]!.position?.start.line).toBe(3)
    },
  },
  {
    code: "forbidden-asset-prefix",
    markdown: "# A (#a)\n\n[file](/internal/file.zip)\n",
    options: { forbiddenAssetPrefixes: ["/internal/"] },
    also: (result) => {
      expect(result.issues.map((issue) => issue.reference)).toContain(
        "/internal/file.zip",
      )
    },
  },
  {
    code: "missing-asset-prefix",
    // An `<img>` reads the same in raw HTML and in MDX.
    markdown: '# A (#a)\n\n<img src="/img/p.png" alt="p" />\n',
    options: { requiredAssetPrefix: "/public/" },
    also: (result) => {
      expect(result.issues[0]!.reference).toBe("/img/p.png")
    },
  },
  {
    code: "disallowed-callout",
    markdown: "# A (#a)\n\n> [!TIP] Tip\n> Body.\n",
    options: { allowedCallouts: ["note", "warning"] },
    also: (result) => {
      expect(result.issues[0]!.reference).toBe("TIP")
    },
  },
  {
    code: "forbidden-component",
    markdown: '# A (#a)\n\n<iframe src="/frame"></iframe>\n',
    options: { forbiddenComponents: ["iframe"] },
  },
  {
    code: "custom-rule",
    severity: "warning",
    markdown: "# A (#a)\n\nBody.\n",
    options: {
      rules: [
        {
          name: "only-subject",
          severity: "warning",
          source: (file) =>
            file.id === "subject" ? [{ message: "found the subject" }] : [],
        },
      ],
    },
    also: (result) => {
      expect(result.issues[0]!.rule).toBe("only-subject")
    },
  },
]

/**
 * Where an embed's error lands in pages of different shapes. The checker finds
 * the fence in the source text, so the host's tree has to name the same
 * blocks, in the same order, with the same text.
 */
const PLACED: {
  shape: string
  markdown: string
  at: { line: number; column: number }
}[] = [
  {
    shape: "after front matter",
    markdown:
      "---\ntitle: A\n---\n\n# A (#a)\n\n```cudoc-embed\nsources: [missing.md\n```\n",
    at: { line: 8, column: 21 },
  },
  {
    shape: "in a list item after an embed in a callout",
    markdown:
      "# A (#a)\n\n> [!NOTE]\n> ```cudoc-embed\n> sources: [reference.md#limits]\n> ```\n\n- A list item\n\n  ```cudoc-embed\n  sources: [missing.md\n  ```\n",
    at: { line: 11, column: 23 },
  },
  {
    shape: "after an embed shown in an indented example",
    markdown:
      "# A (#a)\n\n    ```cudoc-embed\n    sources: [x.md]\n    ```\n\n```cudoc-embed\nsources: [missing.md\n```\n",
    at: { line: 8, column: 21 },
  },
  {
    shape: "inside a container",
    markdown:
      "# A (#a)\n\n:::tip\n\n```cudoc-embed\nsources: [missing.md\n```\n\n:::\n",
    at: { line: 6, column: 21 },
  },
]

/**
 * A document with nothing wrong, present in every run as a control. The
 * marker in a heading link's title and the one in a comment are no anchors.
 */
const CLEAN =
  '# Clean (#clean)\n\n[fine](reference.md#limits)\n\n## [Section](#clean "Version (v2) (#clean)")\n\n<!--\n## Old (#clean)\n-->\n'

for (const host of HOST_CASES) {
  const suite = host.compiler ? describe : describe.skip
  suite(`${host.name}: reference checking`, () => {
    let workspace: string
    type Attempt =
      | { result: CheckResult; library: Library; unprepared?: string }
      | { rejected: string }
    const results = new Map<ReferenceIssueCode, Attempt>()
    const placed = new Map<string, Attempt>()
    let clean: CheckResult
    let duplicate: { result: CheckResult; library: Library }
    let component: Attempt
    let imported: Awaited<ReturnType<typeof attempt>>
    let rewrittenComponent: Attempt
    let rewrittenCycle: Attempt
    let tree: Attempt
    let referenced: Attempt
    let laidOut: Attempt

    let scenario = 0
    const collect = async (
      files: Record<string, string | Buffer>,
      setup: Pick<Case, "options" | "private"> = {},
    ) => {
      // Each scenario gets fresh directories. The library path must not exist
      // yet: collection refuses to publish over a directory it does not own.
      const id = `case-${++scenario}`
      const source = path.join(workspace, id, "docs")
      fs.mkdirSync(source, { recursive: true })
      for (const [name, content] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(source, name)), { recursive: true })
        fs.writeFileSync(path.join(source, name), content)
      }
      const compile = await host.compiler!()
      const library = await buildDocumentsAsync({
        ...OPTIONS,
        sourceRoot: source,
        outDir: path.join(workspace, id, "library"),
        host: host.host,
        compilerId: `${host.name}-check`,
        // The context is passed through untouched so the format collection
        // derived from the extension survives: one case deliberately writes an
        // `.mdx` document, and a host told to compile it as Markdown would
        // never produce the component that case is about.
        async compiler(text, context) {
          return compile(text, context)
        },
        ...(setup.private ? { private: setup.private } : {}),
      })
      // The embed policies read what preparation took with the host's own
      // compiler. A case whose embed cannot resolve has no preparation, as
      // collection would publish none; the check reports that embed itself.
      // A case that sets a policy needs the preparation to judge it, so its
      // failure is kept for the case to fail on.
      let unprepared: string | undefined
      const prepared = await prepareEmbeds(
        library,
        path.join(workspace, id, "library"),
      ).catch((error: Error) => {
        if (setsPolicy(setup.options)) unprepared = error.message
        return undefined
      })
      // Patterns for unreferenced files are read from the working directory.
      const cwd = process.cwd()
      process.chdir(path.join(workspace, id))
      try {
        return {
          result: checkReferences(library, setup.options, prepared),
          library,
          ...(unprepared === undefined ? {} : { unprepared }),
        }
      } finally {
        process.chdir(cwd)
      }
    }

    /**
     * Collection, or the reason the host refused it.
     *
     * Hosts disagree about how much they tolerate. Docusaurus's MDX loader
     * throws on an image that does not resolve, so a document the checker would
     * report never compiles there at all. Refusing early is a legitimate
     * answer, and the assertion below accepts either.
     */
    const attempt = async (
      files: Record<string, string | Buffer>,
      setup?: Pick<Case, "options" | "private">,
    ) => {
      try {
        return await collect(files, setup)
      } catch (error) {
        return { rejected: (error as Error).message }
      }
    }

    beforeAll(async () => {
      workspace = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-check-"))
      // Each case gets its own library: one document's errors must not mask
      // another's, and a duplicate anchor used to stop collection entirely.
      for (const entry of CASES)
        results.set(
          entry.code,
          await attempt(
            {
              "reference.md": TARGET,
              "subject.md": entry.markdown,
              ...entry.files,
            },
            entry,
          ),
        )
      for (const entry of PLACED)
        placed.set(
          entry.shape,
          await attempt({
            "reference.md": TARGET,
            "subject.md": entry.markdown,
          }),
        )
      clean = (await collect({ "reference.md": TARGET, "subject.md": CLEAN }))
        .result
      duplicate = await collect({
        "reference.md": TARGET,
        "subject.md":
          "# A (#a)\n\n## One (#same)\n\nx\n\n## Two (#same)\n\ny\n",
      })
      component = await attempt({
        "widget.mdx":
          "# W (#w)\n\n## Live (#live)\n\n<Chart data={points} />\n",
        "subject.md":
          "# A (#a)\n\n```cudoc-embed\nsources: [widget.mdx#live]\n```\n",
      })
      imported = await attempt({
        "widget.mdx":
          'import Chart from "./chart.jsx"\n\n# W (#w)\n\n## Live (#live)\n\n<Chart data={points} />\n',
        "subject.md":
          "# A (#a)\n\n```cudoc-embed\nsources: [widget.mdx#live]\n```\n",
      })
      rewrittenComponent = await attempt({
        "widget.mdx":
          'import Chart from "./chart.jsx"\n\n# W (#w)\n\n## Live (#live)\n\n<Chart data={points} />\n',
        "subject.md":
          '# A (#a)\n\n```cudoc-embed\nsources: [widget.mdx#live]\nreplace:\n  - find: "<Chart data={points} />"\n    replace: "A chart of the week."\n```\n',
      })
      rewrittenCycle = await attempt({
        "reference.md": TARGET,
        "loop.md":
          "# L (#l)\n\n## Loop (#loop)\n\n```cudoc-embed\nsources: [reference.md#limits]\n```\n",
        "subject.md":
          "# A (#a)\n\n```cudoc-embed\nsources: [loop.md#loop]\nreplace:\n  - find: reference.md#limits\n    replace: subject.md\n```\n",
      })
      tree = await attempt({
        "reference.md": TARGET,
        "subject.md":
          "# A (#a)\n\n```cudoc-embed\nsources: [/ghost/, reference.md#nosuch, reference]\nrender: { type: tree }\n```\n",
      })
      referenced = await attempt(
        {
          "reference.md": TARGET,
          "subject.md":
            "# A (#a)\n\n![][logo] and [the guide][guide] and [the limits][limits].\n\n[logo]: ./picture.png\n[guide]: ./nosuch.md\n[limits]: reference.md#nosuch\n",
          "picture.png": PNG,
        },
        { options: { requireAlt: true } },
      )
      // The fixture options lay out `Prerequisites` under `Requirements`.
      laidOut = await attempt({
        "subject.md":
          "# A (#a)\n\n##### Requirements (#requirements)\n\n| Method | >>  | Prerequisites                                                      |\n| ------ | --- | ------------------------------------------------------------------ |\n| GET    | v1  | - Account<br>- Verified email<br>- Access token<br>- Registered scope |\n| ^^     | v2  | Token†                                                             |\n",
      })
    }, 120_000)

    afterAll(() => fs.rmSync(workspace, { recursive: true, force: true }))

    it("checks a reference-style link and image through their definitions", () => {
      // remark hosts store the references and markdown-it hosts the links
      // and images they resolved to; either way each is checked once, at the
      // definition that spells its address.
      expect(referenced).not.toHaveProperty("rejected")
      const { result } = referenced as { result: CheckResult }
      expect(
        result.issues.map((issue) => [
          issue.code,
          issue.reference,
          issue.position?.start.line,
        ]),
      ).toEqual([
        ["empty-alt", "./picture.png", 5],
        ["missing-document", "./nosuch.md", 6],
        ["missing-anchor", "reference.md#nosuch", 7],
      ])
    })

    it("merges and checks the notes of a table a layout rule rebuilds", () => {
      expect(laidOut).not.toHaveProperty("rejected")
      const { result, library } = laidOut as {
        result: CheckResult
        library: Library
      }
      const walk = (node: DocumentNode): DocumentNode[] => [
        node,
        ...(node.children ?? []).flatMap(walk),
      ]
      const tree = library.documents.find((doc) => doc.id === "subject")!.tree
      const nodes = walk(tree as unknown as DocumentNode)
      // Rebuilt as elements: the header's Method spans the merged column,
      // and Prerequisites the two it is split into.
      expect(nodes.some((node) => node.type === "table")).toBe(false)
      expect(
        nodes
          .filter((node) => node.data?.hName === "th")
          .map((node) => [
            walk(node)
              .map((child) => child.value ?? "")
              .join(""),
            node.data?.hProperties?.colSpan,
          ]),
      ).toEqual([
        ["Method", "2"],
        ["Prerequisites", "2"],
      ])
      const words = nodes
        .filter((node) => node.type === "text")
        .map((node) => node.value!.trim())
      expect(words).toContain("Method")
      expect(words).not.toContain(">>")
      expect(words).not.toContain("^^")
      expect(
        result.issues.map((issue) => [
          issue.code,
          issue.reference,
          issue.position?.start.line,
        ]),
      ).toEqual([["unmatched-table-note", "Token†", 8]])
    })

    it("checks distinct note markers but allows a general note", async () => {
      const attempted = await collect({
        "reference.md": TARGET,
        "subject.md": [
          "# A (#a)",
          "",
          "| Field | Quota |",
          "| ----- | ----- |",
          "| Free  | 100   |",
          "",
          "\\* Subject to change.",
          "",
          "| Field | Quota |",
          "| ----- | ----- |",
          "| Pro   | 200   |",
          "",
          "\\* Applies to apps.",
          "",
          "\\*\\* Applies to APIs.",
          "",
        ].join("\n"),
      })
      expect(
        attempted.result.issues
          .filter((issue) => issue.code === "unmatched-table-note")
          .map((issue) => issue.reference),
      ).toEqual(["*", "**"])
    })

    it("reports nothing for a document whose references all resolve", () => {
      expect(clean.issues).toEqual([])
      expect(clean.documentCount).toBe(2)
    })

    for (const entry of CASES)
      it(`reports ${entry.code}`, () => {
        const attempted = results.get(entry.code)!
        // A host that refuses to compile the document has already stopped the
        // problem, which is the outcome the diagnostic exists to produce.
        if ("rejected" in attempted) {
          expect(attempted.rejected).toBeTruthy()
          return
        }
        // A policy judged without the preparation it reads is no verdict.
        expect(attempted.unprepared).toBeUndefined()
        const result = attempted.result
        const matching = result.issues.filter(
          (issue) => issue.code === entry.code,
        )
        for (const issue of matching)
          expect(issue.message).not.toContain("cannot be judged")

        expect(
          matching,
          `got ${JSON.stringify(result.issues.map((i) => i.code))}`,
        ).toHaveLength(1)
        expect(matching[0]!.severity).toBe(entry.severity ?? "error")
        expect(matching[0]!.documentId).toBe(entry.documentId ?? "subject")
        // A coordinate recovered from the source, not a stale stored position.
        if (entry.unplaced) expect(matching[0]!.position).toBeUndefined()
        else expect(matching[0]!.position?.start.line).toBeGreaterThan(0)
        entry.also?.({ ...result, issues: matching })
      })

    for (const entry of PLACED)
      it(`places an embed error ${entry.shape}`, () => {
        const attempted = placed.get(entry.shape)!
        expect(attempted).not.toHaveProperty("rejected")
        const { issues } = (attempted as { result: CheckResult }).result
        expect(issues.map((issue) => issue.code)).toEqual([
          "invalid-embed-spec",
        ])
        expect(issues[0]!.position?.start).toEqual(entry.at)
      })

    it("never lets two headings keep one anchor between them", () => {
      // Docusaurus and Nextra run a slug-shaped heading id through their
      // slugger after cudoc, so a duplicate explicit anchor is disambiguated
      // before it reaches the tree; the checker reads the repeat from the
      // source there. The other hosts keep the ids cudoc settled. Either way
      // the document must not ship two headings that answer to the same
      // anchor, and the author hears of the repeat once.
      const subject = duplicate.library.documents.find(
        (doc) => doc.id === "subject",
      )!
      const walk = (node: DocumentNode): DocumentNode[] => [
        node,
        ...(node.children ?? []).flatMap(walk),
      ]
      const ids = walk(subject.tree as unknown as DocumentNode)
        .filter((node) => node.type === "heading")
        .map((node) => node.data?.hProperties?.id)
        .filter((id): id is string => typeof id === "string")
      const reported = duplicate.result.issues.filter(
        (issue) => issue.code === "duplicate-anchor",
      )

      expect(ids).toEqual(
        host.name === "nextra" || host.name === "docusaurus"
          ? ["a", "same", "same-1"]
          : ["a", "same", "same"],
      )
      expect(reported).toHaveLength(1)
      expect(reported[0]!.position?.start.line).toBe(7)
    })

    it("compares independently named translation groups", async () => {
      const { result } = await collect(
        {
          "docs/en/guide.md": "# Guide (#guide)\n\n## Setup (#setup)\n",
          "docs/ko/guide.md": "# 가이드 (#guide)\n",
          "terms/en/guide.md": "# Terms (#terms)\n",
          "terms/ko/guide.md": "# 용어 (#terms)\n",
          "terms/en/only.md": "# Only (#only)\n",
        },
        {
          options: {
            translationGroups: [
              {
                name: "docs",
                languages: [
                  { code: "en", prefix: "docs/en/" },
                  { code: "ko", prefix: "docs/ko/" },
                ],
              },
              {
                name: "terms",
                languages: [
                  { code: "en", prefix: "terms/en/" },
                  { code: "ko", prefix: "terms/ko/" },
                ],
              },
            ],
          },
        },
      )
      expect(
        result.issues.map(({ code, documentId, reference }) => [
          code,
          documentId,
          reference,
        ]),
      ).toEqual(
        expect.arrayContaining([
          ["translation-anchor-mismatch", "docs/ko/guide", "docs/en/guide"],
          ["missing-translation", "terms/en/only", "terms/ko/only"],
        ]),
      )
      expect(result.issues).toHaveLength(2)
    })

    it("reports bare MDX expressions where the host reads MDX, and never a tag's attributes", async () => {
      const mdx = await attempt(
        {
          "reference.md": TARGET,
          "page.mdx":
            '# P (#p)\n\nTotal {1 + 2}.\n\n<div style={{ minWidth: "120px" }}>cell</div>\n\n{/* note */}\n',
        },
        { options: { mdxExpressions: true } },
      )
      // The markdown-it hosts have no MDX and refuse the document at collection.
      if ("rejected" in mdx) {
        expect(mdx.rejected).toMatch(/mdx/i)
        return
      }
      const found = mdx.result.issues.filter(
        (issue) => issue.code === "mdx-expression",
      )
      expect(found.map((issue) => issue.reference)).toEqual(["{1 + 2}"])
      expect(found[0]!.severity).toBe("warning")
    })

    it("agrees with the files on disk for every source-stage case, and still reports when collection fails", async () => {
      const sourceCodes = [
        "forbidden-host",
        "forbidden-asset-prefix",
        "missing-asset-prefix",
        "disallowed-callout",
        "forbidden-component",
        "custom-rule",
      ]
      for (const entry of CASES.filter((row) =>
        sourceCodes.includes(row.code),
      )) {
        const found = results.get(entry.code)!
        if ("rejected" in found) continue
        const dir = [...fs.readdirSync(workspace)]
          .filter((name) => name.startsWith("case-"))
          .map((name) => path.join(workspace, name))
          .find(
            (candidate) =>
              fs.existsSync(path.join(candidate, "docs", "subject.md")) &&
              fs.readFileSync(
                path.join(candidate, "docs", "subject.md"),
                "utf8",
              ) === entry.markdown,
          )!
        const onDisk = checkSources(
          {
            sourceRoot: path.join(dir, "docs"),
            host: host.host,
            syntax: OPTIONS.syntax,
            calloutTypes: OPTIONS.calloutTypes,
          },
          entry.options,
        )
        const shown = (issues: typeof onDisk.issues) =>
          issues
            .filter((issue) => issue.code === entry.code)
            .map((issue) => [issue.sourcePath, issue.reference, issue.position])
        expect(shown(onDisk.issues), entry.code).toEqual(
          shown(found.result.issues),
        )
        expect(shown(onDisk.issues).length, entry.code).toBeGreaterThan(0)
      }
      // A document the host cannot compile does not hide them.
      const root = path.join(workspace, "failed")
      fs.mkdirSync(path.join(root, "docs"), { recursive: true })
      fs.writeFileSync(
        path.join(root, "docs", "broken.mdx"),
        "# B\n\nOpen {oops [x](https://blocked.example.org/)\n",
      )
      const failed = checkSources(
        { sourceRoot: path.join(root, "docs"), host: host.host },
        { forbiddenHosts: ["blocked.example.org"], mdxExpressions: true },
      )
      expect(failed.issues.map((issue) => issue.code).sort()).toEqual([
        "forbidden-host",
        "mdx-expression",
      ])
    })

    it("never lets an embed copy a component without saying so", () => {
      // Hosts reach this from opposite directions. The markdown-it hosts have
      // no MDX to parse and refuse the document outright, which stops the
      // problem at collection. The MDX hosts compile it, so the component
      // really does land in the copy and the checker has to name it. Both are
      // acceptable; a host that collects it and stays silent is not, because
      // the failure would then surface only at HTML export.
      if ("rejected" in component) {
        expect(component.rejected).toMatch(/mdx/i)
        return
      }
      const reported = component.result.issues.filter(
        (issue) => issue.code === "unportable-embed-component",
      )

      expect(reported).toHaveLength(1)
      expect(reported[0]!.severity).toBe("warning")
      expect(reported[0]!.message).toContain("<Chart>")
    })

    it("never lets an embed copy a component whose import stays behind", () => {
      // The same two directions as above. On an MDX host the import is real,
      // the copy would land in a document without it, and the checker has to
      // say so before the page fails to render.
      if ("rejected" in imported) {
        expect(imported.rejected).toMatch(/mdx/i)
        return
      }
      const reported = imported.result.issues.filter(
        (issue) => issue.code === "imported-embed-component",
      )

      expect(reported).toHaveLength(1)
      expect(reported[0]!.severity).toBe("error")
      expect(reported[0]!.message).toContain("<Chart>")
      expect(reported[0]!.message).toContain("subject has no such import")
    })

    it("inspects the copy a replace rule rewrote, not the section as collected", () => {
      // The rule turns the component into prose, so the copy the build
      // splices in carries nothing to report. The checker has only the
      // standalone compiler here, as `cudoc check` does, and reads the
      // rewritten section with this host's options.
      if ("rejected" in rewrittenComponent) {
        expect(rewrittenComponent.rejected).toMatch(/mdx/i)
        return
      }
      expect(rewrittenComponent.library.compiler).toBeUndefined()
      expect(rewrittenComponent.result.issues).toEqual([])
    })

    it("reports the sources of a tree that name nothing", () => {
      if ("rejected" in tree) throw new Error(tree.rejected)
      expect(
        tree.result.issues.map((issue) => [issue.code, issue.reference]),
      ).toEqual([
        ["missing-embed-source", "/ghost/"],
        ["missing-embed-anchor", "reference.md#nosuch"],
      ])
      expect(tree.result.issues[0]!.message).toContain(
        "no documents in folder /ghost/",
      )
      expect(tree.result.issues[1]!.available).toContain("limits")
    })

    it("follows a cycle that only the rewritten copy makes", () => {
      // `loop.md#loop` embeds the reference; the rule points that nested
      // embed back at the subject, which embeds the loop again.
      if ("rejected" in rewrittenCycle) throw new Error(rewrittenCycle.rejected)
      const cycles = rewrittenCycle.result.issues.filter(
        (issue) => issue.code === "cyclic-embed",
      )
      expect(cycles.map((issue) => issue.documentId)).toEqual(["subject"])
      expect(cycles[0]!.message).toContain(
        "loop#loop -> subject#* -> loop#loop",
      )
    })
  })
}

/**
 * Docusaurus's MDX takes an HTML comment that the standalone compiler
 * refuses. A page that copies such a document and points its nested embed at
 * a private one shows that private content, and only the preparation, made
 * with the host's compiler, knows it.
 */
const docusaurus = HOST_CASES.find((host) => host.name === "docusaurus")!
;(docusaurus.compiler ? describe : describe.skip)(
  "docusaurus: embed policies read the host's preparation",
  () => {
    it("reports the private source a replaced nested embed copies", async () => {
      const workspace = fs.mkdtempSync(
        path.join(os.tmpdir(), "cudoc-check-host-"),
      )
      try {
        const source = path.join(workspace, "docs")
        fs.mkdirSync(source)
        const fence = (body: string) => "```cudoc-embed\n" + body + "\n```\n"
        const files: Record<string, string> = {
          "secret.mdx": "# Secret (#secret)\n\nSECRET_BODY\n",
          "open.mdx": "# Open (#open)\n\nOPEN_BODY\n",
          "mid.mdx":
            "# Mid (#mid)\n\n<!-- for authors -->\n\n" +
            fence("sources: [open.mdx]"),
          "page.mdx":
            "# Page (#page)\n\n" +
            fence(
              'sources: [mid.mdx]\nreplace:\n  - find: "open.mdx"\n    replace: "secret.mdx"',
            ),
        }
        for (const [name, content] of Object.entries(files))
          fs.writeFileSync(path.join(source, name), content)
        const compile = await docusaurus.compiler!()
        const outDir = path.join(workspace, "library")
        const library = await buildDocumentsAsync({
          ...OPTIONS,
          sourceRoot: source,
          outDir,
          host: docusaurus.host,
          compilerId: "docusaurus-policy",
          private: ["secret.mdx"],
          async compiler(text, context) {
            return compile(text, context)
          },
        })
        const prepared = await prepareEmbeds(library, outDir)
        expect(JSON.stringify(prepared.blocks)).toContain("SECRET_BODY")
        const options: CheckOptions = {
          severity: { "private-embed-source": "error" },
          embedSources: [{ sources: ["secret.mdx"] }],
        }
        expect(
          checkReferences(library, options, prepared).issues.map((issue) => [
            issue.documentId,
            issue.code,
            issue.severity,
            issue.reference,
          ]),
        ).toEqual([
          ["page", "private-embed-source", "error", "secret.mdx"],
          ["page", "excluded-embed-source", "error", "secret.mdx"],
        ])
      } finally {
        fs.rmSync(workspace, { recursive: true, force: true })
      }
    })
  },
)

describe("diagnostic coverage", () => {
  it("exercises every code the checker can emit", () => {
    // A new code added to the union without a case here would ship
    // unverified on every host; `satisfies` makes the type check name it.
    const documented = Object.keys({
      "missing-document": true,
      "missing-anchor": true,
      "missing-asset": true,
      "duplicate-anchor": true,
      "empty-anchor": true,
      "unstable-anchor-link": true,
      "missing-embed-source": true,
      "missing-embed-anchor": true,
      "invalid-embed-spec": true,
      "unmatched-embed-replacement": true,
      "unreplaceable-embed-section": true,
      "empty-embed-cell": true,
      "unportable-embed-component": true,
      "imported-embed-component": true,
      "private-embed-source": true,
      "excluded-embed-source": true,
      "embed-crosses-tabs": true,
      "disallowed-embed-component": true,
      "duplicate-embed-section": true,
      "cyclic-embed": true,
      "unmatched-tree-order": true,
      "table-column-count": true,
      "table-unclosed-code": true,
      "path-case-mismatch": true,
      "missing-translation": true,
      "translation-anchor-mismatch": true,
      "translation-visibility": true,
      "invalid-anchor-format": true,
      "missing-title": true,
      "empty-alt": true,
      "unused-asset": true,
      "undefined-variable": true,
      "undefined-link-reference": true,
      "unmatched-table-note": true,
      "forbidden-host": true,
      "forbidden-asset-prefix": true,
      "missing-asset-prefix": true,
      "disallowed-callout": true,
      "forbidden-component": true,
      "mdx-expression": true,
      "custom-rule": true,
    } satisfies Record<ReferenceIssueCode, true>)

    // Three are asserted separately, because whether they can occur at all
    // depends on the host rather than on the document: the markdown-it hosts
    // cannot parse the MDX a copied or imported component, or an expression,
    // would have to come from.
    expect(
      new Set([
        ...CASES.map((entry) => entry.code),
        "mdx-expression",
        "unportable-embed-component",
        "imported-embed-component",
      ]),
    ).toEqual(new Set(documented))
  })
})
