// `node:fs` for the Playground bundle: the editor's files, held in memory
// under the virtual root. Collection reads them through the same calls it
// makes on disk; anything that would write fails, since the Playground
// publishes nothing.
import { dirname, join, resolve } from "./path.js"

const files = new Map<string, string>()

/** Replaces every file with `contents`, each named by its path under `root`. */
export function mount(root: string, contents: Record<string, string>): void {
  files.clear()
  for (const [name, text] of Object.entries(contents))
    files.set(join(resolve(root), name), text)
}

const directories = (): Set<string> => {
  const dirs = new Set<string>(["/"])
  for (const file of files.keys())
    for (let dir = dirname(file); !dirs.has(dir); dir = dirname(dir))
      dirs.add(dir)
  return dirs
}

const missing = (call: string, target: string): Error =>
  Object.assign(
    new Error(`ENOENT: no such file or directory, ${call} '${target}'`),
    { code: "ENOENT", errno: -2, syscall: call, path: target },
  )

const readOnly = (call: string) => (): never => {
  throw Object.assign(new Error(`EROFS: the Playground writes no files`), {
    code: "EROFS",
    syscall: call,
  })
}

type Entry = {
  name: string
  parentPath: string
  path: string
  isFile(): boolean
  isDirectory(): boolean
  isSymbolicLink(): boolean
}

const entry = (dir: string, name: string, directory: boolean): Entry => ({
  name,
  parentPath: dir,
  path: dir,
  isFile: () => !directory,
  isDirectory: () => directory,
  isSymbolicLink: () => false,
})

export function existsSync(target: string): boolean {
  const full = resolve(String(target))
  return files.has(full) || directories().has(full)
}

export function readFileSync(
  target: string,
  options?: string | { encoding?: string },
): string {
  const full = resolve(String(target))
  const text = files.get(full)
  if (text === undefined) throw missing("open", full)
  const encoding = typeof options === "string" ? options : options?.encoding
  if (!encoding)
    throw new Error("The Playground reads files as text only; name utf8")
  return text
}

export function readdirSync(
  target: string,
  options?: { withFileTypes?: boolean; recursive?: boolean },
): (string | Entry)[] {
  const dir = resolve(String(target))
  const dirs = directories()
  if (!dirs.has(dir)) throw missing("scandir", dir)
  const prefix = dir === "/" ? "/" : `${dir}/`
  const found = new Map<string, Entry>()
  const add = (full: string, directory: boolean) => {
    if (!full.startsWith(prefix)) return
    const rest = full.slice(prefix.length)
    if (!rest) return
    if (options?.recursive) {
      if (!found.has(rest))
        found.set(rest, entry(dirname(full), rest.split("/").pop()!, directory))
      return
    }
    const [name, ...deeper] = rest.split("/")
    if (!found.has(name!))
      found.set(name!, entry(dir, name!, directory || deeper.length > 0))
  }
  for (const file of files.keys()) add(file, false)
  for (const sub of dirs) add(sub, true)
  return [...found.entries()].map(([name, value]) =>
    options?.withFileTypes ? value : name,
  )
}

const stat = (call: string) => (target: string) => {
  const full = resolve(String(target))
  const text = files.get(full)
  const directory = text === undefined && directories().has(full)
  if (text === undefined && !directory) throw missing(call, full)
  return {
    isFile: () => !directory,
    isDirectory: () => directory,
    isSymbolicLink: () => false,
    size: text?.length ?? 0,
    ino: 0,
    mtimeMs: 0,
    mtime: new Date(0),
  }
}

export const statSync = stat("stat")
export const lstatSync = stat("lstat")

export function realpathSync(target: string): string {
  const full = resolve(String(target))
  if (!existsSync(full)) throw missing("realpath", full)
  return full
}

export const writeFileSync = readOnly("open")
export const mkdirSync = readOnly("mkdir")
export const rmSync = readOnly("rm")
export const renameSync = readOnly("rename")
export const unlinkSync = readOnly("unlink")
export const openSync = readOnly("open")
export const linkSync = readOnly("link")
export const mkdtempSync = readOnly("mkdtemp")

const fs = {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  lstatSync,
  realpathSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  renameSync,
  unlinkSync,
  openSync,
  linkSync,
  mkdtempSync,
}
export default fs
