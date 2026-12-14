/**
 * Several roots under bases, and the scope options that ride on the same
 * coordinates: `exclude`, `private` and external path prefixes.
 *
 * Everything below builds a real library from temporary files, because the
 * point of the feature is that ids, links, embed sources, the checker, the
 * dataset and the file lookups all agree on one coordinate system, and only
 * the real pipeline shows whether they do.
 */

import { describe, it, expect, afterEach, vi } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  buildDocuments,
  buildDocumentsAsync,
  loadLibrary,
  resolveRoots,
  documentIdOf,
  sourceFileOf,
  LIBRARY_SCHEMA_VERSION,
} from "../src/node/library.js"
import { compileDocument } from "../src/markdown.js"
import { checkReferences } from "../src/node/check.js"
import {
  resolveDocumentEmbeds,
  resolveEmbedAsync,
} from "../src/node/resolve-embed.js"
import { generateDataset, scopeOf } from "../src/node/dataset.js"
import { collectLibrary, type CollectDiagnostic } from "../src/node/collect.js"
import { collectDocuments, previousCollection } from "../src/node/watch.js"
import { globToRegExp, globMatcher } from "../src/node/glob.js"
import { isExternalPath, resolveLocalTarget } from "../src/node/local-target.js"
import { publishDirectory, sourceFiles } from "../src/node/storage.js"
import { renderDocument } from "../src/render.js"

const temporary: string[] = []
afterEach(() => {
  for (const dir of temporary.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

/** Writes files under a fresh directory and returns it. */
const workspace = (files: Record<string, string>) => {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-roots-")),
  )
  temporary.push(root)
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, content)
  }
  return root
}

/** Two roots, the way a site with a glossary beside its guides is laid out. */
const TWO_ROOTS = {
  "content/ko/guide.md":
    "# Guide (#guide)\n\n[term](../../terms/ko/token.md#token) [abs](/terms/ko/token.md#token) [sibling](./setup.md#setup) [image](./diagram.png) [other](/terms/ko/shared.png)\n\n```cudoc-embed\nsources: [/terms/ko/token.md#token]\n```\n",
  "content/ko/setup.md": "# Setup (#setup)\n\nBody.\n",
  "content/ko/diagram.png": "png",
  "content/en/guide.md": "# Guide (#guide)\n\nEnglish.\n",
  "content/in/secret.md": "# Secret (#secret)\n\nIn-house.\n",
  "glossary/ko/token.md": "# Token (#token)\n\nA **token** is a token.\n",
  "glossary/ko/shared.png": "png",
}
const roots = (root: string) => [
  { dir: path.join(root, "content"), base: "docs" },
  { dir: path.join(root, "glossary"), base: "/terms/" },
]

describe("glob patterns", () => {
  it.each([
    ["*.tmp", ["a.tmp", "docs/a.tmp"], ["a.tmpx", "docs/tmp"]],
    // `./` ties a one-segment pattern to the top.
    ["./index.md", ["index.md"], ["docs/index.md"]],
    ["/index.md", ["index.md"], ["docs/index.md"]],
    ["**/AGENTS.md", ["AGENTS.md", "docs/en/AGENTS.md"], ["docs/AGENTS.mdx"]],
    ["drafts/**", ["drafts", "drafts/a.md", "drafts/a/b.md"], ["draftsx/a.md"]],
    [
      "docs/ko/000dev/**",
      ["docs/ko/000dev", "docs/ko/000dev/x.md"],
      ["docs/ko/000devx", "docs/en/000dev/x.md"],
    ],
    ["a/**/b", ["a/b", "a/x/b", "a/x/y/b"], ["a/bx", "x/a/b"]],
    ["**", ["anything", "a/b/c"], []],
    ["a?c", ["abc", "docs/abc"], ["ac", "abbc"]],
  ])("compiles %s", (pattern, hits, misses) => {
    const expression = globToRegExp(pattern)
    for (const hit of hits) expect(expression.test(hit), hit).toBe(true)
    for (const miss of misses) expect(expression.test(miss), miss).toBe(false)
  })

  it("rejects patterns that cannot mean anything", () => {
    expect(() => globToRegExp("")).toThrow(/non-empty/)
    expect(() => globToRegExp("../x")).toThrow(/invalid glob/)
    expect(() => globMatcher("x" as unknown as string[], "exclude")).toThrow(
      /exclude must be an array/,
    )
    // An empty pattern names the option too, not only the dialect's rule.
    expect(() => globMatcher(["docs/**", " "], "private")).toThrow(
      "cudoc: private must be an array of non-empty glob patterns",
    )
    expect(globMatcher(undefined, "exclude")("anything")).toBe(false)
  })
})

