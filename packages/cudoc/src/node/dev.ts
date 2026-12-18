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

/** How a restart stops the command, by platform. */
export type ProcessControl = {
  platform: NodeJS.Platform
  spawnSync: typeof spawnSync
}

/**
 * Ends `pid` and every process below it on Windows, where a command runs
 * in `cmd.exe` and killing that leaves the server it started running.
 * Whether `taskkill` ended them.
 */
export const taskkillTree = (pid: number, control: ProcessControl): boolean =>
  control.spawnSync("taskkill", ["/T", "/F", "/PID", String(pid)], {
    stdio: "ignore",
    windowsHide: true,
  }).status === 0

const SIGNALS = ["SIGINT", "SIGTERM"] as const

/**
 * The processes below `pid`, read from `ps`. A command such as `sh -c` or
 * `npm run` starts the server as its own child and does not pass a signal
 * on, so the server would outlive `cudoc dev` without this. Empty on
 * Windows, where a signal reaches the child alone and a restart stops the
 * tree with `taskkill`.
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

/** How long a stopped command gets to exit before it is killed. */
const STOP_GRACE_MS = 5000

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/**
 * Starts the watcher and, after its first pass succeeds, runs `command` once
 * with the terminal's streams. Resolves with the command's exit code, after
 * closing the watcher; resolves with 1, starting nothing, when the first pass
 * fails. A later failed pass leaves the server running on the last good
 * library. SIGINT and SIGTERM are passed on to the command and every process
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
  // With `restart` on macOS and Linux the command leads a process group of
  // its own, so a signal reaches everything it started by the group, and
  // no process id read earlier, which another process may have taken
  // since, is signalled.
  const grouped = !!options.restart && control.platform !== "win32"
  /** Whether a process of the group `pgid` leads is still running. */
  const groupAlive = (pgid: number) => {
    try {
      process.kill(-pgid, 0)
      return true
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "EPERM"
    }
  }
  const signalTree = (target: ChildProcess, signal: NodeJS.Signals) => {
    if (!target.pid) return []
    if (grouped) {
      try {
        process.kill(-target.pid, signal)
      } catch {
        // The group is gone.
      }
      return []
    }
    // Read before the child goes, since its children then lose their parent.
    const below = descendants(target.pid)
    target.kill(signal)
    for (const pid of below) {
      try {
        process.kill(pid, signal)
      } catch {
        // Already gone.
      }
    }
    return below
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
      // A process group of its own runs in the terminal's background, where
      // reading the terminal would stop it: it gets no input.
      stdio: grouped ? ["ignore", "inherit", "inherit"] : "inherit",
      shell: process.platform === "win32",
      detached: grouped,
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
  /** Stops the command and what it started, resolving once they are gone. */
  const stop = async (target: ChildProcess) => {
    stopping.add(target)
    const gone = new Promise<void>((resolve) => {
      if (target.exitCode !== null || target.signalCode !== null) resolve()
      else target.once("exit", () => resolve())
    })
    const grace = options.stopGrace ?? STOP_GRACE_MS
    /** Resolves true once `done` holds, false at `until`. */
    const until = async (done: () => boolean, at: number) => {
      while (!done()) {
        if (Date.now() >= at) return false
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      return true
    }
    let ended = target.exitCode !== null || target.signalCode !== null
    void gone.then(() => (ended = true))
    const fail = (what: string): never => {
      throw new Error(
        `cudoc: dev could not stop ${what}; the command was not started again`,
      )
    }
    if (control.platform === "win32") {
      // `kill` would stop `cmd.exe` alone, and the server it started would
      // keep the port the next start needs, so a taskkill that fails on a
      // command still running fails the restart.
      if (!ended && (!target.pid || !taskkillTree(target.pid, control)))
        if (!(await until(() => ended, Date.now() + grace)))
          fail(`the command (taskkill failed for process ${target.pid})`)
      if (!(await until(() => ended, Date.now() + grace)))
        fail(`process ${target.pid}`)
      return
    }
    if (grouped && target.pid) {
      // The group is ended, not the processes read from it: SIGTERM, then
      // SIGKILL at the deadline, and a group still there after that
      // fails the restart.
      const pgid = target.pid
      signalTree(target, "SIGTERM")
      if (!(await until(() => !groupAlive(pgid), Date.now() + grace))) {
        signalTree(target, "SIGKILL")
        if (!(await until(() => !groupAlive(pgid), Date.now() + grace)))
          fail(`process group ${pgid}`)
      }
      if (!(await until(() => ended, Date.now() + grace)))
        fail(`process ${pgid}`)
      return
    }
    const below = signalTree(target, "SIGTERM")
    const deadline = Date.now() + grace
    const kill = (pids: number[]) => {
      for (const pid of pids)
        try {
          process.kill(pid, "SIGKILL")
        } catch {
          // Already gone.
        }
    }
    const timer = setTimeout(() => {
      signalTree(target, "SIGKILL")
      kill(below)
    }, grace)
    await gone
    clearTimeout(timer)
    const wait = async (until: number) => {
      while (below.some(alive) && Date.now() < until)
        await new Promise((resolve) => setTimeout(resolve, 50))
    }
    // A server started below the command may outlive it, a moment or for
    // good when it ignores SIGTERM, and the next start needs its port:
    // what is left at the deadline is killed, and what survives that
    // fails the restart.
    await wait(deadline)
    kill(below.filter(alive))
    await wait(Date.now() + grace)
    const left = below.filter(alive)
    if (left.length)
      throw new Error(
        `cudoc: dev could not stop process ${left.join(", ")} of the command; it was not started again`,
      )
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
  const watcher = watchDocuments(config, {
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
