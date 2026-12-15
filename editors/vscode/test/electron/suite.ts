/**
 * The assertions that run inside VS Code, for the run `run.ts` names in
 * `CUDOC_TEST_RUN`. A thrown error fails the run.
 */

import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import * as vscode from "vscode"
import type { CudocApi } from "../../src/extension"

const root = process.env.CUDOC_TEST_ROOT!
const site = path.join(root, "site")

/** Resolves once `test` holds, checking every 100ms until `timeout`. */
async function until<T>(
  what: string,
  test: () => T | undefined | false | Promise<T | undefined | false>,
  timeout = 60_000,
): Promise<T> {
  const end = Date.now() + timeout
  for (;;) {
    const value = await test()
    if (value) return value
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

const cudocDiagnostics = (uri: vscode.Uri) =>
  vscode.languages.getDiagnostics(uri).filter((d) => d.source === "cudoc")

const codeOf = (diagnostic: vscode.Diagnostic) =>
  typeof diagnostic.code === "object" ? diagnostic.code.value : diagnostic.code

async function untrusted(): Promise<void> {
  assert.equal(vscode.workspace.isTrusted, false, "the folder is trusted")
  assert.ok(
    fs
      .readdirSync(path.join(root, "extensions"))
      .some((entry) => entry.startsWith("cudoment.cudoc-")),
    "the extension is not installed",
  )
  // Opening a Markdown file is one of its activation events.
  const document = await vscode.workspace.openTextDocument(
    path.join(site, "docs/guide.md"),
  )
  await vscode.window.showTextDocument(document)
  await new Promise((resolve) => setTimeout(resolve, 5000))
  // Restricted Mode disables it, so it is either not listed or inactive.
  const extension = vscode.extensions.getExtension("cudoment.cudoc")
  assert.equal(extension?.isActive ?? false, false, "the extension activated")
  assert.deepEqual(cudocDiagnostics(document.uri), [])
  // A server that ran would have written the library.
  assert.equal(fs.existsSync(path.join(site, ".cudoc")), false)
}

async function trusted(): Promise<void> {
  assert.equal(vscode.workspace.isTrusted, true)
  const extension = vscode.extensions.getExtension<CudocApi>("cudoment.cudoc")
  assert.ok(extension, "the extension is not installed")
  const api = await extension.activate()
  await api.ready()
  const states = Object.fromEntries(
    api
      .folders()
      .map((entry) => [
        path.basename(vscode.Uri.parse(entry.folder).fsPath),
        entry,
      ]),
  )
  assert.equal(
    states.site?.state,
    "running",
    `site did not start: ${states.site?.reason}`,
  )
  assert.equal(states.plain?.state, "stopped")
  assert.match(states.plain?.reason ?? "", /there is no cudoc\.config\.mjs/)
  assert.equal(states["no-compiler"]?.state, "stopped")
  assert.match(
    states["no-compiler"]?.reason ?? "",
    /cudoc\.config\.mjs names no compiler, and its host docusaurus/,
  )
  // A check-only file reads the same as a plain Markdown site's without a
  // host, so it starts nothing and says how to name one.
  assert.equal(states["check-only"]?.state, "stopped")
  assert.match(
    states["check-only"]?.reason ?? "",
    /cudoc\.config\.mjs names neither host nor compiler: add host: "markdown" if the site is plain Markdown, or the compiler and compilerId the site collects with/,
  )
  assert.equal(fs.existsSync(path.join(root, "check-only/.cudoc")), false)
  // One notification, for the folders whose configuration cannot run; a
  // folder that is no cudoc site gets none.
  assert.equal(api.notices.length, 1, api.notices.join("\n"))
  assert.match(
    api.notices[0]!,
    /did not start in 2 folders\. no-compiler: .*names no compiler.* check-only: .*names neither host nor compiler/,
  )

  // A broken link shows up, and its quick fix clears it once saved.
  const guide = vscode.Uri.file(path.join(site, "docs/guide.md"))
  const document = await vscode.workspace.openTextDocument(guide)
  await vscode.window.showTextDocument(document)
  const diagnostic = await until("the missing-document diagnostic", () =>
    cudocDiagnostics(guide).find((d) => codeOf(d) === "missing-document"),
  )
  assert.equal(document.getText(diagnostic.range), "./instal.md")
  // The editor's own light bulb request can cancel this one while the
  // document settles, so ask until the fix arrives.
  let titles: string[] = []
  const fix = await until(
    "the quick fix",
    async () => {
      const actions = await vscode.commands
        .executeCommand<vscode.CodeAction[]>(
          "vscode.executeCodeActionProvider",
          guide,
          diagnostic.range,
          vscode.CodeActionKind.QuickFix.value,
        )
        .then(
          (found) => found,
          () => [],
        )
      titles = actions.map((action) => action.title)
      return actions.find(
        (action) => action.title === "Replace with ./install.md" && action.edit,
      )
    },
    30_000,
  ).catch((error: Error) => {
    throw new Error(`${error.message}; the actions were ${titles.join(", ")}`)
  })
  assert.ok(fix.edit)
  assert.ok(await vscode.workspace.applyEdit(fix.edit))
  assert.equal(
    document.getText(),
    "# Guide (#guide)\n\nSee [the install page](./install.md).\n",
  )
  assert.ok(await document.save())
  await until(
    "the diagnostic to clear",
    () =>
      !cudocDiagnostics(guide).some((d) => codeOf(d) === "missing-document"),
  )

  // A page written on disk, not saved in the editor, is checked too. The
  // editor learns of it from its workspace watcher, which starts after the
  // window opens and reports nothing written before; this run gets here
  // within seconds. A watcher on the same pattern as the server's is served
  // by that watcher, so a probe it reports means the server's will be too.
  const probe = path.join(site, "watch-probe.txt")
  const watcher = vscode.workspace.createFileSystemWatcher("**/*")
  let watching = false
  const saw = (uri: vscode.Uri) => {
    if (uri.fsPath === probe) watching = true
  }
  watcher.onDidCreate(saw)
  watcher.onDidChange(saw)
  try {
    await until("the editor's file watcher", () => {
      fs.writeFileSync(probe, `${Date.now()}\n`)
      return watching
    })
  } finally {
    watcher.dispose()
  }
  const other = vscode.Uri.file(path.join(site, "docs/other.md"))
  fs.writeFileSync(
    other.fsPath,
    "# Other (#other)\n\nSee [a page](./gone.md).\n",
  )
  await until("the diagnostic of a file written on disk", () =>
    cudocDiagnostics(other).some((d) => codeOf(d) === "missing-document"),
  )

  // The translation opens beside the document.
  await vscode.window.showTextDocument(document)
  await vscode.commands.executeCommand("cudoc.openCounterpart")
  await until(
    "the translation to open",
    () =>
      vscode.window.activeTextEditor?.document.uri.fsPath ===
      path.join(site, "docs/guide.ko.md"),
  )

  // A group with the same languages and document name opens its own peer.
  for (const [name, content] of Object.entries({
    "pages/en/guide.md": "# Guide (#guide)\n",
    "pages/ko/guide.md": "# 가이드 (#guide)\n",
    "terms/en/guide.md": "# Terms (#terms)\n",
    "terms/ko/guide.md": "# 용어 (#terms)\n",
    "terms/en/only.md": "# Only (#only)\n",
  })) {
    const file = path.join(site, "docs", name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, content)
  }
  fs.writeFileSync(
    path.join(site, "cudoc.config.mjs"),
    `
import { compileDocument } from "@cudoment/cudoc/markdown"
export default {
  sourceRoot: "docs", outDir: ".cudoc/documents", compilerId: "fixture-markdown",
  compiler: (source, context) => compileDocument(source, context.options),
  check: { translationGroups: [
    { name: "pages", languages: [{ code: "en", prefix: "pages/en/" }, { code: "ko", prefix: "pages/ko/" }] },
    { name: "terms", languages: [{ code: "en", prefix: "terms/en/" }, { code: "ko", prefix: "terms/ko/" }] },
  ] },
}`,
  )
  await vscode.commands.executeCommand("cudoc.restartServer")
  await api.ready()
  const only = vscode.Uri.file(path.join(site, "docs/terms/en/only.md"))
  await until("grouped translation diagnostics", () =>
    cudocDiagnostics(only).some((d) => codeOf(d) === "missing-translation"),
  )
  for (const group of ["pages", "terms"]) {
    const source = await vscode.workspace.openTextDocument(
      path.join(site, `docs/${group}/en/guide.md`),
    )
    await vscode.window.showTextDocument(source)
    await vscode.commands.executeCommand("cudoc.openCounterpart")
    await until(
      "the group's translation to open",
      () =>
        vscode.window.activeTextEditor?.document.uri.fsPath ===
        path.join(site, `docs/${group}/ko/guide.md`),
    )
  }

  // Restarting starts the site again and the others stay stopped.
  await vscode.commands.executeCommand("cudoc.restartServer")
  await api.ready()
  assert.deepEqual(
    api
      .folders()
      .map((entry) => entry.state)
      .sort(),
    ["running", "stopped", "stopped", "stopped"],
  )
}

export async function run(): Promise<void> {
  const name = process.env.CUDOC_TEST_RUN
  console.log(`cudoc extension: ${name} run`)
  if (name === "untrusted") await untrusted()
  else if (name === "trusted") await trusted()
  else throw new Error(`no run named ${name}`)
  console.log(`cudoc extension: ${name} run passed`)
}