describe("root resolution", () => {
  it("normalizes bases, resolves directories and refuses ambiguous input", () => {
    const resolved = resolveRoots({
      roots: [
        { dir: "content", base: "/docs/" },
        { dir: "glossary", base: "terms" },
        { dir: "top" },
      ],
    })
    expect(resolved.map((root) => root.base)).toEqual(["docs", "terms", ""])
    expect(path.isAbsolute(resolved[0]!.dir)).toBe(true)
    expect(resolveRoots({ sourceRoot: "docs" })).toEqual([
      { dir: path.resolve("docs"), base: "" },
    ])
    expect(() => resolveRoots({ sourceRoot: "docs", roots: [] })).toThrow(
      /either sourceRoot or roots/,
    )
    expect(() => resolveRoots({})).toThrow(/required/)
    expect(() => resolveRoots({ roots: [] })).toThrow(/required/)
    expect(() => resolveRoots({ roots: [{ dir: "a", base: "../x" }] })).toThrow(
      /invalid root base/,
    )
    expect(() => resolveRoots({ roots: [{ dir: "a", base: "a?b" }] })).toThrow(
      /invalid root base/,
    )
    expect(() =>
      resolveRoots({ roots: [{ dir: "a" }, { dir: "./a" }] }),
    ).toThrow(/listed twice/)
  })

  it("maps files to ids and library paths back to files, innermost root first", () => {
    const root = workspace({
      "content/guide.md": "# G",
      "content/api/ref.md": "# R",
    })
    const resolved = resolveRoots({
      roots: [
        { dir: path.join(root, "content"), base: "docs" },
        { dir: path.join(root, "content/api"), base: "docs/api" },
      ],
    })
    expect(documentIdOf(resolved, path.join(root, "content/guide.md"))).toBe(
      "docs/guide",
    )
    expect(documentIdOf(resolved, path.join(root, "content/api/ref.md"))).toBe(
      "docs/api/ref",
    )
    expect(documentIdOf(resolved, path.join(root, "elsewhere.md"))).toBe(
      undefined,
    )
    expect(sourceFileOf(resolved, "docs/api/ref.md")).toBe(
      path.join(root, "content/api/ref.md"),
    )
    // A path that no root holds still names the place it would have been.
    expect(sourceFileOf(resolved, "docs/missing.md")).toBe(
      path.join(root, "content/missing.md"),
    )
    expect(sourceFileOf(resolved, "other/x.md")).toBe(undefined)
  })

  it("finds a file by its real path under a root given through a symlink, and the reverse", () => {
    const root = workspace({ "real/guide/intro.md": "# Intro" })
    fs.symlinkSync(path.join(root, "real"), path.join(root, "linked"))
    const throughLink = resolveRoots({
      roots: [{ dir: path.join(root, "linked"), base: "docs" }],
    })
    expect(
      documentIdOf(throughLink, path.join(root, "real/guide/intro.md")),
    ).toBe("docs/guide/intro")
    const real = resolveRoots({
      roots: [{ dir: path.join(root, "real"), base: "docs" }],
    })
    expect(documentIdOf(real, path.join(root, "linked/guide/intro.md"))).toBe(
      "docs/guide/intro",
    )
    expect(documentIdOf(real, path.join(root, "outside.md"))).toBe(undefined)
  })
})

