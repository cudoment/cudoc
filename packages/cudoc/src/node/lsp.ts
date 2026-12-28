/**
 * `cudoc lsp`: the reference checker as a language server, over stdio.
 *
 * An editor starts it with the same configuration `cudoc collect` and
 * `cudoc check` read. When the editor is ready, after every save, and after
 * a change on disk the editor's watcher reports, the server collects the
 * library incrementally, as `cudoc collect --watch` does, and checks it;
 * each issue becomes a diagnostic on the file it is in, a suggestion the
 * checker made becomes a quick fix, and the custom `cudoc/counterpart`
 * request names a document's translations.
 *
 * It speaks the subset of the Language Server Protocol that needs: one
 * full-text document sync, watched files, diagnostics, code actions,
 * shutdown. The protocol's messages are JSON-RPC 2.0 with a
 * `Content-Length` header each.
 */

import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import type { Readable, Writable } from "node:stream"
import {
  collectDocuments,
  previousCollection,
  type CollectConfig,
  type CollectionState,
} from "./watch.js"
import {
  checkReferences,
  embedFences,
  type CheckOptions,
  type ReferenceIssue,
} from "./check.js"
import { failurePlaces } from "./failures.js"
import {
  readSources,
  hasSourceChecks,
  isSourceStageIssue,
  withCommandCache,
} from "./source-rules.js"
import { resolveRoots, sourceFileOf, type ResolvedRoot } from "./roots.js"
import { contained, realPath } from "./storage.js"
import { nfc } from "./tree.js"
import {
  resolveTranslationGroups,
  translationId,
  translationKey,
} from "./translations.js"

/** The configuration `cudoc collect` reads, with its `check` options. */
export type LanguageServerConfig = CollectConfig & { check?: CheckOptions }

export type LanguageServerStreams = {
  input: Readable
  output: Writable
}

type Message = {
  jsonrpc: "2.0"
  id?: number | string | null
  method?: string
  params?: Record<string, unknown>
  result?: unknown
  error?: { code: number; message: string }
}

type Position = { line: number; character: number }
type Range = { start: Position; end: Position }
type Diagnostic = {
  range: Range
  severity: 1 | 2
  code: string
  source: "cudoc"
  message: string
  data: {
    reference: string
    suggestions: string[]
    rule?: string
    /**
     * The issue's own fix, as an edit of the file the check read, and the
     * SHA-256 of that text, so it is offered only while the file holds it.
     */
    fix?: { text: string; range: Range; checked: string }
  }
}

const VERSION = (() => {
  try {
    return String(
      JSON.parse(
        fs.readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
      ).version,
    )
  } catch {
    return "0.0.0"
  }
})()

/**
 * Reads `Content-Length` framed messages from a stream as they arrive.
 * Returns the function that stops reading.
 */
function readMessages(
  input: Readable,
  receive: (message: Message) => void,
): () => void {
  let buffer = Buffer.alloc(0)
  const read = (chunk: Buffer | string) => {
    buffer = Buffer.concat([
      buffer,
      typeof chunk === "string" ? Buffer.from(chunk) : chunk,
    ])
    for (;;) {
      const end = buffer.indexOf("\r\n\r\n")
      if (end < 0) return
      const header = buffer.subarray(0, end).toString("ascii")
      const length = Number(header.match(/Content-Length:\s*(\d+)/i)?.[1])
      if (!Number.isFinite(length)) {
        // Not a header this protocol writes: drop it and read on.
        buffer = buffer.subarray(end + 4)
        continue
      }
      if (buffer.length < end + 4 + length) return
      const body = buffer.subarray(end + 4, end + 4 + length).toString("utf8")
      buffer = buffer.subarray(end + 4 + length)
      let message: Message
      try {
        message = JSON.parse(body) as Message
      } catch {
        // A body that is not JSON answers nothing.
        continue
      }
      receive(message)
    }
  }
  input.on("data", read)
  return () => {
    input.off("data", read)
    input.pause()
  }
}

