/**
 * The check report's machine-facing shapes: GitHub workflow commands and the
 * narrowing `--only` applies. The issues are written by hand so each case
 * names the one property it is about.
 */

import { describe, it, expect, afterEach } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { CheckResult, ReferenceIssue } from "../src/node/check.js"
import {
  formatGithubAnnotations,
  issueFile,
  selectDocuments,
} from "../src/node/report.js"
import { resolveRoots } from "../src/node/roots.js"

const temporary: string[] = []
afterEach(() => {
  for (const dir of temporary.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

/** A site with two roots, `content` collected as `docs` and `legal` as `terms`. */
const site = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-report-"))
  temporary.push(root)
  for (const file of [
    "content/guide.mdx",
    "content/ko/start.md",
    "legal/terms.md",
  ]) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), "# Title\n")
  }
  const roots = resolveRoots({
    roots: [
      { dir: path.join(root, "content"), base: "docs" },
      { dir: path.join(root, "legal"), base: "terms" },
    ],
  })
  return { root, roots }
}

const issue = (
  sourcePath: string,
  extra: Partial<ReferenceIssue> = {},
): ReferenceIssue => ({
  code: "missing-anchor",
  severity: "error",
  documentId: sourcePath.replace(/\.mdx?$/, ""),
  sourcePath,
  message: "no anchor #intro in guide",
  reference: "guide#intro",
  position: {
    start: { line: 3, column: 5, offset: 20 },
    end: { line: 3, column: 18, offset: 33 },
  },
  ...extra,
})

const result = (issues: ReferenceIssue[]): CheckResult => ({
  issues,
  documentCount: 3,
  checkedReferences: 12,
})

describe("issueFile", () => {
  it("names a document's own file through its root, from the base", () => {
    const { root, roots } = site()
    expect(issueFile(issue("docs/ko/start.md"), roots, root)).toBe(
      "content/ko/start.md",
    )
    expect(issueFile(issue("terms/terms.md"), roots, root)).toBe(
      "legal/terms.md",
    )
    // From a folder below, as a run inside a workspace subdirectory sees it.
    expect(
      issueFile(issue("docs/guide.mdx"), roots, path.join(root, "content")),
    ).toBe("guide.mdx")
  })

  it("finds a root reached through a link inside the real base", () => {
    const { root } = site()
    const link = `${root}-link`
    fs.symlinkSync(root, link)
    temporary.push(link)
    const linked = resolveRoots({
      roots: [{ dir: path.join(link, "content"), base: "docs" }],
    })
    expect(
      issueFile(issue("docs/guide.mdx"), linked, fs.realpathSync(root)),
    ).toBe("content/guide.mdx")
  })

  it("keeps the library path without roots, and an unused file's own path", () => {
    // `roots` may be left out, as the reference shows.
    expect(issueFile(issue("docs/guide.mdx"))).toBe("docs/guide.mdx")
    const unused = issue("public/img/old.png", {
      code: "unused-asset",
      documentId: "",
    })
    expect(issueFile(unused, undefined, process.cwd())).toBe(
      "public/img/old.png",
    )
  })
})

describe("formatGithubAnnotations", () => {
  it("writes one workflow command per issue with its file, place and code", () => {
    const { root, roots } = site()
    const text = formatGithubAnnotations(
      result([
        issue("docs/guide.mdx"),
        issue("terms/terms.md", {
          code: "missing-translation",
          severity: "warning",
          message: "no counterpart",
          position: undefined,
        }),
      ]),
      roots,
      root,
    )
    expect(text.split("\n")).toEqual([
      "::error file=content/guide.mdx,line=3,col=5,endLine=3,endColumn=18,title=cudoc missing-anchor::no anchor #intro in guide",
      // No position: the annotation is on the file.
      "::warning file=legal/terms.md,title=cudoc missing-translation::no counterpart",
      "1 error, 1 warning in 2 of 3 documents",
    ])
  })

  it("writes every annotation and the summary for very many issues", () => {
    const many = Array.from({ length: 150_000 }, () => issue("docs/guide.mdx"))
    const lines = formatGithubAnnotations(result(many)).split("\n")
    expect(lines).toHaveLength(150_001)
    expect(lines.at(-1)).toMatch(/^150000 errors in /)
  })

  it("escapes what would end a property or a line, and adds the suggestions", () => {
    const [line] = formatGithubAnnotations(
      result([
        issue("docs/a,b:c.mdx", {
          message: "100% broken,\nsee: here",
          suggestions: ["guide#introduction"],
        }),
      ]),
      undefined,
    ).split("\n")
    expect(line).toBe(
      "::error file=docs/a%2Cb%3Ac.mdx,line=3,col=5,endLine=3,endColumn=18,title=cudoc missing-anchor::100%25 broken,%0Asee: here. Did you mean: guide#introduction",
    )
  })

  it("annotates an unused file at its own path", () => {
    const text = formatGithubAnnotations(
      result([
        issue("public/img/old.png", {
          code: "unused-asset",
          severity: "warning",
          documentId: "",
          message: "no document references public/img/old.png",
          position: undefined,
        }),
      ]),
      undefined,
      process.cwd(),
    )
    expect(text.split("\n")[0]).toBe(
      "::warning file=public/img/old.png,title=cudoc unused-asset::no document references public/img/old.png",
    )
  })

  it("prints the clean summary when nothing is reported", () => {
    expect(formatGithubAnnotations(result([]), undefined)).toBe(
      "checked 12 references in 3 documents; no problems found",
    )
  })
})