describe("nested roots", () => {
  it.each([
    ["mirrors the directory", "docs/api", "docs/api/ref"],
    ["differs from the directory", "reference", "reference/ref"],
  ])(
    "collects a file once, under the inner root, when the inner base %s",
    (_, innerBase, innerId) => {
      const root = workspace({
        "content/guide.md": "# Guide (#guide)\n",
        "content/api/ref.md": "# Ref (#ref)\n",
      })
      const roots = [
        { dir: path.join(root, "content"), base: "docs" },
        { dir: path.join(root, "content/api"), base: innerBase },
      ]
      const library = buildDocuments({
        roots,
        outDir: path.join(root, "library"),
      })
      expect(library.documents.map((doc) => doc.id)).toEqual([
        "docs/guide",
        innerId,
      ])
      const resolved = resolveRoots({ roots })
      expect(
        documentIdOf(resolved, path.join(root, "content/api/ref.md")),
      ).toBe(innerId)
      // The outer root's spelling of the file is not its library path, so it
      // names no file: a link written that way reports as missing.
      if (innerBase !== "docs/api")
        expect(sourceFileOf(resolved, "docs/api/ref.md")).toBe(undefined)
      expect(sourceFileOf(resolved, `${innerId}.md`)).toBe(
        path.join(root, "content/api/ref.md"),
      )
    },
  )

  it("gives a file under a nested root reached through a symlink one id by either path", async () => {
    const root = workspace({
      "outer/index.md": "# Index (#index)\n",
      "outer/nested/guide.md": "# Guide (#guide)\n\nBody.\n",
    })
    fs.symlinkSync(path.join(root, "outer/nested"), path.join(root, "link"))
    const roots = [
      { dir: path.join(root, "outer"), base: "outer" },
      { dir: path.join(root, "link"), base: "inner" },
    ]
    const outDir = path.join(root, "library")
    const library = buildDocuments({ roots, outDir })
    expect(library.documents.map((doc) => doc.id)).toEqual([
      "outer/index",
      "inner/guide",
    ])
    const resolved = resolveRoots({ roots })
    for (const file of ["link/guide.md", "outer/nested/guide.md"])
      expect(documentIdOf(resolved, path.join(root, file)), file).toBe(
        "inner/guide",
      )
  })

  it("keeps a file a root reaches through a symlink of its own", () => {
    // A dot directory is never walked, so a symlink there is not refused,
    // and an asset reached through it is still that root's file.
    const root = workspace({
      "docs/guide.md": "# Guide (#guide)\n\n![Logo](./.img/logo.png)\n",
      "docs/assets/img/logo.png": "png",
    })
    fs.symlinkSync(
      path.join(root, "docs/assets/img"),
      path.join(root, "docs/.img"),
    )
    const resolved = resolveRoots({ sourceRoot: path.join(root, "docs") })
    expect(
      resolveLocalTarget("./.img/logo.png", "guide.md", { roots: resolved }),
    ).toMatchObject({ kind: "resolved" })
    expect(sourceFileOf(resolved, "./guide.md")).toBe(
      path.join(root, "docs/guide.md"),
    )
  })

  it("leaves a symlink in the tree that leads to another root to that root", () => {
    const root = workspace({
      "content/guide.md": "# Guide (#guide)\n",
      "shared/ref.md": "# Ref (#ref)\n",
    })
    fs.symlinkSync(path.join(root, "shared"), path.join(root, "content/api"))
    const library = buildDocuments({
      roots: [
        { dir: path.join(root, "content"), base: "docs" },
        { dir: path.join(root, "shared"), base: "docs/api" },
      ],
      outDir: path.join(root, "library"),
    })
    expect(library.documents.map((doc) => doc.id)).toEqual([
      "docs/guide",
      "docs/api/ref",
    ])
    // A symlink to a directory no root names is still refused.
    fs.mkdirSync(path.join(root, "loose"))
    fs.symlinkSync(path.join(root, "loose"), path.join(root, "content/other"))
    expect(() =>
      buildDocuments({
        roots: [
          { dir: path.join(root, "content"), base: "docs" },
          { dir: path.join(root, "shared"), base: "docs/api" },
        ],
        outDir: path.join(root, "library"),
      }),
    ).toThrow(/symlink in source tree/)
  })

  it("refuses one directory listed twice, once through a symlink", () => {
    const root = workspace({ "real/guide.md": "# Guide\n" })
    fs.symlinkSync(path.join(root, "real"), path.join(root, "linked"))
    expect(() =>
      resolveRoots({
        roots: [
          { dir: path.join(root, "real"), base: "a" },
          { dir: path.join(root, "linked"), base: "b" },
        ],
      }),
    ).toThrow(/listed twice/)
  })
})

