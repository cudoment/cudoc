/**
 * `cudoc dev`: collect, keep collecting on every change, and run the site's
 * own development server beside it once the library exists. Not a package
 * entry point; `command.ts` runs it.
 */

import { execFileSync, spawn, type ChildProcess } from "node:child_process"
import os from "node:os"
import {
  checkReferences,
  type CheckOptions,
  type CheckResult,
} from "./check.js"
import { checkSources, hasSourceChecks } from "./source-rules.js"
import {
  watchDocuments,
  type CollectConfig,
  type CollectionPass,
} from "./watch.js"

export type DevOptions = {
  /** The result of every collection pass, the first included. */
  onPass?: (pass: CollectionPass) => void
  /** A failed pass. After the server started, the last good library stays. */
  onError?: (error: unknown) => void
  /** Check each successful collection without affecting the server's exit code. */
  check?: {
    options: CheckOptions
    onResult: (result: CheckResult) => void
    /**
     * A pass failed. The rules that read source text have run over the
     * files on disk instead, since no library came out of the pass.
     */
    onSourceResult?: (result: CheckResult) => void
  }
  /** Where SIGINT and SIGTERM arrive, to be passed on to the server. Default: the process. */
  signals?: Pick<NodeJS.Process, "on" | "off">
}

const SIGNALS = ["SIGINT", "SIGTERM"] as const

/**
 * The processes below `pid`, read from `ps`. A command such as `sh -c` or
 * `npm run` starts the server as its own child and does not pass a signal
 * on, so the server would outlive `cudoc dev` without this. Empty on
 * Windows, where the child alone is signalled.
 */
function descendants(pid: number): number[] {
  if (process.platform === "win32") return []
  let table: string
  try {
    table = execFileSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8" })
  } catch {
    return []
  }
  const children = new Map<number, number[]>()
  for (const line of table.split("\n")) {
    const [child, parent] = line.trim().split(/\s+/).map(Number)
    if (!child || parent === undefined || Number.isNaN(parent)) continue
    children.set(parent, [...(children.get(parent) ?? []), child])
  }
  const found: number[] = []
  const visit = (id: number) => {
    for (const child of children.get(id) ?? []) {
      found.push(child)
      visit(child)
    }
  }
  visit(pid)
  return found
}

/**
 * Starts the watcher and, after its first pass succeeds, runs `command` once
 * with the terminal's streams. Resolves with the command's exit code, after
 * closing the watcher; resolves with 1, starting nothing, when the first pass
 * fails. A later failed pass leaves the server running on the last good
 * library. SIGINT and SIGTERM are passed on to the command and every process
 * below it, and the command's exit then ends `cudoc dev`.
 */
export function runDev(
  config: CollectConfig,
  command: string[],
  options: DevOptions = {},
): Promise<number> {
  if (!command.length) throw new Error("cudoc: dev needs a command after --")
  const signals = options.signals ?? process
  let child: ChildProcess | undefined
  let finish: (code: number) => void = () => {}
  const exited = new Promise<number>((resolve) => {
    finish = resolve
  })
  const forward = (signal: NodeJS.Signals) => () => {
    if (!child?.pid) return
    // Read before the child goes, since its children then lose their parent.
    const below = descendants(child.pid)
    child.kill(signal)
    for (const pid of below) {
      try {
        process.kill(pid, signal)
      } catch {
        // Already gone.
      }
    }
  }
  const forwarders = SIGNALS.map((signal) => [signal, forward(signal)] as const)

  const start = () => {
    // A Windows command such as `next` is a `.cmd` file, which only a shell
    // finds; elsewhere the arguments reach the command exactly as given.
    child = spawn(command[0]!, command.slice(1), {
      stdio: "inherit",
      shell: process.platform === "win32",
    })
    for (const [signal, handler] of forwarders) signals.on(signal, handler)
    child.on("error", (error) => {
      options.onError?.(error)
      finish(1)
    })
    child.on("exit", (code, signal) =>
      finish(code ?? (signal ? 128 + (os.constants.signals[signal] ?? 0) : 1)),
    )
  }
  // Only the first pass may start the command: a pass a change queued
  // behind a failed first one starts nothing.
  let firstOver = false
  let checkPending: NodeJS.Immediate | undefined
  const watcher = watchDocuments(config, {
    onPass: (pass) => {
      options.onPass?.(pass)
      if (!child && !firstOver) start()
      if (options.check) {
        if (checkPending) clearImmediate(checkPending)
        checkPending = setImmediate(() => {
          checkPending = undefined
          try {
            const result = checkReferences(
              pass.library,
              options.check!.options,
              pass.prepared,
            )
            options.check!.onResult(result)
          } catch (error) {
            ;(options.onError ?? console.error)(error)
          }
        })
      }
    },
    ...(options.onError || options.check?.onSourceResult
      ? {
          onError: (error: unknown) => {
            const report = options.onError ?? console.error
            report(error)
            if (!options.check?.onSourceResult) return
            try {
              // Nothing reads source text: no files to rescan, nothing to add.
              if (!hasSourceChecks(options.check.options)) return
              options.check.onSourceResult(
                checkSources(config, options.check.options),
              )
            } catch (sourceError) {
              // The files themselves cannot be listed or a rule threw.
              report(sourceError)
            }
          },
        }
      : {}),
  })
  const done = async () => {
    const succeeded = await watcher.first
    firstOver = true
    // The first pass failed: no library to serve, so nothing starts.
    if (!succeeded || !child) {
      watcher.close()
      if (checkPending) clearImmediate(checkPending)
      return 1
    }
    const code = await exited
    watcher.close()
    if (checkPending) clearImmediate(checkPending)
    for (const [signal, handler] of forwarders) signals.off(signal, handler)
    return code
  }
  return done()
}
