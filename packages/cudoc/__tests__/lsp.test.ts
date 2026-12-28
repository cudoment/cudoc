/**
 * `cudoc lsp`, driven the way an editor drives it: framed JSON-RPC in, the
 * checker's issues out as diagnostics, its suggestions as quick fixes.
 */

import { describe, it, expect, afterEach, vi } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { PassThrough } from "node:stream"
import { pathToFileURL } from "node:url"
import { serveLanguageServer } from "../src/node/lsp.js"

type Message = {
  id?: number
  method?: string
  params?: Record<string, unknown>
  result?: unknown
  error?: { code: number; message: string }
}

/** An editor on the other end of the two streams. */
function client(config: Parameters<typeof serveLanguageServer>[0]) {
  const input = new PassThrough()
  const output = new PassThrough()
  const received: Message[] = []
  const waiting: {
    test: (m: Message) => boolean
    done: (m: Message) => void
  }[] = []
  let buffer = ""
  output.on("data", (chunk: Buffer) => {
    buffer += chunk.toString("utf8")
    for (;;) {
      const match = buffer.match(/^Content-Length: (\d+)\r\n\r\n/)
      if (!match) return
      const start = match[0].length
      const length = Number(match[1])
      if (Buffer.byteLength(buffer.slice(start)) < length) return
      const body = Buffer.from(buffer.slice(start)).subarray(0, length)
      buffer = Buffer.from(buffer.slice(start)).subarray(length).toString()
      const message = JSON.parse(body.toString("utf8")) as Message
      received.push(message)
      for (const waiter of waiting.splice(0))
        if (waiter.test(message)) waiter.done(message)
        else waiting.push(waiter)
    }
  })
  const served = serveLanguageServer(config, { input, output })
  let next = 0
  const write = (message: Message) => {
    const body = JSON.stringify({ jsonrpc: "2.0", ...message })
    input.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
  }
  const wait = (test: (m: Message) => boolean) =>
    new Promise<Message>((done) => {
      const seen = received.find(test)
      if (seen) {
        received.splice(received.indexOf(seen), 1)
        return done(seen)
      }
      waiting.push({
        test,
        done: (message) => {
          received.splice(received.indexOf(message), 1)
          done(message)
        },
      })
    })
  return {
    served,
    request: (method: string, params: Record<string, unknown> = {}) => {
      const id = ++next
      write({ id, method, params })
      return wait((m) => m.id === id && !m.method)
    },
    notify: (method: string, params: Record<string, unknown> = {}) =>
      write({ method, params }),
    wait,
    diagnostics: (uri: string) =>
      wait(
        (m) =>
          m.method === "textDocument/publishDiagnostics" &&
          m.params?.uri === uri,
      ),
  }
}

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0))
    fs.rmSync(root, { recursive: true, force: true })
})

const workspace = () => {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-lsp-")),
  )
  roots.push(root)
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), text)
  }
  write(
    "docs/en/guide.md",
    "# Guide\n\nSee [the install page](./instal.md) for SDK (=sdk.versoin).\n",
  )
  write("docs/en/install.md", "# Install\n\nRun it.\n")
  write("docs/ko/guide.md", "# 가이드\n\n본문.\n")
  write("docs/ko/install.md", "# 설치\n\n실행합니다.\n")
  return {
    root,
    write,
    uri: (file: string) => pathToFileURL(path.join(root, file)).href,
    config: {
      sourceRoot: path.join(root, "docs"),
      outDir: path.join(root, ".cudoc"),
      variables: { "sdk.version": "2.8.3" },
      check: {
        translations: [
          { code: "en", prefix: "en/" },
          { code: "ko", prefix: "ko/" },
        ],
      },
    },
  }
}