describe("collection across roots", () => {
  it.each([
    ["", ["/docs/", "/docs/guide/", "/docs/guide/setup"]],
    ["/", ["/docs/", "/docs/guide/", "/docs/guide/setup/"]],
    [
      ".html",
      ["/docs/index.html", "/docs/guide/index.html", "/docs/guide/setup.html"],
    ],
  ])(
    "serves an index document at its directory when routes end in %j",
    (routeSuffix, expected) => {
      // Docusaurus, Nextra, Eleventy and the App Router serve `index.md` at
      // its directory, and a link to `/docs/index` is a broken link there.
      const root = workspace({
        "content/index.md": "# Home\n",
        "content/guide/index.md": "# Guide\n",
        "content/guide/setup.md": "# Setup\n\n[Back](./index.md)\n",
      })
      const library = buildDocuments({
        sourceRoot: path.join(root, "content"),
        routeBase: "/docs",
        routeSuffix,
        outDir: path.join(root, "library"),
      })
      const route = (id: string) =>
        library.documents.find((doc) => doc.id === id)?.route
      expect(["index", "guide/index", "guide/setup"].map(route)).toEqual(
        expected,
      )
    },
  )

  it("refuses two documents one trailing slash apart", () => {
    const root = workspace({
      "content/guide.md": "# Guide\n",
      "content/guide/index.md": "# Guide index\n",
    })
    expect(() =>
      buildDocuments({
        sourceRoot: path.join(root, "content"),
        outDir: path.join(root, "library"),
      }),
    ).toThrow(/duplicate document route: \/guide/)
  })

  it("derives ids and routes from the bases and records the roots in the manifest", () => {
    const root = workspace(TWO_ROOTS)
    const outDir = path.join(root, "library")
    const library = buildDocuments({ roots: roots(root), outDir })
    expect(library.documents.map((doc) => doc.id)).toEqual([
      "docs/en/guide",
      "docs/in/secret",
      "docs/ko/guide",
      "docs/ko/setup",
      "terms/ko/token",
    ])
    expect(library.documents[2]).toMatchObject({
      sourcePath: "docs/ko/guide.md",
      route: "/docs/ko/guide",
    })
    expect(library.roots?.map((entry) => entry.base)).toEqual(["docs", "terms"])
    const manifest = JSON.parse(
      fs.readFileSync(path.join(outDir, "manifest.json"), "utf8"),
    )
    expect(manifest.schemaVersion).toBe(LIBRARY_SCHEMA_VERSION)
    expect(manifest.roots).toEqual([{ base: "docs" }, { base: "terms" }])
    expect(
      fs.existsSync(path.join(outDir, "documents/terms/ko/token.json")),
    ).toBe(true)

    // Loading restores the roots only when the caller names them, and then
    // they have to be the roots the ids came from.
    expect(loadLibrary(outDir).roots).toBe(undefined)
    expect(
      loadLibrary(outDir, undefined, roots(root)).roots?.map((r) => r.base),
    ).toEqual(["docs", "terms"])
    expect(() =>
      loadLibrary(outDir, undefined, path.join(root, "content")),
    ).toThrow(/collected with bases \["docs", "terms"\]/)
  })

  it("prints compile diagnostics by library path, or hands them to onDiagnostic", () => {
    const root = workspace({
      "glossary/ko/table.md":
        "# Table\n\n| A | >> | C |\n| - | - | - |\n| a | >> | c |\n| ^^ | x | y |\n",
    })
    const options = {
      roots: [{ dir: path.join(root, "glossary"), base: "terms" }],
      host: "markdown" as const,
    }
    const written: string[] = []
    const spy = vi
      .spyOn(process.stderr, "write")
      .mockImplementation((chunk: string | Uint8Array) => {
        written.push(String(chunk))
        return true
      })
    try {
      const printed = collectLibrary(options)
      expect(written).toEqual([
        expect.stringMatching(/^terms\/ko\/table\.md:5: UNEVEN_CELL_SPAN: /),
      ])
      written.length = 0
      const received: CollectDiagnostic[] = []
      const handed = collectLibrary(options, {
        onDiagnostic: (diagnostic) => received.push(diagnostic),
      })
      expect(written).toEqual([])
      expect(received).toEqual([
        expect.objectContaining({
          sourcePath: "terms/ko/table.md",
          code: "UNEVEN_CELL_SPAN",
          position: expect.objectContaining({
            start: expect.objectContaining({ line: 5 }),
          }),
        }),
      ])
      // The callback is not an option: the configuration and the options
      // the manifest records are the same either way.
      expect(handed.library.configuration).toBe(printed.library.configuration)
      expect(handed.library.options).toEqual(printed.library.options)
      expect(handed.library.options).not.toHaveProperty("onDiagnostic")
    } finally {
      spy.mockRestore()
    }
  })

  it("keeps a single directory as the shorthand and its ids unprefixed", () => {
    const root = workspace({ "docs/a.md": "# A", "docs/sub/b.md": "# B" })
    const outDir = path.join(root, "library")
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir,
    })
    expect(library.documents.map((doc) => doc.id)).toEqual(["a", "sub/b"])
    expect(
      loadLibrary(outDir, undefined, path.join(root, "docs")).roots,
    ).toEqual([{ dir: path.join(root, "docs"), base: "" }])
  })

  it("rejects an older manifest and the same id from two roots", () => {
    const root = workspace({
      "a/guide.md": "# A",
      "b/Guide.md": "# B",
      "single/x.md": "# X",
    })
    expect(() =>
      buildDocuments({
        roots: [
          { dir: path.join(root, "a"), base: "docs" },
          { dir: path.join(root, "b"), base: "docs" },
        ],
        outDir: path.join(root, "library"),
      }),
    ).toThrow(/duplicate document output: docs\/Guide.md and docs\/guide.md/)
    const outDir = path.join(root, "old")
    buildDocuments({ sourceRoot: path.join(root, "single"), outDir })
    const file = path.join(outDir, "manifest.json")
    fs.writeFileSync(
      file,
      fs
        .readFileSync(file, "utf8")
        .replace(
          `"schemaVersion":${LIBRARY_SCHEMA_VERSION}`,
          '"schemaVersion":1',
        ),
    )
    expect(() => loadLibrary(outDir)).toThrow(/incompatible document manifest/)
  })

  it("compiles each file at its real path through the async builder", async () => {
    const root = workspace(TWO_ROOTS)
    const seen: string[] = []
    const library = await buildDocumentsAsync({
      roots: roots(root),
      outDir: path.join(root, "library"),
      compilerId: "test",
      async compiler(source, context) {
        seen.push(`${context.id} <- ${context.filePath}`)
        expect(context.options).not.toHaveProperty("roots")
        expect(context.options).not.toHaveProperty("outDir")
        return compileDocument(source, context.options)
      },
    })
    expect(seen).toContain(
      `terms/ko/token <- ${path.join(root, "glossary/ko/token.md")}`,
    )
    expect(library.documents).toHaveLength(5)
  })
})

