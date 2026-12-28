/**
 * Runs the extension in a real VS Code twice: once in an untrusted folder,
 * where it must not start, and once in a trusted multi-root workspace with
 * a cudoc site, a folder without a configuration, one whose configuration
 * names a host that needs a compiler and none, and one whose configuration
 * only sets up the check, naming neither. `npm run test:electron`.
 *
 * VS Code always enables an extension under development, even in Restricted
 * Mode, so both runs install the packaged `cudoc.vsix` as a user would, and
 * a stub extension in `test/electron/host` carries the suite. The site links
 * `@cudoment/cudoc` from this repository's `packages/cudoc`, so
 * `npm run build` at the root comes first.
 *
 * VS Code is downloaded into `.vscode-test/`, which keeps only the version
 * the last run used, as each takes about 1 GB; when that fails the run skips,
 * and with `CUDOC_STRICT` set it fails instead, as every other skip in this
 * repository does.
 */

import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  downloadAndUnzipVSCode,
  resolveCliPathFromVSCodeExecutablePath,
} from "@vscode/test-electron"

const extensionRoot = path.resolve(__dirname, "../../..")
const repository = path.resolve(extensionRoot, "../..")
const cudoc = path.join(repository, "packages/cudoc")
const fixtures = path.join(extensionRoot, "test/fixtures")
const vsix = path.join(extensionRoot, "cudoc.vsix")
const strict = Boolean(process.env.CUDOC_STRICT)

/** Copies the fixtures and links the repository's package into the folders that need it. */
function workspace(root: string) {
  fs.cpSync(fixtures, root, { recursive: true })
  for (const name of ["site", "no-compiler", "check-only"]) {
    const scope = path.join(root, name, "node_modules/@cudoment")
    fs.mkdirSync(scope, { recursive: true })
    fs.symlinkSync(cudoc, path.join(scope, "cudoc"), "dir")
  }
  const file = path.join(root, "cudoc.code-workspace")
  fs.writeFileSync(
    file,
    JSON.stringify({
      folders: [
        { path: "site" },
        { path: "plain" },
        { path: "no-compiler" },
        { path: "check-only" },
      ],
    }),
  )
  return file
}

/** Removes the downloaded VS Code versions other than the one in use. */
function removeOthers(executable: string, cache: string) {
  for (const name of fs.readdirSync(cache))
    if (
      name.startsWith("vscode-") &&
      !executable.startsWith(path.join(cache, name) + path.sep)
    )
      fs.rmSync(path.join(cache, name), { recursive: true, force: true })
}

/** Installs the packaged extension into the runs' extensions folder. */
function install(executable: string, root: string): boolean {
  const installed = spawnSync(
    resolveCliPathFromVSCodeExecutablePath(executable),
    [
      "--install-extension",
      vsix,
      `--extensions-dir=${path.join(root, "extensions")}`,
      `--user-data-dir=${path.join(root, "user-install")}`,
    ],
    { encoding: "utf8", shell: process.platform === "win32" },
  )
  if (installed.status === 0) return true
  console.error(
    `cudoc.vsix did not install:\n${installed.stdout}${installed.stderr}`,
  )
  return false
}

/** One VS Code run of the suite; resolves with its exit code. */
function launch(
  executable: string,
  root: string,
  name: string,
  target: string,
  trusted: boolean,
): Promise<number> {
  const user = path.join(root, `user-${name}`)
  fs.mkdirSync(path.join(user, "User"), { recursive: true })
  fs.writeFileSync(
    path.join(user, "User/settings.json"),
    JSON.stringify({
      "security.workspace.trust.enabled": true,
      "security.workspace.trust.startupPrompt": "never",
      "security.workspace.trust.banner": "never",
      "security.workspace.trust.untrustedFiles": "open",
      "extensions.autoCheckUpdates": false,
      "extensions.autoUpdate": false,
      "telemetry.telemetryLevel": "off",
    }),
  )
  const args = [
    target,
    "--no-sandbox",
    "--disable-gpu-sandbox",
    "--disable-updates",
    "--skip-welcome",
    "--skip-release-notes",
    ...(trusted ? ["--disable-workspace-trust"] : []),
    `--user-data-dir=${user}`,
    `--extensions-dir=${path.join(root, "extensions")}`,
    `--extensionDevelopmentPath=${path.join(extensionRoot, "test/electron/host")}`,
    `--extensionTestsPath=${path.join(__dirname, "suite.js")}`,
  ]
  return new Promise((resolve) => {
    const child = spawn(executable, args, {
      env: { ...process.env, CUDOC_TEST_RUN: name, CUDOC_TEST_ROOT: root },
      stdio: "inherit",
    })
    child.on("error", (error) => {
      console.error(error)
      resolve(1)
    })
    child.on("close", (code, signal) => resolve(code ?? (signal ? 1 : 0)))
  })
}

async function main(): Promise<number> {
  if (!fs.existsSync(path.join(cudoc, "dist/node/cli.js"))) {
    console.error(
      "packages/cudoc is not built: run npm run build at the repository root first",
    )
    return 1
  }
  if (!fs.existsSync(vsix)) {
    console.error("cudoc.vsix is missing: run npm run package here first")
    return 1
  }
  let executable: string
  const cache = path.join(extensionRoot, ".vscode-test")
  try {
    executable = await downloadAndUnzipVSCode({
      version: process.env.CUDOC_VSCODE_VERSION ?? "stable",
      cachePath: cache,
    })
  } catch (error) {
    const message = `VS Code could not be downloaded: ${error instanceof Error ? error.message : String(error)}`
    if (strict) {
      console.error(`${message}\nCUDOC_STRICT is set, so this fails.`)
      return 1
    }
    console.warn(
      `${message}\nSkipped the editor test; connect to the network and run npm run test:electron again.`,
    )
    return 0
  }
  removeOthers(executable, cache)
  // VS Code listens on a socket in the user data folder, whose path has to
  // stay under 104 characters, which macOS's temporary folder exceeds.
  const base = process.platform === "win32" ? os.tmpdir() : "/tmp"
  const root = fs.realpathSync(fs.mkdtempSync(path.join(base, "cudoc-vsc-")))
  try {
    const file = workspace(root)
    if (!install(executable, root)) return 1
    const untrusted = await launch(
      executable,
      root,
      "untrusted",
      path.join(root, "site"),
      false,
    )
    if (untrusted !== 0) return untrusted
    return await launch(executable, root, "trusted", file, true)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error)
    process.exit(1)
  },
)
