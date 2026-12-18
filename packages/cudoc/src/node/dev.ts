/**
 * `cudoc dev`: collect, keep collecting on every change, and run the site's
 * own development server beside it once the library exists. Not a package
 * entry point; `command.ts` runs it.
 */

import {
  execFileSync,
  spawn,
  spawnSync,
  type ChildProcess,
} from "node:child_process"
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
  /**
   * After each later successful pass, stop the command and start it again,
   * for a host that reads the collected library only when it starts. The
   * restart is deliberate, so the command's exit during it does not end
   * `cudoc dev`. Default false.
   */
  restart?: boolean
  /** Called when a restart begins, before the command is stopped. */
  onRestart?: () => void
  /** How long a stopped command and what it started get before they are killed, in ms. Default 5000; tests shorten it. */
  stopGrace?: number
  /** Where SIGINT and SIGTERM arrive, to be passed on to the server. Default: the process. */
  signals?: Pick<NodeJS.Process, "on" | "off">
  /**
   * The platform a restart stops the command for, and how it runs
   * `taskkill` there. Default: this process's. Tests give Windows's.
   */
  processes?: ProcessControl
}

/** How a restart stops the command, by platform; tests give others. */
export type ProcessControl = {
  platform: NodeJS.Platform
  spawnSync: typeof spawnSync
  /** Runs `ps`. Default: `execFileSync`. */
  execFileSync?: (file: string, args: string[]) => string
}

/**
 * Ends `pid` and every process below it on Windows, where a command runs
 * in `cmd.exe` and killing that leaves the server it started running.
 * Whether `taskkill` ended them within `timeout` ms.
 */
export const taskkillTree = (
  pid: number,
  control: ProcessControl,
  timeout = STOP_GRACE_MS,
): boolean =>
  control.spawnSync("taskkill", ["/T", "/F", "/PID", String(pid)], {
    stdio: "ignore",
    windowsHide: true,
    timeout,
  }).status === 0

/**
 * The signals passed on to the command: an interrupt, a termination, the
 * terminal closing and, where there is one, a quit.
 */
const SIGNALS: NodeJS.Signals[] =
  process.platform === "win32"
    ? ["SIGINT", "SIGTERM", "SIGHUP"]
    : ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT"]

/**
 * A process as `ps` lists it: its parent and when it started, which is
 * empty from a `ps` that cannot say, as BusyBox's.
 */
type ProcessEntry = { pid: number; ppid: number; started: string }

/**
 * Every process `ps` lists, or `undefined` when it cannot be read. When a
 * process started tells it from a later one given the same id; with
 * `started: false` a `ps` that cannot say, as BusyBox's, lists processes
 * without it.
 */
function processTable(
  control: ProcessControl,
  { started = true }: { started?: boolean } = {},
): Map<number, ProcessEntry> | undefined {
  const ps =
    control.execFileSync ??
    ((file: string, args: string[]) =>
      execFileSync(file, args, { encoding: "utf8" }))
  let table: string
  try {
    table = ps("ps", ["-A", "-o", "pid=,ppid=,lstart="])
  } catch {
    if (started) return undefined
    try {
      table = ps("ps", ["-A", "-o", "pid=,ppid="])
    } catch {
      return undefined
    }
  }
  const entries = new Map<number, ProcessEntry>()
  for (const line of table.split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)(?:\s+(.*?))?\s*$/.exec(line)
    if (match)
      entries.set(Number(match[1]), {
        pid: Number(match[1]),
        ppid: Number(match[2]),
        started: match[3] ?? "",
      })
  }
  return entries
}

/** The processes below `pid` in `table`. */
function below(table: Map<number, ProcessEntry>, pid: number): ProcessEntry[] {
  const children = new Map<number, ProcessEntry[]>()
  for (const entry of table.values())
    children.set(entry.ppid, [...(children.get(entry.ppid) ?? []), entry])
  const found: ProcessEntry[] = []
  const visit = (id: number) => {
    for (const child of children.get(id) ?? []) {
      found.push(child)
      visit(child.pid)
    }
  }
  visit(pid)
  return found
}

/** How long a stopped command gets to exit before it is killed. */
const STOP_GRACE_MS = 5000

/**
 * Starts the watcher and, after its first pass succeeds, runs `command` once
 * with the terminal's streams. Resolves with the command's exit code, after
 * closing the watcher; resolves with 1, starting nothing, when the first pass
 * fails. A later failed pass leaves the server running on the last good
 * library. SIGINT, SIGTERM, SIGHUP and SIGQUIT are passed on to the command and every process
 * below it, and the command's exit then ends `cudoc dev`. With `restart`,
 * each later successful pass stops the command and every process below it,
 * waits for them to go, and starts it again; that exit does not end
 * `cudoc dev`, and a signal that arrives meanwhile ends it without starting
 * the command again. A pass that changed nothing, with no document compiled,
 * no block resolved again and the same documents, restarts nothing.
 */