describe("a # in a document id", () => {
  /** The error collection gives, naming the file as a path outside the working directory. */
  const refusal = (file: string, id: string) =>
    `cudoc: document id ${id} contains "#", which starts an anchor in every reference: ${file}; rename the file or its folder, or leave it out with exclude`
  // Routes without a `#`, with which 1.2.0 collected these files: the
  // default route `/guide#limits` fails on its own, and the id must be what
  // collection refuses.
  const routes = { "guide#limits": "/limits", "v1#2/guide": "/v1/guide" }

  it("fails on a file name through both builders, before anything compiles or is written", async () => {
    const root = workspace({
      "docs/a.md": "# A",
      "docs/guide#limits.md": "# Limits",
    })
    const options = {
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, "library"),
      routes,
    }
    const message = refusal(
      path.join(root, "docs/guide#limits.md"),
      "guide#limits",
    )
    expect(() => buildDocuments(options)).toThrow(message)
    // A host's asynchronous compiler is never asked for a document.
    const compiled: string[] = []
    await expect(
      buildDocumentsAsync({
        ...options,
        compilerId: "test",
        async compiler(source, context) {
          compiled.push(context.id)
          return compileDocument(source, context.options)
        },
      }),
    ).rejects.toThrow(message)
    expect(compiled).toEqual([])
    expect(fs.existsSync(options.outDir)).toBe(false)
  })

  it("fails on a folder name, naming the file inside it", () => {
    const root = workspace({ "docs/v1#2/guide.md": "# Guide" })
    expect(() =>
      buildDocuments({
        sourceRoot: path.join(root, "docs"),
        outDir: path.join(root, "library"),
        routes,
      }),
    ).toThrow(refusal(path.join(root, "docs/v1#2/guide.md"), "v1#2/guide"))
  })

  it("covers the root's base and not the root's own directory", () => {
    const root = workspace({ "site#1/content/guide.md": "# Guide" })
    const dir = path.join(root, "site#1/content")
    // The base is the id's leading segment, refused as the roots are read.
    expect(() =>
      buildDocuments({
        roots: [{ dir, base: "docs#v1" }],
        outDir: path.join(root, "library"),
      }),
    ).toThrow("cudoc: invalid root base: docs#v1")
    // The directory the root names is not part of any id.
    const library = buildDocuments({
      roots: [{ dir, base: "docs" }],
      outDir: path.join(root, "library"),
    })
    expect(library.documents.map((doc) => doc.id)).toEqual(["docs/guide"])
  })

  it("collects the rest once exclude leaves the file and the folder out", () => {
    const root = workspace({
      "docs/a.md": "# A",
      "docs/guide#limits.md": "# Limits",
      "docs/v1#2/guide.md": "# Guide",
    })
    const options = {
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, "library"),
      routes,
    }
    expect(() => buildDocuments(options)).toThrow(
      refusal(path.join(root, "docs/guide#limits.md"), "guide#limits"),
    )
    const library = buildDocuments({
      ...options,
      exclude: ["guide#limits.md", "v1#2/**"],
    })
    expect(library.documents.map((doc) => doc.id)).toEqual(["a"])
  })

  it("leaves the previous library and its prepared embeds in place", async () => {
    const root = workspace({
      "docs/a.md": "# A\n\n```cudoc-embed\nsources: [b.md]\n```\n",
      "docs/b.md": "# B\n\nBody.\n",
    })
    const config = {
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, "library"),
      host: "markdown" as const,
      routes,
    }
    await collectDocuments(config)
    const published = () =>
      Object.fromEntries(
        ["manifest.json", "pages.json", "embeds.json"].map((name) => [
          name,
          fs.readFileSync(path.join(config.outDir, name), "utf8"),
        ]),
      )
    const before = published()
    fs.writeFileSync(path.join(root, "docs/guide#limits.md"), "# Limits\n")
    await expect(
      collectDocuments(config, previousCollection(config.outDir)),
    ).rejects.toThrow(
      refusal(path.join(root, "docs/guide#limits.md"), "guide#limits"),
    )
    expect(published()).toEqual(before)
    expect(loadLibrary(config.outDir).documents.map((doc) => doc.id)).toEqual([
      "a",
      "b",
    ])
  })
})

