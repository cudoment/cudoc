// `node:path` for the Playground bundle: the POSIX rules, with the virtual
// root as the working directory a relative path resolves from.
import { cwd } from "./process.js"

export const sep = "/"
export const delimiter = ":"

const normalizeParts = (value: string, absolute: boolean): string => {
  const parts: string[] = []
  for (const part of value.split("/")) {
    if (!part || part === ".") continue
    if (part === "..") {
      if (parts.length && parts[parts.length - 1] !== "..") parts.pop()
      else if (!absolute) parts.push("..")
      continue
    }
    parts.push(part)
  }
  return parts.join("/")
}

export const isAbsolute = (value: string): boolean => value.startsWith("/")

export function normalize(value: string): string {
  if (value === "") return "."
  const absolute = isAbsolute(value)
  const trailing = value.endsWith("/")
  let result = normalizeParts(value, absolute)
  if (!result && !absolute) result = "."
  if (result && trailing && result !== ".") result += "/"
  return absolute ? `/${result}` : result
}

export function join(...values: string[]): string {
  const joined = values.filter((value) => value !== "").join("/")
  return joined ? normalize(joined) : "."
}

export function resolve(...values: string[]): string {
  let resolved = ""
  for (let index = values.length - 1; index >= 0; index--) {
    const value = values[index]!
    if (!value) continue
    resolved = resolved ? `${value}/${resolved}` : value
    if (isAbsolute(value)) break
  }
  if (!isAbsolute(resolved)) resolved = `${cwd()}/${resolved}`
  return `/${normalizeParts(resolved, true)}`
}

export function relative(from: string, to: string): string {
  const a = resolve(from).split("/").filter(Boolean)
  const b = resolve(to).split("/").filter(Boolean)
  let common = 0
  while (common < a.length && common < b.length && a[common] === b[common])
    common++
  return [...Array(a.length - common).fill(".."), ...b.slice(common)].join("/")
}

export function dirname(value: string): string {
  if (!value) return "."
  const trimmed = value.length > 1 ? value.replace(/\/+$/, "") : value
  const index = trimmed.lastIndexOf("/")
  if (index === -1) return "."
  if (index === 0) return "/"
  return trimmed.slice(0, index)
}

export function basename(value: string, extension?: string): string {
  const trimmed = value.length > 1 ? value.replace(/\/+$/, "") : value
  const base = trimmed.slice(trimmed.lastIndexOf("/") + 1)
  return extension && base.endsWith(extension) && base !== extension
    ? base.slice(0, -extension.length)
    : base
}

export function extname(value: string): string {
  const base = basename(value)
  const index = base.lastIndexOf(".")
  return index <= 0 ? "" : base.slice(index)
}

export function parse(value: string) {
  const base = basename(value)
  const ext = extname(value)
  const dir = value.includes("/") ? dirname(value) : ""
  return {
    root: isAbsolute(value) ? "/" : "",
    dir,
    base,
    ext,
    name: ext ? base.slice(0, -ext.length) : base,
  }
}

export function format(parts: {
  dir?: string
  root?: string
  base?: string
  name?: string
  ext?: string
}): string {
  const dir = parts.dir ?? parts.root ?? ""
  const base = parts.base ?? `${parts.name ?? ""}${parts.ext ?? ""}`
  if (!dir) return base
  return dir === parts.root ? `${dir}${base}` : `${dir}/${base}`
}

export const toNamespacedPath = (value: string): string => value

const path = {
  sep,
  delimiter,
  isAbsolute,
  normalize,
  join,
  resolve,
  relative,
  dirname,
  basename,
  extname,
  parse,
  format,
  toNamespacedPath,
  posix: undefined as unknown,
  win32: undefined as unknown,
}
path.posix = path
export const posix = path
export default path
