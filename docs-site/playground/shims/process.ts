// The global `process` and `node:process` for the Playground bundle. The
// working directory is the virtual root the editor's files live in, and what
// the product code writes to stderr is kept for the diagnostics tab.

/** The directory the editor's files are mounted in. */
export const ROOT = "/playground"

export const cwd = (): string => ROOT

let written: string[] = []

/** What was written to stderr since the last call, which clears it. */
export function takeStderr(): string[] {
  const lines = written
  written = []
  return lines
}

const stream = (keep: boolean) => ({
  isTTY: false,
  columns: 80,
  write(chunk: unknown): boolean {
    if (keep) written.push(String(chunk))
    return true
  },
})

export const process = {
  cwd,
  env: {} as Record<string, string | undefined>,
  argv: [] as string[],
  pid: 1,
  platform: "browser",
  version: "",
  versions: {} as Record<string, string>,
  exitCode: undefined as number | undefined,
  stderr: stream(true),
  stdout: stream(false),
  emitWarning(): void {},
  nextTick(callback: (...args: unknown[]) => void, ...args: unknown[]): void {
    queueMicrotask(() => callback(...args))
  },
  on() {
    return process
  },
}

export default process

// Named too, for a dependency that requires `process` as CommonJS and reads
// its members off the module.
export const {
  env,
  argv,
  pid,
  platform,
  version,
  versions,
  stderr,
  stdout,
  emitWarning,
  nextTick,
} = process