describe("exclude and private", () => {
  it("leaves excluded files out, prunes excluded directories and marks private documents", () => {
    const root = workspace({
      ...TWO_ROOTS,
      "content/AGENTS.md": "# Notes",
      "content/ko/000dev/scratch.md": "# Scratch",
      "content/ko/000dev/deeper/more.md": "# More",
    })
    // A symlink inside an excluded directory is never seen, so it is not an error.
    fs.symlinkSync(
      path.join(root, "content/ko/setup.md"),
      path.join(root, "content/ko/000dev/link.md"),
    )
    const outDir = path.join(root, "library")
    const library = buildDocuments({
      roots: roots(root),
      outDir,
      exclude: ["**/AGENTS.md", "docs/ko/000dev/**"],
      private: ["docs/in/**"],
    })
    expect(library.documents.map((doc) => doc.id)).toEqual([
      "docs/en/guide",
      "docs/in/secret",
      "docs/ko/guide",
      "docs/ko/setup",
      "terms/ko/token",
    ])
    expect(
      library.documents.find((doc) => doc.id === "docs/in/secret"),
    ).toHaveProperty("private", true)
    expect(
      library.documents.find((doc) => doc.id === "docs/ko/guide"),
    ).not.toHaveProperty("private")
    const manifest = JSON.parse(
      fs.readFileSync(path.join(outDir, "manifest.json"), "utf8"),
    )
    expect(
      manifest.documents.find(
        (doc: { id: string }) => doc.id === "docs/in/secret",
      ).private,
    ).toBe(true)
    // Both options are part of the configuration, so changing them is a
    // recollection as far as prepared embeds are concerned.
    const other = buildDocuments({
      roots: roots(root),
      outDir: path.join(root, "other"),
      exclude: ["**/AGENTS.md", "docs/ko/000dev/**"],
    })
    expect(other.configuration).not.toBe(library.configuration)
    expect(() =>
      buildDocuments({
        roots: roots(root),
        outDir: path.join(root, "third"),
        exclude: ["**/AGENTS.md"],
      }),
    ).toThrow(/symlink in source tree/)
  })

  it("asks the walker before entering a directory", () => {
    const root = workspace({
      "docs/a.md": "# A",
      "docs/drafts/b.md": "# B",
      "docs/drafts/deep/c.md": "# C",
    })
    const asked: string[] = []
    const files = sourceFiles(path.join(root, "docs"), undefined, {
      exclude: (relative) => {
        asked.push(relative)
        return relative === "drafts"
      },
    })
    expect(files).toEqual([path.join(root, "docs/a.md")])
    expect(asked).toEqual(["a.md", "drafts"])
  })

  it("refuses an output that overlaps any of several inputs", () => {
    const root = workspace({ "a/x.md": "# A", "b/y.md": "# B" })
    expect(() =>
      publishDirectory(
        [path.join(root, "a"), path.join(root, "b")],
        path.join(root, "b/out"),
        () => {},
      ),
    ).toThrow(/overlap/)
  })
})

