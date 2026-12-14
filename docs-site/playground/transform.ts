// What the Playground computes from the editor's two documents, with the
// product code itself: collection with the `markdown` host, the embedding
// document's embeds resolved against that library, and the result rendered
// to HTML. The bundle runs it on the shims in ./shims, so the files are read
// from memory and nothing is written.
import type { Root } from "mdast"
import {
  collectLibrary,
  type CollectDiagnostic,
} from "../../packages/cudoc/src/node/collect.js"
import { resolveDocumentEmbeds } from "../../packages/cudoc/src/node/resolve-embed.js"
import type { Library } from "../../packages/cudoc/src/node/library.js"
import { renderDocument } from "../../packages/cudoc/src/render.js"
import { mount } from "./shims/fs.js"
import { ROOT, takeStderr } from "./shims/process.js"

/** The documents the editor holds, by file name; the first one embeds. */
export const FILES = ["index.md", "reference.md"] as const

export type PlaygroundFiles = Record<(typeof FILES)[number], string>

/**
 * One entry of the diagnostics tab. A warning is a compile diagnostic, and
 * the output still renders; an error is a step that failed, and the output
 * stops there.
 */
export type PlaygroundDiagnostic = {
  severity: "warning" | "error"
  file?: string
  line?: number
  code?: string
  message: string
}

export type PlaygroundResult = {
  /** The collected library, when collection succeeded. */
  library?: Library
  /** The embedding document with its embeds resolved, when that succeeded. */
  tree?: Root
  /** That tree rendered, unsanitized, when rendering succeeded. */
  html?: string
  diagnostics: PlaygroundDiagnostic[]
}

const message = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replace(
    /^cudoc: /,
    "",
  )

/** Collects, resolves and renders `files`; never throws. */
export function runPlayground(files: PlaygroundFiles): PlaygroundResult {
  const diagnostics: PlaygroundDiagnostic[] = []
  const fail = (file: string | undefined, error: unknown) => {
    diagnostics.push({
      severity: "error",
      ...(file ? { file } : {}),
      message: message(error),
    })
    return { diagnostics }
  }
  mount(ROOT, files)
  takeStderr()
  let library: Library
  try {
    library = collectLibrary(
      { sourceRoot: ROOT, host: "markdown" },
      {
        onDiagnostic: (diagnostic: CollectDiagnostic) =>
          diagnostics.push({
            severity: "warning",
            file: diagnostic.sourcePath,
            line: diagnostic.position?.start.line ?? 1,
            code: diagnostic.code,
            message: diagnostic.message,
          }),
      },
    ).library
  } catch (error) {
    return fail(undefined, error)
  } finally {
    for (const line of takeStderr())
      diagnostics.push({ severity: "warning", message: line.trim() })
  }
  let tree: Root
  try {
    tree = resolveDocumentEmbeds(library, FILES[0].replace(/\.md$/, ""))
  } catch (error) {
    return { ...fail(FILES[0], error), library }
  }
  try {
    return { library, tree, html: renderDocument(tree), diagnostics }
  } catch (error) {
    return { ...fail(FILES[0], error), library, tree }
  }
}