export function runDev(
  config: CollectConfig,
  command: string[],
  options: DevOptions = {},
): Promise<number> {
  if (!command.length) throw new Error("cudoc: dev needs a command after --")
  const signals = options.signals ?? process
  const control = options.processes ?? {
    platform: process.platform,
    spawnSync,
  }
  let child: ChildProcess | undefined
  let finish: (code: number) => void = () => {}
  const exited = new Promise<number>((resolve) => {
    finish = resolve
  })
  // Commands stopped on purpose, whose exit is not the end of `cudoc dev`.
  const stopping = new WeakSet<ChildProcess>()
  let interrupted: NodeJS.Signals | undefined
  const windows = control.platform === "win32"
  /**
   * Sends `signal` to the command and, outside Windows, every process
   * below it, which a shell or `npm run` does not pass a signal on to.
   * Returns those processes as `ps` listed them, or `undefined` when it
   * could not be read, with when each started where `started` asks.
   */
  const signalTree = (
    target: ChildProcess,
    signal: NodeJS.Signals,
    started = false,
  ) => {
    if (!target.pid || windows) {
      target.kill(signal)
      return []
    }
    // Read before the child goes, since its children then lose their parent.
    const table = processTable(control, { started })
    const found = table ? below(table, target.pid) : undefined
    target.kill(signal)
    for (const entry of found ?? []) {
      try {
        process.kill(entry.pid, signal)
      } catch {
        // Already gone.
      }
    }
    return found
  }
  const forward = (signal: NodeJS.Signals) => () => {
    interrupted ??= signal
    if (child) signalTree(child, signal)
  }
  const forwarders = SIGNALS.map((signal) => [signal, forward(signal)] as const)

  const start = () => {
    // A Windows command such as `next` is a `.cmd` file, which only a shell
    // finds; elsewhere the arguments reach the command exactly as given.
    const current = spawn(command[0]!, command.slice(1), {
      stdio: "inherit",
      shell: process.platform === "win32",
    })
    child = current
    current.on("error", (error) => {
      if (stopping.has(current)) return
      options.onError?.(error)
      finish(1)
    })
    current.on("exit", (code, signal) => {
      if (stopping.has(current)) return
      finish(code ?? (signal ? 128 + (os.constants.signals[signal] ?? 0) : 1))
    })
  }
  /**
   * Stops the command and what it started, resolving once they are gone,
   * and throws, starting nothing, when that cannot be confirmed.
   */
  const stop = async (target: ChildProcess) => {
    stopping.add(target)
    const grace = options.stopGrace ?? STOP_GRACE_MS
    let ended = target.exitCode !== null || target.signalCode !== null
    if (!ended) target.once("exit", () => (ended = true))
    /** Resolves true once `done` holds, false at `at`. */
    const until = async (done: () => boolean, at: number) => {
      while (!done()) {
        if (Date.now() >= at) return false
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      return true
    }
    const fail: (what: string) => never = (what) => {
      throw new Error(
        `cudoc: dev could not stop ${what}; the command was not started again`,
      )
    }
    if (windows) {
      // `kill` would stop `cmd.exe` alone, and the server it started would
      // keep the port the next start needs: a taskkill that fails or takes
      // too long fails the restart, whatever the shell does meanwhile.
      if (!ended && (!target.pid || !taskkillTree(target.pid, control, grace)))
        fail(`the command: taskkill failed for process ${target.pid}`)
      if (!(await until(() => ended, Date.now() + grace)))
        fail(`process ${target.pid}`)
      return
    }
    // A restart needs when each started, so a `ps` that cannot say fails it.
    const listed = signalTree(target, "SIGTERM", true)
    if (!listed) fail("the command: ps could not list its processes")
    // Each process by when it started too, so one that took a stopped
    // process's id since is never killed.
    const recorded = new Map(listed.map((entry) => [entry.pid, entry.started]))
    const ours = (table: Map<number, ProcessEntry>) =>
      [...recorded].filter(
        ([pid, started]) => table.get(pid)?.started === started,
      )
    const gone = () => {
      if (!ended) return false
      const table = processTable(control)
      return !!table && ours(table).length === 0
    }
    if (await until(gone, Date.now() + grace)) return
    // What is left at the deadline: the command, by its handle, and each
    // recorded process still the same one, with what is below it now.
    target.kill("SIGKILL")
    const table = processTable(control)
    if (!table) fail("the command: ps could not list its processes")
    const left = new Set<number>()
    for (const [pid] of ours(table)) {
      left.add(pid)
      for (const entry of below(table, pid)) left.add(entry.pid)
    }
    if (target.pid)
      for (const entry of below(table, target.pid)) left.add(entry.pid)
    for (const pid of left) {
      try {
        process.kill(pid, "SIGKILL")
      } catch {
        // Already gone.
      }
    }
    if (!(await until(gone, Date.now() + grace)))
      fail(`process ${[...left].join(", ") || target.pid} of the command`)
  }
  let restarting = false
  let again = false
  const restart = async () => {
    if (restarting) {
      again = true
      return
    }
    restarting = true
    try {
      do {
        again = false
        options.onRestart?.()
        if (child) await stop(child)
        if (interrupted) {
          finish(128 + (os.constants.signals[interrupted] ?? 0))
          return
        }
        start()
      } while (again)
    } catch (error) {
      // Nothing starts again: what can still be killed is, and the
      // command no longer keeps this process running.
      if (child) {
        child.kill("SIGKILL")
        child.unref()
      }
      options.onError?.(error)
      finish(1)
    } finally {
      restarting = false
    }
  }
  // Only the first pass may start the command: a pass a change queued
  // behind a failed first one starts nothing.
  let firstOver = false
  let lastCount: number | undefined
  let checkPending: NodeJS.Immediate | undefined
  // The check's cache, which each check may write under a root.
  const cache = options.check?.options.cache
  const watcher = watchDocuments(config, {
    ...(typeof cache === "string" ? { ignore: [cache] } : {}),
    onPass: (pass) => {
      options.onPass?.(pass)
      // A pass that compiled nothing, resolved no block again and left the
      // same documents wrote the same library; a restart would show nothing.
      const changed =
        pass.compiled.length > 0 ||
        pass.reusedBlocks < pass.blocks ||
        pass.documentCount !== lastCount
      lastCount = pass.documentCount
      if (!child && !firstOver) {
        for (const [signal, handler] of forwarders) signals.on(signal, handler)
        start()
      } else if (
        child &&
        options.restart &&
        changed &&
        child.exitCode === null &&
        child.signalCode === null
      )
        void restart()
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