describe("selectDocuments", () => {
  it("keeps the issues of the chosen files and the whole library's counts", () => {
    const { root, roots } = site()
    const all = result([
      issue("docs/guide.mdx"),
      issue("docs/ko/start.md"),
      issue("terms/terms.md"),
      issue("public/img/old.png", { code: "unused-asset", documentId: "" }),
    ])
    const chosen = selectDocuments(all, ["content/ko/**"], roots, root)
    expect(chosen.issues.map((i) => i.sourcePath)).toEqual(["docs/ko/start.md"])
    expect(chosen.documentCount).toBe(3)
    expect(chosen.checkedReferences).toBe(12)
    // A name without a slash matches the file anywhere; an unused file is
    // about no document, so no pattern picks it.
    expect(
      selectDocuments(all, ["terms.md", "*.png"], roots, root).issues.map(
        (i) => i.sourcePath,
      ),
    ).toEqual(["terms/terms.md"])
  })

  it("chooses what a folder holds when a pattern names the folder", () => {
    const { root, roots } = site()
    const all = result([
      issue("docs/guide.mdx"),
      issue("docs/ko/start.md"),
      issue("terms/terms.md"),
    ])
    const pick = (patterns: string[]) =>
      selectDocuments(all, patterns, roots, root).issues.map(
        (i) => i.sourcePath,
      )
    expect(pick(["content"])).toEqual(["docs/guide.mdx", "docs/ko/start.md"])
    expect(pick(["ko"])).toEqual(["docs/ko/start.md"])
    expect(pick(["content/ko/"])).toEqual(["docs/ko/start.md"])
    expect(pick(["legal"])).toEqual(["terms/terms.md"])
  })

  it("chooses a document by the linked path the configuration gives, as by its real one", () => {
    const { root } = site()
    // `handbook` links to `content`, and the configuration names the link.
    fs.symlinkSync(path.join(root, "content"), path.join(root, "handbook"))
    const linked = resolveRoots({
      roots: [{ dir: path.join(root, "handbook"), base: "docs" }],
    })
    const all = result([issue("docs/guide.mdx")])
    for (const pattern of ["handbook/guide.mdx", "content/guide.mdx"])
      expect(
        selectDocuments(all, [pattern], linked, root).issues,
        pattern,
      ).toHaveLength(1)
  })

  it("never chooses a document outside the working directory", () => {
    const { root, roots } = site()
    const all = result([issue("docs/guide.mdx"), issue("terms/terms.md")])
    // Run from content/, legal/terms.md is ../legal/terms.md.
    const inside = path.join(root, "content")
    for (const patterns of [["terms.md"], ["**/terms.md"], ["**/*.md"]])
      expect(
        selectDocuments(all, patterns, roots, inside).issues.map(
          (i) => i.sourcePath,
        ),
      ).toEqual([])
    expect(
      selectDocuments(all, ["**/*.mdx"], roots, inside).issues.map(
        (i) => i.sourcePath,
      ),
    ).toEqual(["docs/guide.mdx"])
  })

  it("rejects a pattern it cannot match as the option it came from", () => {
    expect(() => selectDocuments(result([]), [""])).toThrow(/--only/)
    expect(() =>
      selectDocuments(result([]), ["../site/a.md"], undefined),
    ).toThrow(/^cudoc: --only: invalid glob pattern/)
    expect(() =>
      selectDocuments(result([]), [path.resolve("a.md")], undefined),
    ).toThrow(/is absolute; give a path from the working directory/)
  })
})