describe("references across roots", () => {
  it("resolves relative and root-relative links, images and embed sources in library coordinates", () => {
    const root = workspace(TWO_ROOTS)
    const library = buildDocuments({
      roots: roots(root),
      outDir: path.join(root, "library"),
    })
    const result = checkReferences(library)
    expect(result.issues).toEqual([])
    // A relative link is resolved in library coordinates, so the directory
    // name on disk is not a path an author can link by.
    fs.writeFileSync(
      path.join(root, "content/ko/setup.md"),
      "# Setup (#setup)\n\n[disk](../../glossary/ko/token.md)\n",
    )
    const again = checkReferences(
      buildDocuments({ roots: roots(root), outDir: path.join(root, "again") }),
    )
    expect(again.issues.map((i) => [i.code, i.reference])).toEqual([
      ["missing-document", "../../glossary/ko/token.md"],
    ])
    // The image lookups reached the files through the roots.
    expect(
      resolveLocalTarget("./diagram.png", "docs/ko/guide.md", {
        roots: library.roots!,
      }),
    ).toMatchObject({
      kind: "resolved",
      relative: "docs/ko/diagram.png",
      source: path.join(root, "content/ko/diagram.png"),
    })
    expect(
      resolveLocalTarget("/terms/ko/shared.png", "docs/ko/guide.md", {
        roots: library.roots!,
      }),
    ).toMatchObject({ kind: "resolved", relative: "terms/ko/shared.png" })
    // A relative path that leaves every base is missing, not a traversal.
    expect(
      resolveLocalTarget("../../../outside.png", "docs/ko/guide.md", {
        roots: library.roots!,
      }),
    ).toMatchObject({ kind: "missing" })

    const html = renderDocument(resolveDocumentEmbeds(library, "docs/ko/guide"))
    expect(html).toContain("<strong>token</strong>")
    expect(html).toContain('id="embed-1-1-token"')
  })

  it("treats a link under an external prefix as external and otherwise reports it", () => {
    const root = workspace({
      "docs/a.md":
        "# A (#a)\n\n[sdk](/sdk/js/start) [tool](/tool) [status](/status-page)\n",
    })
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, "library"),
    })
    expect(checkReferences(library).issues.map((i) => i.reference)).toEqual([
      "/sdk/js/start",
      "/tool",
      "/status-page",
    ])
    const result = checkReferences(library, {
      externalPaths: ["/sdk", "tool/"],
    })
    expect(result.issues.map((i) => i.reference)).toEqual(["/status-page"])
    expect(isExternalPath("/sdk-tools/x", ["/sdk"])).toBe(false)
    expect(isExternalPath("/sdk?x=1#y", ["/sdk"])).toBe(true)
    expect(isExternalPath("//sdk/x", ["/sdk"])).toBe(false)
    expect(isExternalPath("/anything", ["/"])).toBe(false)
  })

  it("looks a root-relative document link up once more without the deployment base", () => {
    const root = workspace({
      "docs/a.md": "# A (#a)\n\n[b](/project/b.md#b) [c](/project/c.md)\n",
      "docs/b.md": "# B (#b)\n",
    })
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, "library"),
    })
    const withoutBase = (pathname: string) =>
      pathname.replace(/^\/project(?=\/|$)/, "") || "/"
    expect(checkReferences(library).issues).toHaveLength(2)
    const result = checkReferences(library, { withoutBase })
    expect(result.issues.map((i) => [i.code, i.reference])).toEqual([
      ["missing-document", "/project/c.md"],
    ])
  })

  it("keeps the deployment base a link spelled in its suggestions", () => {
    const root = workspace({
      "docs/a.md": [
        "# A (#a)",
        "",
        "[1](/project/instal) [2](https://example.com/project/instal#x)",
        "[3](/project/Install) [4](/instal)",
        "",
        "![5](/project/img/logo.pgn) ![6](/project/pics/b.pgn)",
        "![7](https://example.com/project/img/logo.pgn)",
        "",
      ].join("\n"),
      "docs/install.md": "# Install (#install)\n",
      "docs/pics/b.png": "",
      "static/img/logo.png": "",
    })
    const library = buildDocuments({
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, "library"),
    })
    const result = checkReferences(library, {
      withoutBase: (pathname) =>
        pathname.replace(/^\/project(?=\/|$)/, "") || "/",
      siteOrigins: ["https://example.com"],
      assetDirs: [path.join(root, "static")],
    })
    expect(
      result.issues.map((i) => [i.code, i.reference, i.suggestions]),
    ).toEqual([
      ["missing-document", "/project/instal", ["/project/install"]],
      [
        "missing-document",
        "https://example.com/project/instal#x",
        ["https://example.com/project/install#x"],
      ],
      ["path-case-mismatch", "/project/Install", ["/project/install"]],
      ["missing-document", "/instal", ["/install"]],
      // An asset directory is reached without the base, the roots are not.
      ["missing-asset", "/project/img/logo.pgn", ["/project/img/logo.png"]],
      ["missing-asset", "/project/pics/b.pgn", ["/pics/b.png"]],
      // A URL on the site's own origin is corrected as its path is.
      [
        "missing-asset",
        "https://example.com/project/img/logo.pgn",
        ["https://example.com/project/img/logo.png"],
      ],
    ])
  })

  it("hands a host compiler the real file when it recompiles a replaced slice", async () => {
    const root = workspace(TWO_ROOTS)
    const paths: string[] = []
    const library = await buildDocumentsAsync({
      roots: roots(root),
      outDir: path.join(root, "library"),
      compilerId: "test",
      async compiler(source, context) {
        paths.push(context.filePath)
        return compileDocument(source, context.options)
      },
    })
    paths.length = 0
    const resolved = await resolveEmbedAsync(
      library,
      {
        sources: ["/terms/ko/token.md#token"],
        replace: [{ find: "a token", replace: "an access token" }],
      },
      { documentId: "docs/ko/guide" },
    )
    expect(renderDocument(resolved)).toContain("an access token")
    expect(paths).toEqual([path.join(root, "glossary/ko/token.md")])
  })
})