/** An issue's place as an editor range, from unist's 1-based points. */
const rangeOf = (issue: Pick<ReferenceIssue, "position">): Range => {
  const point = (line?: number, column?: number): Position => ({
    line: Math.max(0, (line ?? 1) - 1),
    character: Math.max(0, (column ?? 1) - 1),
  })
  const start = issue.position?.start
  const end = issue.position?.end ?? start
  return {
    start: point(start?.line, start?.column),
    end: point(end?.line, end?.column),
  }
}

/** The text between two editor positions of a document. */
const offsetOf = (text: string, position: Position): number => {
  let offset = 0
  for (let line = 0; line < position.line; line++) {
    const next = text.indexOf("\n", offset)
    if (next < 0) return text.length
    offset = next + 1
  }
  return Math.min(text.length, offset + position.character)
}
const positionOf = (text: string, offset: number): Position => {
  const before = text.slice(0, offset)
  const line = before.split("\n").length - 1
  return { line, character: offset - (before.lastIndexOf("\n") + 1) }
}

/**
 * Folders a development server or a tool writes to all the time, which hold
 * nothing a collection reads.
 */
const BUILD_FOLDERS = new Set([
  "node_modules",
  ".git",
  ".next",
  ".astro",
  ".docusaurus",
  ".vite",
  ".cache",
  ".turbo",
])

/**
 * Folders a host builds into, beside the configuration. A site may keep its
 * documents or images in one, so the name alone does not decide.
 */
const OUTPUT_FOLDERS = new Set(["_site", "build", "dist", "out"])

/**
 * What a pass of another site writes: a library is JSON files in a
 * directory, with its marker, and the lock, the staging, backup and
 * committed directories and the check's cache are named after it. A dot folder, `.cudoc` by
 * default, holds nothing another site shows either.
 */
const LIBRARY_WRITES =
  /^\.(?!\.?$)|\.json$|\.lock(?:\.|$)|\.(?:cudoc-staging|previous|committed)-|\.[0-9a-f]{16}\.tmp$/

/** The path in a file's address, or `undefined` when it names none. */
const pathOf = (uri: string): string | undefined => {
  try {
    return fileURLToPath(uri)
  } catch {
    return undefined
  }
}

/**
 * The folders an editor opened, as spelled and as they are, in the order a
 * file is looked for in them. An editor with several folders names them all
 * to each folder's server and gives that server's own as `rootUri`, so it
 * comes first, and then the innermost.
 */
const foldersOf = (params: Record<string, unknown>) => {
  const resolved = (uris: string[]) =>
    uris.flatMap((uri) => {
      try {
        const spelled = path.resolve(fileURLToPath(uri))
        return [{ spelled, real: realPath(spelled) }]
      } catch {
        // A folder that is no file here holds none of this site's.
        return []
      }
    })
  const given =
    (params.workspaceFolders as { uri: string }[] | null | undefined) ?? []
  return [
    ...resolved(typeof params.rootUri === "string" ? [params.rootUri] : []),
    ...resolved(given.map(({ uri }) => uri)).sort(
      (a, b) => b.real.length - a.real.length,
    ),
  ]
}

/** A file through its real path, as a root may be spelled another way. */
const realFile = (file: string): string => {
  try {
    return fs.realpathSync(file)
  } catch {
    return path.resolve(file)
  }
}

/** The compiler a configuration without one collects with. */
const STANDALONE_COMPILER = "cudoc-markdown-v1"

/**
 * Throws when the library in `outDir` was collected with another compiler or
 * for another host than the configuration names. A pass writes the library
 * the site's build reads, and a configuration that only sets up the check,
 * as a site that collects with a script of its own may keep, would replace
 * the host's library with one the plain Markdown compiler made.
 */
const refuseOtherCompiler = (config: CollectConfig) => {
  const outDir = config.outDir ?? ".cudoc/documents"
  let manifest: { compilerId?: string; options?: { host?: string } }
  try {
    manifest = JSON.parse(
      fs.readFileSync(path.join(outDir, "manifest.json"), "utf8"),
    )
  } catch {
    return
  }
  const collected = `${manifest.compilerId ?? STANDALONE_COMPILER} for ${manifest.options?.host ?? "markdown"}`
  const configured = `${config.compilerId ?? STANDALONE_COMPILER} for ${config.host ?? "markdown"}`
  if (collected !== configured)
    throw new Error(
      `cudoc lsp: ${outDir} was collected with ${collected}, and this configuration collects with ${configured}. Give cudoc lsp the configuration the site collects with, so it does not replace that library.`,
    )
}