describe("cudoc lsp", () => {
  it("opens counterparts only from the document's group", async () => {
    const space = workspace()
    space.write("docs/terms/en/guide.md", "# Terms\n")
    space.write("docs/terms/ko/guide.md", "# 용어\n")
    space.write("docs/terms/en/only.md", "# Only\n")
    const config = {
      ...space.config,
      check: {
        translationGroups: [
          {
            name: "docs",
            languages: [
              { code: "en", prefix: "en/" },
              { code: "ko", prefix: "ko/" },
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
    }
    const editor = client(config)
    await editor.request("initialize", {})
    const ready = editor.diagnostics(space.uri("docs/en/guide.md"))
    editor.notify("initialized")
    await ready
    for (const [file, expected] of [
      ["docs/en/guide.md", "docs/ko/guide.md"],
      ["docs/terms/en/guide.md", "docs/terms/ko/guide.md"],
    ]) {
      expect(
        (
          await editor.request("cudoc/counterpart", {
            textDocument: { uri: space.uri(file!) },
          })
        ).result,
      ).toEqual([{ language: "ko", uri: space.uri(expected!) }])
    }
    expect(
      (
        await editor.request("cudoc/counterpart", {
          textDocument: { uri: space.uri("docs/terms/en/only.md") },
        })
      ).result,
    ).toEqual([])
    await editor.request("shutdown")
    editor.notify("exit")
    expect(await editor.served).toBe(0)
  })
  it("publishes the checker's issues and offers its suggestions as fixes", async () => {
    const space = workspace()
    const editor = client(space.config)
    const init = await editor.request("initialize", { capabilities: {} })
    expect(init.result).toMatchObject({
      capabilities: {
        textDocumentSync: { openClose: true, change: 1 },
        codeActionProvider: { codeActionKinds: ["quickfix"] },
      },
      serverInfo: { name: "cudoc" },
    })
    const guide = space.uri("docs/en/guide.md")
    const published = editor.diagnostics(guide)
    editor.notify("initialized")
    const { params } = await published
    const diagnostics = params!.diagnostics as {
      code: string
      severity: number
      range: { start: { line: number; character: number } }
      data: { reference: string; suggestions: string[] }
    }[]
    expect(
      diagnostics.map((d) => [
        d.code,
        d.severity,
        d.range.start.line,
        d.data.reference,
        d.data.suggestions,
      ]),
    ).toEqual([
      ["undefined-variable", 1, 2, "(=sdk.versoin)", ["(=sdk.version)"]],
      [
        "missing-document",
        1,
        2,
        "./instal.md",
        ["./install.md", "../ko/install.md"],
      ],
    ])
    const missing = diagnostics[1]!

    // The edit replaces the reference, not the whole link it is in.
    const actions = (
      await editor.request("textDocument/codeAction", {
        textDocument: { uri: guide },
        range: missing.range,
        context: { diagnostics: [missing] },
      })
    ).result as {
      title: string
      kind: string
      isPreferred?: boolean
      edit: { changes: Record<string, { range: unknown; newText: string }[]> }
    }[]
    const replaced = {
      start: { line: 2, character: 23 },
      end: { line: 2, character: 34 },
    }
    expect(actions).toEqual(
      ["./install.md", "../ko/install.md"].map((newText, index) => ({
        title: `Replace with ${newText}`,
        kind: "quickfix",
        diagnostics: [missing],
        ...(index === 0 ? { isPreferred: true } : {}),
        edit: { changes: { [guide]: [{ range: replaced, newText }] } },
      })),
    )

    // Fixed on disk and saved: the file's diagnostics are cleared.
    space.write(
      "docs/en/guide.md",
      "# Guide\n\nSee [the install page](./install.md) for SDK (=sdk.version).\n",
    )
    const cleared = editor.diagnostics(guide)
    editor.notify("textDocument/didSave", { textDocument: { uri: guide } })
    expect((await cleared).params!.diagnostics).toEqual([])

    expect(
      (
        await editor.request("cudoc/counterpart", {
          textDocument: { uri: guide },
        })
      ).result,
    ).toEqual([{ language: "ko", uri: space.uri("docs/ko/guide.md") }])

    const unknown = await editor.request("textDocument/hover", {})
    expect(unknown.error?.code).toBe(-32601)
    expect((await editor.request("shutdown")).result).toBeNull()
    editor.notify("exit")
    expect(await editor.served).toBe(0)
  })

  it("logs a collection that fails and keeps serving", async () => {
    const space = workspace()
    // A document collection cannot read stops the pass.
    space.write("docs/en/broken.md", "---\ntitle: [unclosed\n---\n\n# Broken\n")
    const editor = client(space.config)
    await editor.request("initialize", {})
    const failed = (type: number) =>
      editor.wait(
        (m) =>
          m.method === "window/logMessage" &&
          (m.params as { type: number }).type === type,
      )
    const logged = failed(1)
    editor.notify("initialized")
    const { message } = (await logged).params as { message: string }
    expect(message).toMatch(/^cudoc: /)
    expect(message).not.toMatch(/^cudoc: cudoc/)

    // Fixed and saved, the next pass runs and publishes.
    space.write("docs/en/broken.md", "# Broken\n")
    const guide = space.uri("docs/en/guide.md")
    const published = editor.diagnostics(guide)
    const checked = failed(3)
    editor.notify("textDocument/didSave", {
      textDocument: { uri: space.uri("docs/en/broken.md") },
    })
    expect(
      ((await published).params!.diagnostics as { code: string }[]).map(
        (d) => d.code,
      ),
    ).toEqual(["undefined-variable", "missing-document"])
    expect(((await checked).params as { message: string }).message).toMatch(
      /^cudoc: checked 5 documents/,
    )
    // An exit without a shutdown request is the protocol's error exit.
    editor.notify("exit")
    expect(await editor.served).toBe(1)
  })

  it("answers a request its handler fails on with an error", async () => {
    const space = workspace()
    const editor = client(space.config)
    await editor.request("initialize", {})
    const published = editor.diagnostics(space.uri("docs/en/guide.md"))
    editor.notify("initialized")
    await published
    // An unsaved buffer's URI names no file to pair.
    const answer = await editor.request("cudoc/counterpart", {
      textDocument: { uri: "untitled:Untitled-1" },
    })
    expect(answer.error?.code).toBe(-32603)
    expect(answer.error?.message).toMatch(/^cudoc: /)
    editor.notify("exit")
    expect(await editor.served).toBe(1)
  })

  it("refuses to replace a library another compiler collected", async () => {
    const space = workspace()
    // The site's collector wrote the library with its host compiler.
    const { buildDocuments } = await import("../src/node/library.js")
    const { compileDocument } = await import("../src/markdown.js")
    buildDocuments({
      sourceRoot: space.config.sourceRoot,
      outDir: space.config.outDir,
      compiler: (source, context) =>
        compileDocument(source, { ...context.options }),
      compilerId: "host-compiler",
    })
    const manifest = path.join(space.config.outDir, "manifest.json")
    const written = fs.readFileSync(manifest, "utf8")
    const editor = client(space.config)
    await editor.request("initialize", {})
    const logged = editor.wait(
      (m) =>
        m.method === "window/logMessage" &&
        (m.params as { type: number }).type === 1,
    )
    editor.notify("initialized")
    expect(((await logged).params as { message: string }).message).toMatch(
      /^cudoc lsp: .+ was collected with host-compiler for markdown, and this configuration collects with cudoc-markdown-v1 for markdown\./,
    )
    expect(fs.readFileSync(manifest, "utf8")).toBe(written)
    editor.notify("exit")
    expect(await editor.served).toBe(1)
  })
})

describe("the configured cache file", () => {
  it("starts no pass when it changes, as the library does not", async () => {
    const space = workspace()
    const cache = path.join(space.root, "check-cache.json")
    const editor = client({
      ...space.config,
      check: { ...space.config.check, cache },
    })
    await editor.request("initialize", {})
    const checked = () =>
      editor.wait(
        (m) =>
          m.method === "window/logMessage" &&
          String((m.params as { message?: string }).message).startsWith(
            "cudoc: checked",
          ),
      )
    const first = checked()
    editor.notify("initialized")
    await first
    // The pass wrote the cache; the editor reports the change back.
    let passes = 0
    const counting = (async () => {
      for (;;) {
        await checked()
        passes++
      }
    })()
    void counting
    editor.notify("workspace/didChangeWatchedFiles", {
      changes: [
        { uri: pathToFileURL(cache).href, type: 2 },
        { uri: pathToFileURL(`${cache}.0123456789abcdef.tmp`).href, type: 1 },
      ],
    })
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(passes).toBe(0)
    // A document's change still starts one.
    fs.appendFileSync(path.join(space.root, "docs/en/install.md"), "\nMore.\n")
    editor.notify("workspace/didChangeWatchedFiles", {
      changes: [{ uri: space.uri("docs/en/install.md"), type: 2 }],
    })
    for (let i = 0; i < 100 && passes === 0; i++)
      await new Promise((resolve) => setTimeout(resolve, 50))
    expect(passes).toBe(1)
    editor.notify("exit")
    await editor.served
  })

  it("still reads a document that shares the cache's name stem", async () => {
    const space = workspace()
    const cache = path.join(space.root, "docs/en/install")
    const editor = client({
      ...space.config,
      check: { ...space.config.check, cache },
    })
    await editor.request("initialize", {})
    const checked = () =>
      editor.wait(
        (m) =>
          m.method === "window/logMessage" &&
          String((m.params as { message?: string }).message).startsWith(
            "cudoc: checked",
          ),
      )
    const first = checked()
    editor.notify("initialized")
    await first
    const next = checked()
    fs.appendFileSync(path.join(space.root, "docs/en/install.md"), "\nMore.\n")
    editor.notify("workspace/didChangeWatchedFiles", {
      changes: [{ uri: space.uri("docs/en/install.md"), type: 2 }],
    })
    await next
    editor.notify("exit")
    await editor.served
  })
})

describe("what starts a pass", () => {
  const WATCHES = {
    workspace: { didChangeWatchedFiles: { dynamicRegistration: true } },
  }
  const started = async (capabilities = {}) => {
    const space = workspace()
    const editor = client(space.config)
    await editor.request("initialize", { capabilities })
    const checked = () =>
      editor.wait(
        (m) =>
          m.method === "window/logMessage" &&
          String((m.params as { message?: string }).message).startsWith(
            "cudoc: checked",
          ),
      )
    const first = checked()
    editor.notify("initialized")
    await first
    const count = { passes: 0 }
    void (async () => {
      for (;;) {
        await checked()
        count.passes++
      }
    })()
    const file = path.join(space.root, "docs/en/install.md")
    const uri = space.uri("docs/en/install.md")
    const settle = () => new Promise((resolve) => setTimeout(resolve, 800))
    return { space, editor, count, file, uri, settle }
  }

  it("runs one pass for a save the editor reports twice", async () => {
    const { editor, count, file, uri, settle } = await started(WATCHES)
    fs.appendFileSync(file, "\nMore.\n")
    editor.notify("textDocument/didSave", { textDocument: { uri } })
    // The watcher's report of the same write comes while the pass runs.
    for (let i = 0; i < 100 && count.passes === 0; i++) {
      editor.notify("workspace/didChangeWatchedFiles", {
        changes: [{ uri, type: 2 }],
      })
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    await settle()
    expect(count.passes).toBe(1)
    // A later write is a change of its own.
    fs.appendFileSync(file, "\nAgain.\n")
    editor.notify("workspace/didChangeWatchedFiles", {
      changes: [{ uri, type: 2 }],
    })
    await settle()
    expect(count.passes).toBe(2)
    editor.notify("exit")
    await editor.served
  })

  it("runs a pass for every save of an editor that watches no files", async () => {
    const { editor, count, uri, settle } = await started()
    editor.notify("textDocument/didSave", { textDocument: { uri } })
    await settle()
    expect(count.passes).toBe(1)
    editor.notify("exit")
    await editor.served
  })

  it("keeps running after a save whose address names no file", async () => {
    const { editor, count, file, uri, settle } = await started(WATCHES)
    editor.notify("textDocument/didSave", {
      textDocument: { uri: "file:///tmp/a%2Fb.md" },
    })
    await settle()
    const before = count.passes
    fs.appendFileSync(file, "\nMore.\n")
    editor.notify("textDocument/didSave", { textDocument: { uri } })
    await settle()
    expect(count.passes).toBe(before + 1)
    editor.notify("exit")
    await editor.served
  })

  it("passes over what a development server builds, and reads an image", async () => {
    const { space, editor, count, settle } = await started()
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(space.root)
    try {
      const uriOf = (name: string) =>
        pathToFileURL(path.join(space.root, name)).href
      editor.notify("workspace/didChangeWatchedFiles", {
        changes: [
          { uri: uriOf(".next/server/app.js"), type: 2 },
          { uri: uriOf("node_modules/a/index.js"), type: 2 },
          { uri: uriOf("_site/index.html"), type: 2 },
          { uri: uriOf("dist/index.html"), type: 2 },
          // The folder a pass writes its library in, changed by the pass.
          { uri: uriOf("docs"), type: 2 },
        ],
      })
      await settle()
      expect(count.passes).toBe(0)
      editor.notify("workspace/didChangeWatchedFiles", {
        changes: [{ uri: uriOf("public/new.png"), type: 1 }],
      })
      await settle()
      expect(count.passes).toBe(1)
      // A page may show an image a dot folder holds.
      editor.notify("workspace/didChangeWatchedFiles", {
        changes: [{ uri: uriOf("docs/.gitbook/assets/x.png"), type: 1 }],
      })
      await settle()
      expect(count.passes).toBe(2)
    } finally {
      cwd.mockRestore()
    }
    editor.notify("exit")
    await editor.served
  })
})

describe("what a change report names", () => {
  const passes = async (config: object, cwd: string, uris: string[]) => {
    const editor = client(config as never)
    await editor.request("initialize", {})
    editor.notify("initialized")
    const checked = () =>
      editor.wait((m) =>
        String((m.params as { message?: string })?.message).startsWith(
          "cudoc: checked",
        ),
      )
    await checked()
    const spy = vi.spyOn(process, "cwd").mockReturnValue(cwd)
    try {
      editor.notify("workspace/didChangeWatchedFiles", {
        changes: uris.map((uri) => ({ uri, type: 2 })),
      })
      return await Promise.race([
        checked().then(() => true),
        new Promise<boolean>((done) => setTimeout(() => done(false), 800)),
      ])
    } finally {
      spy.mockRestore()
      editor.notify("exit")
      await editor.served
    }
  }

  it("knows its own library through a linked folder", async () => {
    const space = workspace()
    const link = `${space.root}-link`
    roots.push(link)
    fs.symlinkSync(space.root, link)
    const through = (file: string) => pathToFileURL(path.join(link, file)).href
    expect(
      await passes(space.config, space.root, [through(".cudoc/manifest.json")]),
    ).toBe(false)
    space.write("docs/a.png", "")
    expect(
      await passes(space.config, space.root, [through("docs/a.png")]),
    ).toBe(true)
  })

  /** A workspace, a link to it, and what an editor hears about its guide. */
  const heard = async (
    params: (link: string, root: string) => Record<string, unknown>,
    speaks: "link" | "root",
  ) => {
    const space = workspace()
    const link = `${space.root}-link`
    roots.push(link)
    fs.symlinkSync(space.root, link)
    const href = (dir: string, file = "") =>
      pathToFileURL(path.join(dir, file)).href
    const own = speaks === "link" ? link : space.root
    const editor = client(space.config)
    await editor.request("initialize", params(href(link), href(space.root)))
    const published = editor.diagnostics(href(own, "docs/en/guide.md"))
    editor.notify("initialized")
    expect((await published).params!.diagnostics).toHaveLength(2)
    const { result } = await editor.request("cudoc/counterpart", {
      textDocument: { uri: href(own, "docs/en/guide.md") },
    })
    expect(result).toEqual([
      { language: "ko", uri: href(own, "docs/ko/guide.md") },
    ])
    return { space, editor, uri: (file: string) => href(own, file) }
  }
  const named = (...uris: string[]) =>
    uris.map((uri, index) => ({ uri, name: String(index) }))

  it.each([
    ["its folders", (link: string) => ({ workspaceFolders: named(link) })],
    ["a root alone", (link: string) => ({ rootUri: link })],
  ])(
    "speaks of a linked folder's files as an editor that names %s does",
    async (_, params) => {
      const { space, editor, uri } = await heard(params, "link")
      // A failure is shown at the same address, and cleared there.
      const broken = "docs/en/install.md"
      const says = async (text: string) => {
        space.write(broken, text)
        const next = editor.diagnostics(uri(broken))
        editor.notify("textDocument/didSave", {
          textDocument: { uri: uri(broken) },
        })
        return (await next).params!.diagnostics
      }
      expect(
        await says("# Install\n\n```cudoc-embed\nsources: [gone.md]\n```\n"),
      ).toMatchObject([{ code: "collection-failed" }])
      expect(await says("# Install\n")).toEqual([])
      editor.notify("exit")
      await editor.served
    },
  )

  it("finds a root that is a link by the folder it leads to", async () => {
    const space = workspace()
    const link = `${space.root}-root`
    roots.push(link)
    fs.symlinkSync(path.join(space.root, "docs"), link)
    const config = { ...space.config, sourceRoot: link }
    for (const [opened, file] of [
      // The editor opened what the root leads to, and then the root itself.
      [path.join(space.root, "docs"), path.join(space.root, "docs")],
      [link, link],
    ] as const) {
      const editor = client(config)
      await editor.request("initialize", {
        rootUri: pathToFileURL(opened).href,
      })
      const published = editor.diagnostics(
        pathToFileURL(path.join(file, "en/guide.md")).href,
      )
      editor.notify("initialized")
      expect((await published).params!.diagnostics).toHaveLength(2)
      editor.notify("exit")
      await editor.served
    }
  })

  it("keeps the path through a root linked inside a linked folder", async () => {
    const space = workspace()
    const elsewhere = `${space.root}-elsewhere`
    const link = `${space.root}-link`
    roots.push(elsewhere, link)
    fs.renameSync(path.join(space.root, "docs"), elsewhere)
    fs.symlinkSync(elsewhere, path.join(space.root, "docs"))
    fs.symlinkSync(space.root, link)
    const editor = client(space.config)
    await editor.request("initialize", { rootUri: pathToFileURL(link).href })
    const published = editor.diagnostics(
      pathToFileURL(path.join(link, "docs/en/guide.md")).href,
    )
    editor.notify("initialized")
    expect((await published).params!.diagnostics).toHaveLength(2)
    editor.notify("exit")
    await editor.served
  })

  it("names a file by the innermost folder that holds it", async () => {
    const space = workspace()
    const inner = `${space.root}-docs`
    roots.push(inner)
    fs.symlinkSync(path.join(space.root, "docs"), inner)
    const editor = client(space.config)
    await editor.request("initialize", {
      // One of them no address of a file, which the others are read past.
      workspaceFolders: named(
        "file:///tmp/a%2Fb",
        "untitled:folder",
        pathToFileURL(space.root).href,
        pathToFileURL(inner).href,
      ),
    })
    const published = editor.diagnostics(
      pathToFileURL(path.join(inner, "en/guide.md")).href,
    )
    editor.notify("initialized")
    expect((await published).params!.diagnostics).toHaveLength(2)
    editor.notify("exit")
    await editor.served
  })

  it("keeps to its own folder when an editor opened it through a link too", async () => {
    const { editor } = await heard(
      (link, root) => ({
        rootUri: root,
        workspaceFolders: named(link, root),
      }),
      "root",
    )
    editor.notify("exit")
    await editor.served
  })

  it("reads an output folder that holds documents or assets", async () => {
    const space = workspace()
    space.write("build/docs/a.md", "# A\n")
    space.write("out/x.png", "")
    const config = {
      ...space.config,
      sourceRoot: path.join(space.root, "build/docs"),
      check: { assetDirs: [path.join(space.root, "out")] },
    }
    for (const file of ["build/docs/new.png", "out/x.png"])
      expect(await passes(config, space.root, [space.uri(file)])).toBe(true)
    // A document of a root around the folder is one too; a page built there
    // is not.
    const around = {
      ...space.config,
      sourceRoot: path.join(space.root, "docs"),
    }
    const inside = (file: string) =>
      passes(around, path.join(space.root, "docs"), [space.uri(file)])
    space.write("docs/dist/new.html", "")
    expect(await inside("docs/dist/new.html")).toBe(false)
    expect(await inside("docs/dist/removed.md")).toBe(true)
  })
})

describe("a pass that fails", () => {
  const opened = async (params = {}) => {
    const space = workspace()
    const editor = client(space.config)
    await editor.request("initialize", params)
    editor.notify("initialized")
    await editor.wait((m) =>
      String((m.params as { message?: string })?.message).startsWith(
        "cudoc: checked",
      ),
    )
    const file = path.join(space.root, "docs/en/install.md")
    const uri = space.uri("docs/en/install.md")
    const save = (text: string) => {
      fs.writeFileSync(file, text)
      editor.notify("textDocument/didSave", { textDocument: { uri } })
      return editor.diagnostics(uri)
    }
    return { space, editor, uri, save }
  }
  const failure = (message: Message) =>
    (
      message.params!.diagnostics as {
        code: string
        severity: number
        message: string
        range: unknown
      }[]
    ).filter(({ code }) => code === "collection-failed")

  it("shows an embed without a source on its fence, and clears it", async () => {
    const { editor, save } = await opened()
    const failed = failure(
      await save(
        "# Install\n\nText.\n\n```cudoc-embed\nsources: [gone.md]\n```\n",
      ),
    )
    expect(failed).toEqual([
      expect.objectContaining({
        severity: 1,
        message: expect.stringContaining("gone"),
        range: {
          start: { line: 4, character: 0 },
          end: { line: 4, character: 14 },
        },
      }),
    ])
    expect(failure(await save("# Install\n\nText.\n"))).toEqual([])
    editor.notify("exit")
    await editor.served
  })

  it("fails once for a save the editor's watcher reports too", async () => {
    const { editor, uri, save } = await opened({
      capabilities: {
        workspace: { didChangeWatchedFiles: { dynamicRegistration: true } },
      },
    })
    await save("# Install\n\n```cudoc-embed\nsources: [gone.md]\n```\n")
    const errors = () =>
      Promise.race([
        editor.wait(
          (m) => m.method === "window/logMessage" && m.params?.type === 1,
        ),
        new Promise((resolve) => setTimeout(() => resolve("none"), 800)),
      ])
    expect(await errors()).not.toBe("none")
    editor.notify("workspace/didChangeWatchedFiles", {
      changes: [{ uri, type: 2 }],
    })
    expect(await errors()).toBe("none")
    editor.notify("exit")
    await editor.served
  })

  it("runs again for the same text once a failure no document caused is over", async () => {
    const { space, editor, uri } = await opened({
      capabilities: {
        workspace: { didChangeWatchedFiles: { dynamicRegistration: true } },
      },
    })
    const logged = (type: number) =>
      editor.wait(
        (m) => m.method === "window/logMessage" && m.params?.type === type,
      )
    const manifest = path.join(space.root, ".cudoc/manifest.json")
    const kept = fs.readFileSync(manifest, "utf8")
    fs.writeFileSync(
      manifest,
      JSON.stringify({ ...JSON.parse(kept), compilerId: "another" }),
    )
    space.write("docs/en/install.md", "# Install\n\nRun it again.\n")
    const failed = logged(1)
    editor.notify("textDocument/didSave", { textDocument: { uri } })
    expect(((await failed).params as { message: string }).message).toContain(
      "another",
    )
    fs.writeFileSync(manifest, kept)
    const checked = logged(3)
    editor.notify("workspace/didChangeWatchedFiles", {
      changes: [{ uri, type: 2 }],
    })
    expect(((await checked).params as { message: string }).message).toContain(
      "checked",
    )
    editor.notify("exit")
    await editor.served
  })

  it("shows its progress to an editor that can", async () => {
    const { editor } = await opened({
      capabilities: { window: { workDoneProgress: true } },
    })
    const create = await editor.wait(
      (m) => m.method === "window/workDoneProgress/create",
    )
    const kinds = ["begin", "end"].map((kind) =>
      editor.wait(
        (m) =>
          m.method === "$/progress" &&
          m.params?.token === create.params?.token &&
          (m.params?.value as { kind: string }).kind === kind,
      ),
    )
    await Promise.all(kinds)
    editor.notify("exit")
    await editor.served
  })
})

describe("another folder of the workspace", () => {
  const WATCHES = {
    workspace: { didChangeWatchedFiles: { dynamicRegistration: true } },
  }
  it("starts no pass when a library is written there", async () => {
    const space = workspace()
    const other = workspace()
    const editor = client(space.config)
    await editor.request("initialize", { capabilities: WATCHES })
    const checked = () =>
      editor.wait((m) =>
        String((m.params as { message?: string })?.message).startsWith(
          "cudoc: checked",
        ),
      )
    editor.notify("initialized")
    await checked()
    let passes = 0
    void (async () => {
      for (;;) {
        await checked()
        passes++
      }
    })()
    const settle = () => new Promise((resolve) => setTimeout(resolve, 800))
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(space.root)
    try {
      const report = async (...files: string[]) => {
        editor.notify("workspace/didChangeWatchedFiles", {
          changes: files.map((file) => ({ uri: other.uri(file), type: 3 })),
        })
        await settle()
        return passes
      }
      expect(
        await report(
          ".cudoc/documents.lock",
          "library.lock",
          "library.lock.12-ab",
          "library.cudoc-staging-a1b2c3/manifest.json",
          "library.previous-12ab/embeds.json",
          "library/documents/a.json",
          "library.check-cache.json.0123456789abcdef.tmp",
        ),
      ).toBe(0)
      // Nor does a site inside this one, whose library is below its folder.
      editor.notify("workspace/didChangeWatchedFiles", {
        changes: [
          { uri: space.uri("sites/b/.cudoc/documents.lock"), type: 3 },
          { uri: space.uri("sites/b/.cudoc/documents/a.json"), type: 1 },
        ],
      })
      await settle()
      expect(passes).toBe(0)
      // A page may show an image from beside the site.
      expect(await report("assets/logo.png")).toBe(1)
    } finally {
      cwd.mockRestore()
    }
    editor.notify("exit")
    await editor.served
  })
})

describe("a file name the disk keeps decomposed", () => {
  it("is spoken of as the editor that opened it spells it", async () => {
    const space = workspace()
    const disk = "가이드".normalize("NFD")
    space.write(`docs/en/${disk}.md`, "# G\n\n[x](./none.md)\n")
    space.write(`docs/ko/${disk}.md`, "# G\n")
    const editor = client(space.config)
    await editor.request("initialize", { rootUri: space.uri("") })
    const stored = editor.diagnostics(space.uri(`docs/en/${disk}.md`))
    editor.notify("initialized")
    const { diagnostics } = (await stored).params!
    expect(diagnostics).toHaveLength(1)
    const uri = space.uri("docs/en/가이드.md")
    expect(uri).not.toBe(space.uri(`docs/en/${disk}.md`))
    const moved = editor.diagnostics(uri)
    const cleared = editor.diagnostics(space.uri(`docs/en/${disk}.md`))
    editor.notify("textDocument/didOpen", {
      textDocument: { uri, text: "# G\n\n[x](./none.md)\n" },
    })
    expect((await moved).params!.diagnostics).toEqual(diagnostics)
    expect((await cleared).params!.diagnostics).toEqual([])
    // Where the file system takes either spelling, as macOS does.
    if (fs.existsSync(path.join(space.root, "docs/en/가이드.md"))) {
      const { result } = await editor.request("cudoc/counterpart", {
        textDocument: { uri },
      })
      expect(result).toEqual([
        { language: "ko", uri: space.uri(`docs/ko/${disk}.md`) },
      ])
    }
    // The next pass keeps to that spelling.
    const again = editor.diagnostics(uri)
    editor.notify("textDocument/didSave", { textDocument: { uri } })
    expect((await again).params!.diagnostics).toHaveLength(1)
    editor.notify("exit")
    await editor.served
  })
})