describe("datasets over a library with roots", () => {
  it("scopes by the segment after the base and leaves private documents out", () => {
    const root = workspace(TWO_ROOTS)
    const outDir = path.join(root, "library")
    buildDocuments({ roots: roots(root), outDir, private: ["docs/in/**"] })
    expect(scopeOf("docs/ko/guide", ["docs", "terms"])).toBe("ko")
    expect(scopeOf("terms/ko/token", ["docs", "terms"])).toBe("ko")
    expect(scopeOf("docs/ko/guide", [""])).toBe("docs")
    expect(scopeOf("docs/api/x", ["docs", "docs/api"])).toBe("x")

    const ko = generateDataset({
      inputDir: path.join(outDir, "documents"),
      outDir: path.join(root, "dataset-ko"),
      library: outDir,
      scopes: ["ko"],
    })
    expect(ko.documents.map((doc) => doc.id)).toEqual([
      "docs/ko/guide",
      "docs/ko/setup",
      "terms/ko/token",
    ])
    const all = generateDataset({
      inputDir: path.join(outDir, "documents"),
      outDir: path.join(root, "dataset-all"),
      library: outDir,
    })
    expect(all.documents.map((doc) => doc.id)).not.toContain("docs/in/secret")
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "dataset-all/manifest.json"), "utf8"),
    )
    expect(manifest.scopes).toEqual(["en", "ko"])
    expect(() =>
      generateDataset({
        inputDir: path.join(outDir, "documents"),
        outDir: path.join(root, "dataset-private"),
        library: outDir,
        documents: ["docs/in/secret"],
      }),
    ).toThrow(/is private/)

    // Made straight from the library's own `documents`, the dataset reads
    // that library without being told: its private documents stay out and
    // its bases set the scope.
    const implicit = generateDataset({
      inputDir: path.join(outDir, "documents"),
      outDir: path.join(root, "dataset-implicit"),
    })
    expect(implicit.documents.map((doc) => doc.id)).toEqual(
      all.documents.map((doc) => doc.id),
    )
    expect(() =>
      generateDataset({
        inputDir: path.join(outDir, "documents"),
        outDir: path.join(root, "dataset-implicit-private"),
        documents: ["docs/in/secret"],
      }),
    ).toThrow(/is private/)

    // A plain directory of ASTs has no library: the first segment is the
    // scope and nothing is private.
    const copy = path.join(root, "copied")
    fs.cpSync(path.join(outDir, "documents"), copy, { recursive: true })
    const plain = generateDataset({
      inputDir: copy,
      outDir: path.join(root, "dataset-plain"),
      scopes: ["terms"],
    })
    expect(plain.documents.map((doc) => doc.id)).toEqual(["terms/ko/token"])
    expect(
      generateDataset({
        inputDir: copy,
        outDir: path.join(root, "dataset-plain-all"),
      }).documents.map((doc) => doc.id),
    ).toContain("docs/in/secret")
  })

  it("does not take a dataset's manifest for a library's", () => {
    const root = workspace(TWO_ROOTS)
    const outDir = path.join(root, "library")
    buildDocuments({ roots: roots(root), outDir })
    generateDataset({
      inputDir: path.join(outDir, "documents"),
      outDir: path.join(root, "first"),
    })
    // Projecting a dataset again reads its `documents` beside a dataset
    // manifest, whose string schema version is not a library's.
    const again = generateDataset({
      inputDir: path.join(root, "first/documents"),
      outDir: path.join(root, "second"),
      scopes: ["docs"],
    })
    expect(again.documents.map((doc) => doc.id)).toContain("docs/ko/guide")
  })
})
