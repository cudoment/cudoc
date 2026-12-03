/**
 * Finding what runs the language server for a workspace folder: its
 * configuration file, the `@cudoment/cudoc` installed beside it, and
 * whether that configuration names a compiler. Nothing here imports
 * `vscode`, so the unit tests run it in plain Node.js.
 */

import { spawn } from "node:child_process"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { pathToFileURL } from "node:url"

/** The first release whose `cudoc lsp` watches files changed on disk. */
export const MINIMUM_VERSION = "1.2.0"

export type Found<T> = ({ ok: true } & T) | { ok: false; reason: string }

/** The configuration file a folder names, when it exists. */
export function findConfig(
  folder: string,
  configPath: string,
): string | undefined {
  const file = path.resolve(folder, configPath)
  try {
    return fs.statSync(file).isFile() ? file : undefined
  } catch {
    return undefined
  }
}

/** Compares two `major.minor.patch` versions; a pre-release counts as its release. */
export function compareVersions(a: string, b: string): number {
  const parts = (version: string) =>
    version
      .split("-")[0]!
      .split(".")
      .map((part) => Number.parseInt(part, 10) || 0)
  const [x, y] = [parts(a), parts(b)]
  for (let index = 0; index < 3; index++) {
    const difference = (x[index] ?? 0) - (y[index] ?? 0)
    if (difference) return Math.sign(difference)
  }
  return 0
}

/**
 * The `cudoc` command of the `@cudoment/cudoc` that Node.js resolves from
 * the configuration file's folder: the one the site's own scripts run, so
 * the configuration's imports, the host compiler among them, resolve too.
 */
export function resolveServer(
  configFile: string,
): Found<{ bin: string; version: string }> {
  let manifestPath: string
  try {
    manifestPath = createRequire(configFile).resolve(
      "@cudoment/cudoc/package.json",
    )
  } catch {
    return {
      ok: false,
      reason: `@cudoment/cudoc is not installed where ${path.basename(configFile)} is: install it with npm install --save-dev @cudoment/cudoc`,
    }
  }
  let manifest: { version?: string; bin?: string | Record<string, string> }
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"))
  } catch (error) {
    return {
      ok: false,
      reason: `${manifestPath} cannot be read: ${error instanceof Error ? error.message : String(error)}`,
    }
  }
  const version = manifest.version ?? "0.0.0"
  if (compareVersions(version, MINIMUM_VERSION) < 0)
    return {
      ok: false,
      reason: `@cudoment/cudoc ${version} is installed, and the extension needs ${MINIMUM_VERSION} or later: update it with npm install --save-dev @cudoment/cudoc@latest`,
    }
  const bin =
    typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.cudoc
  if (!bin)
    return {
      ok: false,
      reason: `@cudoment/cudoc ${version} has no cudoc command`,
    }
  return {
    ok: true,
    bin: path.resolve(path.dirname(manifestPath), bin),
    version,
  }
}

/**
 * Imports the configuration module in a Node.js process of its own and
 * says whether its default export names a `compiler`. The module may print,
 * so the answer follows a marker line, and the process exits after it,
 * whatever the module left running.
 */
const PROBE = `
const marker = "\\ncudoc-probe:"
let result
try {
  const config = (await import(process.argv[1])).default
  result =
    !config || typeof config !== "object"
      ? { ok: false, reason: "has no default export object" }
      : typeof config.compiler !== "function"
        ? { ok: false, reason: "names no compiler" }
        : { ok: true }
} catch (error) {
  result = { ok: false, reason: "cannot be imported: " + (error && error.message ? error.message : String(error)) }
}
process.stdout.write(marker + JSON.stringify(result) + "\\n", () => process.exit(0))
`

/**
 * Runs the probe with `node` from the configuration's folder. Resolves with
 * a reason when the configuration cannot run the language server.
 */
export function probeConfig(
  node: string,
  configFile: string,
  timeout = 60_000,
): Promise<Found<object>> {
  const name = path.basename(configFile)
  return new Promise((resolve) => {
    let stdout = ""
    let stderr = ""
    let settled = false
    const settle = (result: Found<object>) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(result)
    }
    const child = spawn(
      node,
      ["--input-type=module", "-e", PROBE, pathToFileURL(configFile).href],
      { cwd: path.dirname(configFile), stdio: ["ignore", "pipe", "pipe"] },
    )
    const timer = setTimeout(() => {
      child.kill()
      settle({
        ok: false,
        reason: `${name} did not finish loading in ${timeout / 1000} seconds`,
      })
    }, timeout)
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk))
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk))
    child.on("error", (error) =>
      settle({
        ok: false,
        reason: `${node} cannot be run: ${error.message}; set cudoc.nodePath to a Node.js 22 or later`,
      }),
    )
    child.on("close", (code) => {
      const line = stdout
        .split("\n")
        .reverse()
        .find((entry) => entry.startsWith("cudoc-probe:"))
      if (!line)
        return settle({
          ok: false,
          reason: `${name} cannot be imported by ${node} (exit code ${code}): ${stderr.trim().split("\n").slice(-3).join(" ")}`,
        })
      const result = JSON.parse(
        line.slice("cudoc-probe:".length),
      ) as Found<object>
      settle(
        result.ok
          ? result
          : {
              ok: false,
              reason:
                result.reason === "names no compiler"
                  ? `${name} names no compiler: the language server collects with the site's compiler, so give cudoc.configPath a module whose default export has compiler and compilerId, as the guide's "In your editor" section shows`
                  : `${name} ${result.reason}`,
            },
      )
    })
  })
}