/**
 * Serves one editor until it sends `exit` or closes the input, and stops
 * reading the input then. Resolves with the exit code the protocol asks
 * for: 0 after a `shutdown` request, 1 without one.
 */
export function serveLanguageServer(
  config: LanguageServerConfig,
  { input, output }: LanguageServerStreams,
): Promise<number> {
  const { check: givenCheck = {}, ...collectConfig } = config
  const checkOptions = withCommandCache(
    givenCheck,
    collectConfig.outDir ?? ".cudoc/documents",
  )
  const translationSets = resolveTranslationGroups(checkOptions)
  let state: CollectionState = previousCollection(
    collectConfig.outDir ?? ".cudoc/documents",
  )
  /** The text of each document the editor has open, by URI. */
  const open = new Map<string, string>()
  /**
   * The address of each file the editor opened, by the path in it, composed.
   * macOS may keep a Korean or accented name decomposed, and an editor that
   * composes it matches no other spelling with the document it shows.
   */
  const spelledBy = new Map<string, string>()
  /** The diagnostics of the last pass by file, to clear the ones fixed. */
  let published = new Map<string, Diagnostic[]>()
  /**
   * Where a pass writes: the library in `outDir` and the lock and the
   * staging, backup and committed directories beside it, all named after it,
   * so one prefix covers them. A change there is the server's own and starts
   * no pass.
   */
  const written = (() => {
    const outDir = path.resolve(collectConfig.outDir ?? ".cudoc/documents")
    // Compared composed, as `readable` hands the files over. The check's cache, wherever it is named, and its temporary files,
    // which every pass may write too.
    const spellings = (file: string) => {
      const names = new Set([nfc(file)])
      try {
        names.add(
          nfc(
            path.join(fs.realpathSync(path.dirname(file)), path.basename(file)),
          ),
        )
      } catch {
        // A parent that does not exist yet has no other spelling.
      }
      return [...names]
    }
    // The library's own names start with outDir; the cache is the named file
    // or one of its random temporary files, never a document sharing its stem.
    const tests = spellings(outDir).map(
      (prefix) => (file: string) => file.startsWith(prefix),
    )
    if (typeof checkOptions.cache === "string")
      for (const cache of spellings(path.resolve(checkOptions.cache)))
        tests.push(
          (file) =>
            file === cache ||
            (file.startsWith(`${cache}.`) &&
              /^\.[0-9a-f]{16}\.tmp$/.test(file.slice(cache.length))),
        )
    return tests
  })()
  /** The folders a pass reads, as they are, composed. */
  const inputs = () =>
    [
      ...resolveRoots(collectConfig).map((root) => root.dir),
      ...(checkOptions.assetDirs ?? []),
    ].map((dir) => nfc(realPath(dir)))
  /**
   * Whether a pass reads this file of an output folder: the folder holds a
   * root or an asset directory, or the file is a document of a root around it.
   */
  const readsInto = (folder: string, file: string) => {
    const output = nfc(realPath(folder))
    return inputs().some(
      (root) =>
        contained(output, root) ||
        (/\.mdx?$/i.test(file) && contained(root, file)),
    )
  }
  /** Whether a change on disk is one a pass should read. */
  const readable = (uri: string) => {
    if (!uri.startsWith("file:")) return false
    // A folder the editor opened through a link is reported as spelled there,
    // while this process knows its real path, so both are compared.
    const given = fileURLToPath(uri)
    const spelled = nfc(given)
    const real = nfc(realPath(given))
    if (written.some((owns) => owns(spelled) || owns(real))) return false
    const working = nfc(realPath(process.cwd()))
    const here = nfc(process.cwd())
    const file = contained(working, real) ? real : spelled
    // Read from the configuration's folder down, so a checkout under a
    // folder of one of these names is read. Other dot folders are too: a
    // root may be one, and a page may show an image in one.
    const relative = path
      .relative(file === real ? working : here, file)
      .split(path.sep)
    // An editor with several folders reports each one's changes to every
    // server. Another site's library, its lock and the directories beside
    // it are no input here, and read as one, two servers would start each
    // other's passes without end.
    if (
      ![working, here].some((dir) => contained(dir, file)) &&
      !inputs().some((dir) => contained(dir, real)) &&
      relative.some((segment) => LIBRARY_WRITES.test(segment))
    )
      return false
    // A site inside this one keeps its library below its own folder.
    if (
      relative.lastIndexOf(".cudoc") > 0 &&
      !inputs().some((dir) => dir.includes(`${path.sep}.cudoc`))
    )
      return false
    if (OUTPUT_FOLDERS.has(relative[0]!) && !readsInto(relative[0]!, real))
      return false
    return !relative.some(
      (segment, index) =>
        BUILD_FOLDERS.has(segment) ||
        (segment === ".vitepress" &&
          /^(?:cache|dist|\.temp)$/.test(relative[index + 1] ?? "")),
    )
  }
  /**
   * Whether an address is a folder. A folder changes when an entry of it
   * does, which is reported on its own, and the one `outDir` is in changes
   * with every pass: read as a change, each pass would start the next.
   */
  const isFolder = (uri: string) => {
    try {
      return fs.statSync(fileURLToPath(uri)).isDirectory()
    } catch {
      return false
    }
  }
  /** Whether the last pass collected and checked, so its texts are current. */
  let settled = false
  /**
   * What changed since the last pass started, by URI, and whether the editor
   * saved it rather than its watcher reporting it; `undefined` asks for a
   * pass whatever the files hold.
   */
  let changed: Map<string, boolean> | undefined = new Map()
  /** The text of each changed file as the last pass started. */
  let begun = new Map<string, string | undefined>()
  const textOf = (uri: string) => {
    try {
      const file = realFile(fileURLToPath(uri))
      return { file: nfc(file), text: fs.readFileSync(file, "utf8") }
    } catch {
      return { file: uri, text: undefined }
    }
  }
  /**
   * Whether the changes still say something the last pass did not read. An
   * editor reports one save twice, as saved and as changed on disk, and the
   * second report often arrives while the pass of the first runs. After a
   * pass that failed, a save always asks for another.
   */
  const unread = () => {
    if (!changed) return true
    const read = settled ? new Map<string, string | undefined>() : begun
    if (settled)
      for (const doc of state.library?.documents ?? []) {
        const file =
          state.library!.roots &&
          sourceFileOf(state.library!.roots, doc.sourcePath)
        if (file) read.set(nfc(realFile(file)), doc.source?.text)
      }
    return [...changed].some(([uri, saved]) => {
      if (saved && !settled) return true
      const { file, text } = textOf(uri)
      return text === undefined || read.get(file) !== text
    })
  }
  let folders: { spelled: string; real: string }[] = []
  /**
   * A file's address as the editor spells it. This process runs in the real
   * folder, and an editor that opened a link to it matches no other spelling
   * with the document it shows.
   */
  const addressOf = (file: string) => {
    // As the roots spell it first: a root may itself be a link inside the
    // folder. Its target is looked for when that is what the editor opened.
    const written = (() => {
      for (const target of [file, realPath(file)])
        for (const { spelled, real } of folders) {
          if (!contained(nfc(real), nfc(target))) continue
          const below = path.relative(nfc(real), nfc(target))
          return below
            ? path.join(
                spelled,
                ...target.split(path.sep).slice(-below.split(path.sep).length),
              )
            : spelled
        }
      return file
    })()
    const opened = spelledBy.get(nfc(written))
    return opened && pathOf(opened) !== written
      ? opened
      : pathToFileURL(written).href
  }
  /**
   * Notes how the editor spells a file it opened, and moves there what was
   * published for the file under its name on disk.
   */
  const noteSpelling = (uri: string) => {
    const file = pathOf(uri)
    if (file === undefined) return
    spelledBy.set(nfc(file), uri)
    for (const [address, diagnostics] of [...published]) {
      const known = address === uri ? undefined : pathOf(address)
      if (known === undefined || known === file || nfc(known) !== nfc(file))
        continue
      published.delete(address)
      published.set(uri, diagnostics)
      notify("textDocument/publishDiagnostics", {
        uri: address,
        diagnostics: [],
      })
      notify("textDocument/publishDiagnostics", { uri, diagnostics })
    }
  }
  let watchFiles = false
  let running: Promise<void> | undefined
  let shutdown = false
  let resolve!: (code: number) => void
  const done = new Promise<number>((settle) => (resolve = settle))
  let stop = () => {}
  const finish = () => {
    stop()
    input.off("end", finish)
    resolve(shutdown ? 0 : 1)
  }

  const send = (message: Omit<Message, "jsonrpc">) => {
    const body = JSON.stringify({ jsonrpc: "2.0", ...message })
    output.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
  }
  const notify = (method: string, params: unknown) =>
    send({ method, params: params as Record<string, unknown> })
  const log = (type: 1 | 3, message: string) =>
    notify("window/logMessage", { type, message })

  /** The file an issue is in, as an absolute path. */
  const fileOf = (
    issue: ReferenceIssue,
    roots: readonly ResolvedRoot[] | undefined = state.library?.roots,
  ): string | undefined => {
    if (!issue.documentId) {
      // A file no document stands for, named from the working directory: a
      // path that leaves it names nothing the editor should be sent to.
      const relative = path.relative(
        process.cwd(),
        path.resolve(issue.sourcePath),
      )
      return !path.isAbsolute(issue.sourcePath) &&
        relative &&
        relative !== ".." &&
        !relative.startsWith(`..${path.sep}`) &&
        !path.isAbsolute(relative)
        ? path.resolve(issue.sourcePath)
        : undefined
    }
    return roots ? sourceFileOf(roots, issue.sourcePath) : undefined
  }

  /** Issues of the last successful check, kept while collection fails. */
  let lastIssues: ReferenceIssue[] = []
  /** The text that check read of each document, by id. */
  let lastTexts = new Map<string, string | undefined>()
  const sha = (text: string) =>
    crypto.createHash("sha256").update(text).digest("hex")

  /**
   * Publishes diagnostics for `groups`, each issue found through its
   * group's roots, and clears the files the last publication had and this
   * one has not.
   */
  const publish = (
    groups: {
      issues: ReferenceIssue[]
      roots?: readonly ResolvedRoot[]
      /** The text the check read of each document, which a fix edits. */
      texts: ReadonlyMap<string, string | undefined>
    }[],
    failed: { file: string; diagnostic: Diagnostic }[] = [],
  ) => {
    const byFile = new Map<string, Diagnostic[]>()
    for (const { file, diagnostic } of failed) {
      const uri = addressOf(file)
      byFile.set(uri, [...(byFile.get(uri) ?? []), diagnostic])
    }
    for (const { issues, roots, texts } of groups)
      for (const issue of issues) {
        const file = fileOf(issue, roots)
        if (!file) continue
        const checked = issue.fix ? texts.get(issue.documentId) : undefined
        const uri = addressOf(file)
        const list = byFile.get(uri) ?? []
        list.push({
          range: rangeOf(issue),
          severity: issue.severity === "error" ? 1 : 2,
          code: issue.code,
          source: "cudoc",
          message: issue.message,
          data: {
            reference: issue.reference,
            suggestions: issue.suggestions ?? [],
            ...(issue.rule ? { rule: issue.rule } : {}),
            ...(issue.fix && checked !== undefined
              ? {
                  fix: {
                    text: issue.fix.text,
                    range: rangeOf({ position: issue.fix.range }),
                    checked: sha(checked),
                  },
                }
              : {}),
          },
        })
        byFile.set(uri, list)
      }
    for (const uri of published.keys())
      if (!byFile.has(uri))
        notify("textDocument/publishDiagnostics", { uri, diagnostics: [] })
    for (const [uri, diagnostics] of byFile)
      notify("textDocument/publishDiagnostics", { uri, diagnostics })
    published = byFile
  }

  /**
   * What stopped a collection, on the line it is on, so the editor shows it
   * where the author is: a document its compiler refuses, or an embed block
   * whose source is gone.
   */
  const failureDiagnostics = (error: unknown) =>
    failurePlaces(error).flatMap((place) => {
      const roots = resolveRoots(collectConfig)
      const file = sourceFileOf(roots, place.sourcePath)
      if (!file) return []
      let start = { line: place.line ?? 1, column: place.column ?? 1 }
      let end = {
        line: place.endLine ?? start.line,
        column: place.endColumn ?? start.column,
      }
      if (place.embed) {
        const { text, mdx, values, number } = place.embed
        const fence = embedFences(text, mdx, values)[number - 1]
        if (fence) {
          const line = text.split(/\r?\n/)[fence.line - 1] ?? ""
          start = { line: fence.line, column: fence.column }
          end = { line: fence.line, column: line.trimEnd().length + 1 }
        }
      }
      const diagnostic: Diagnostic = {
        range: rangeOf({
          position: { start, end } as ReferenceIssue["position"],
        }),
        severity: 1,
        code: "collection-failed",
        source: "cudoc",
        message: `${place.message} (collection stopped here, so the other documents show the last check)`,
        data: { reference: "", suggestions: [] },
      }
      return [{ file, diagnostic }]
    })

  /** The pass, shown in the editor's own progress where it can show one. */
  let progress = false
  let progressId = 0
  const pass = async () => {
    const token = `cudoc/pass-${++progressId}`
    if (progress) {
      send({
        id: token,
        method: "window/workDoneProgress/create",
        params: { token },
      })
      notify("$/progress", {
        token,
        value: { kind: "begin", title: "cudoc: checking documents" },
      })
    }
    try {
      await check()
    } finally {
      if (progress) notify("$/progress", { token, value: { kind: "end" } })
    }
  }

  const check = async () => {
    try {
      settled = false
      refuseOtherCompiler(collectConfig)
      const result = await collectDocuments(collectConfig, state)
      state = { library: result.library, prepared: result.prepared }
      const checked = checkReferences(
        result.library,
        checkOptions,
        result.prepared,
      )
      lastIssues = checked.issues
      lastTexts = new Map(
        result.library.documents.map((doc) => [doc.id, doc.source?.text]),
      )
      publish([{ issues: checked.issues, texts: lastTexts }])
      log(
        3,
        `cudoc: checked ${result.documentCount} documents (${result.compiled.length} compiled), ${checked.issues.length} issues`,
      )
      settled = true
    } catch (error) {
      // The last library stays on disk, so the diagnostics that describe it
      // stay too; the rules that read source text run over the files as
      // they are now, since a document that does not compile is exactly
      // where they are wanted.
      const message = error instanceof Error ? error.message : String(error)
      log(1, message.startsWith("cudoc") ? message : `cudoc: ${message}`)
      const failed = failureDiagnostics(error)
      // A failure no document caused may pass by itself, so the next report
      // of the same text asks for another pass.
      if (!failurePlaces(error).length) begun = new Map()
      const last = { issues: lastIssues, texts: lastTexts }
      try {
        // Without anything that reads source text the last diagnostics
        // stay as they were and the files are not read again.
        if (!hasSourceChecks(checkOptions)) {
          publish([last], failed)
          return
        }
        const { result: source, texts } = readSources(
          collectConfig,
          checkOptions,
        )
        const roots =
          checkOptions.roots !== undefined ||
          checkOptions.sourceRoot !== undefined
            ? resolveRoots(checkOptions)
            : resolveRoots(collectConfig)
        publish(
          [
            {
              issues: lastIssues.filter(
                (issue) => !isSourceStageIssue(issue, checkOptions),
              ),
              texts: lastTexts,
            },
            {
              issues: source.issues,
              roots,
              texts: new Map(
                [...texts].map(([id, { text }]) => [id, text] as const),
              ),
            },
          ],
          failed,
        )
        log(
          3,
          `cudoc: collection failed; ${source.issues.length} source-rule issues in ${source.documentCount} documents`,
        )
      } catch (sourceError) {
        publish([last], failed)
        log(
          1,
          `cudoc: ${sourceError instanceof Error ? sourceError.message : String(sourceError)}`,
        )
      }
    }
  }
  /**
   * One pass at a time. The files given are what changed, and a change
   * during a pass asks for one more after it; without them a pass runs
   * whatever the files hold.
   */
  const schedule = (uris?: string[], saved = false) => {
    if (!uris) changed = undefined
    else
      for (const uri of uris)
        changed?.set(uri, saved || changed.get(uri) === true)
    running ??= (async () => {
      try {
        // The reports of one save arrive together; they are one change.
        await new Promise((settle) => setTimeout(settle, 50))
        while ((!changed || changed.size) && unread()) {
          begun = new Map(
            [...(changed?.keys() ?? [])].map((uri) => {
              const { file, text } = textOf(uri)
              return [file, text] as const
            }),
          )
          changed = new Map()
          await pass()
        }
      } finally {
        changed = new Map()
        running = undefined
      }
    })()
    return running
  }

  const quickFixes = (params: Record<string, unknown>) => {
    const uri = (params.textDocument as { uri: string }).uri
    const diagnostics =
      (params.context as { diagnostics?: Diagnostic[] }).diagnostics ?? []
    let onDisk: string | undefined
    try {
      onDisk = fs.readFileSync(fileURLToPath(uri), "utf8")
    } catch {
      // A buffer the editor has open may still be read.
    }
    const text = open.get(uri) ?? onDisk
    if (text === undefined) return []
    return diagnostics.flatMap((diagnostic) => {
      const {
        reference,
        suggestions = [],
        fix,
      } = diagnostic.data ?? {
        reference: "",
      }
      // An issue's own fix is an edit of the file as the check read it, so
      // it is offered only while the file and the buffer hold that text.
      const fixAction =
        fix &&
        onDisk !== undefined &&
        text === onDisk &&
        fix.checked === sha(onDisk)
          ? [
              {
                title: fix.text
                  ? `Fix: ${
                      offsetOf(text, fix.range.start) ===
                      offsetOf(text, fix.range.end)
                        ? "insert"
                        : "replace with"
                    } ${fix.text}`
                  : "Fix: remove the text",
                kind: "quickfix",
                diagnostics: [diagnostic],
                isPreferred: true,
                edit: {
                  changes: {
                    [uri]: [{ range: fix.range, newText: fix.text }],
                  },
                },
              },
            ]
          : []
      if (!reference || !suggestions.length) return fixAction
      // The issue covers the node the reference is in, such as a whole
      // link; the edit replaces the reference alone.
      const from = offsetOf(text!, diagnostic.range.start)
      const to = Math.max(from, offsetOf(text!, diagnostic.range.end))
      const covered = text!.slice(from, to)
      const at = covered.indexOf(reference)
      if (at < 0) return fixAction
      // A rule's own suggestion may name text that stands twice in the
      // range; which one it meant is not known, so none is offered.
      if (
        diagnostic.data?.rule !== undefined &&
        covered.indexOf(reference, at + 1) >= 0
      )
        return fixAction
      const range = {
        start: positionOf(text!, from + at),
        end: positionOf(text!, from + at + reference.length),
      }
      return [
        ...fixAction,
        ...suggestions
          // The fix already offers its own text.
          .filter((suggestion) => suggestion !== fix?.text || !fixAction.length)
          .map((suggestion, index) => ({
            title: `Replace with ${suggestion}`,
            kind: "quickfix",
            diagnostics: [diagnostic],
            ...(index === 0 && !fixAction.length ? { isPreferred: true } : {}),
            edit: { changes: { [uri]: [{ range, newText: suggestion }] } },
          })),
      ]
    })
  }

  /** The other languages' versions of a document, where they exist. */
  const counterparts = (params: Record<string, unknown>) => {
    const uri = (params.textDocument as { uri: string }).uri
    const library = state.library
    if (!translationSets.length || !library?.roots) return []
    const file = nfc(realPath(fileURLToPath(uri)))
    const document = library.documents.find(
      (doc) =>
        nfc(realPath(sourceFileOf(library.roots!, doc.sourcePath) ?? "")) ===
        file,
    )
    if (!document) return []
    const languages = translationSets.find((set) =>
      translationKey(document.id, set.languages),
    )?.languages
    if (!languages) return []
    const found = translationKey(document.id, languages)
    if (!found) return []
    return languages.flatMap((language) => {
      if (language.code === found.code) return []
      const id = translationId(found.key, language.code, languages)
      const other = library.documents.find((doc) => nfc(doc.id) === nfc(id))
      const target = other && sourceFileOf(library.roots!, other.sourcePath)
      return target ? [{ language: language.code, uri: addressOf(target) }] : []
    })
  }

  stop = readMessages(input, (message) => {
    try {
      handle(message)
    } catch (error) {
      // A request is answered even when its handler fails, such as on a
      // URI that names no file; a notification has no one to answer.
      if (message.id !== undefined && message.id !== null && message.method)
        send({
          id: message.id,
          error: {
            code: -32603,
            message: `cudoc: ${error instanceof Error ? error.message : String(error)}`,
          },
        })
    }
  })
  function handle(message: Message): void {
    const { id, method, params = {} } = message
    // A reply to the server's own request, the watcher registration.
    if (!method) return
    const reply = (result: unknown) => send({ id, result })
    switch (method) {
      case "initialize":
        folders = foldersOf(params)
        watchFiles =
          (
            params.capabilities as {
              workspace?: {
                didChangeWatchedFiles?: { dynamicRegistration?: boolean }
              }
            }
          )?.workspace?.didChangeWatchedFiles?.dynamicRegistration === true
        progress =
          (
            params.capabilities as {
              window?: { workDoneProgress?: boolean }
            }
          )?.window?.workDoneProgress === true
        return reply({
          capabilities: {
            textDocumentSync: {
              openClose: true,
              change: 1,
              save: { includeText: false },
            },
            codeActionProvider: { codeActionKinds: ["quickfix"] },
          },
          serverInfo: { name: "cudoc", version: VERSION },
        })
      case "initialized":
        // A file the editor does not save, written by a checkout or another
        // tool, reaches the server through the editor's own watcher.
        if (watchFiles)
          send({
            id: "cudoc/watch",
            method: "client/registerCapability",
            params: {
              registrations: [
                {
                  id: "cudoc/watched-files",
                  method: "workspace/didChangeWatchedFiles",
                  registerOptions: { watchers: [{ globPattern: "**/*" }] },
                },
              ],
            },
          })
        void schedule()
        return
      case "workspace/didChangeWatchedFiles": {
        const changes =
          (params.changes as { uri: string; type?: number }[] | undefined) ?? []
        const uris = changes
          .filter(
            ({ uri, type }) => readable(uri) && !(type === 2 && isFolder(uri)),
          )
          .map(({ uri }) => uri)
        if (uris.length) void schedule(uris)
        return
      }
      case "textDocument/didOpen": {
        const document = params.textDocument as { uri: string; text: string }
        open.set(document.uri, document.text)
        noteSpelling(document.uri)
        return
      }
      case "textDocument/didChange": {
        const changes = params.contentChanges as { text: string }[]
        const latest = changes.at(-1)
        if (latest)
          open.set((params.textDocument as { uri: string }).uri, latest.text)
        return
      }
      case "textDocument/didClose":
        open.delete((params.textDocument as { uri: string }).uri)
        return
      case "textDocument/didSave": {
        const { uri } = params.textDocument as { uri: string }
        // Without a watcher a save is the only word of any change, an image
        // added or a branch checked out, so it always asks for a pass.
        void schedule(
          watchFiles && uri.startsWith("file:") ? [uri] : undefined,
          true,
        )
        return
      }
      case "textDocument/codeAction":
        return reply(quickFixes(params))
      case "cudoc/counterpart":
        return reply(counterparts(params))
      case "shutdown":
        shutdown = true
        // Answered once the pass in progress, if any, has published.
        void (running ?? Promise.resolve()).then(() => reply(null))
        return
      case "exit":
        finish()
        return
      default:
        if (id !== undefined && id !== null)
          send({
            id,
            error: { code: -32601, message: `cudoc: no method ${method}` },
          })
    }
  }
  input.on("end", finish)
  return done
}
