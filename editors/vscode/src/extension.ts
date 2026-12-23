/**
 * The cudoc extension: one `cudoc lsp` client per workspace folder that has
 * the configuration, run with the folder's own `@cudoment/cudoc`.
 */

import path from "node:path"
import * as vscode from "vscode"
import {
  LanguageClient,
  type LanguageClientOptions,
  type ServerOptions,
} from "vscode-languageclient/node"
import { findConfig, probeConfig, resolveServer } from "./server"

/** What the extension did for one workspace folder. */
export type FolderState = {
  folder: string
  state: "running" | "stopped"
  reason?: string
}

/** What a test reads from the activated extension. */
export type CudocApi = {
  /** Settles once every folder has started or been passed over. */
  ready(): Promise<void>
  folders(): FolderState[]
  /** The notifications shown, newest last. */
  notices: string[]
}

type Entry = FolderState & { client?: LanguageClient }

const entries = new Map<string, Entry>()
const notices: string[] = []
let output: vscode.LogOutputChannel
let lifecycle: Promise<void> = Promise.resolve()

const log = (message: string) => output.info(message)

/** Starts the client of one folder, or says why it does not. */
async function startFolder(
  folder: vscode.WorkspaceFolder,
): Promise<Entry | undefined> {
  const key = folder.uri.toString()
  const stopped = (reason: string, notify: boolean): Entry => {
    log(`${folder.name}: not started: ${reason}`)
    const entry: Entry = { folder: key, state: "stopped", reason }
    entries.set(key, entry)
    return notify ? entry : { ...entry, reason: undefined }
  }
  // The manifest keeps the extension off in Restricted Mode; this holds if
  // it is ever activated there anyway.
  if (!vscode.workspace.isTrusted)
    return stopped("the workspace is not trusted", false)
  if (folder.uri.scheme !== "file")
    return stopped("the folder is not on this machine's disk", false)
  const settings = vscode.workspace.getConfiguration("cudoc", folder.uri)
  const configPath = settings.get<string>("configPath") || "cudoc.config.mjs"
  const node = settings.get<string>("nodePath") || "node"
  const inspected = settings.inspect<string>("configPath")
  const chosen =
    inspected?.workspaceFolderValue !== undefined ||
    inspected?.workspaceValue !== undefined ||
    inspected?.globalValue !== undefined
  const configFile = findConfig(folder.uri.fsPath, configPath)
  // A folder without the default file is no cudoc site; only a path the
  // user chose is worth a notification.
  if (!configFile)
    return stopped(`there is no ${configPath} in ${folder.uri.fsPath}`, chosen)
  const server = resolveServer(configFile)
  if (!server.ok) return stopped(server.reason, true)
  const probe = await probeConfig(node, configFile)
  if (!probe.ok) return stopped(probe.reason, true)

  const serverOptions: ServerOptions = {
    command: node,
    args: [server.bin, "lsp", "--config", configFile],
    options: { cwd: path.dirname(configFile) },
  }
  const root = folder.uri.fsPath.split(path.sep).join("/")
  const clientOptions: LanguageClientOptions = {
    documentSelector: [
      { scheme: "file", language: "markdown", pattern: `${root}/**/*` },
      { scheme: "file", language: "mdx", pattern: `${root}/**/*` },
      { scheme: "file", pattern: `${root}/**/*.mdx` },
    ],
    workspaceFolder: folder,
    outputChannel: output,
    diagnosticCollectionName: `cudoc-${folder.name}`,
  }
  const client = new LanguageClient(
    `cudoc-${folder.index}`,
    `cudoc (${folder.name})`,
    serverOptions,
    clientOptions,
  )
  log(
    `${folder.name}: starting @cudoment/cudoc ${server.version} with ${configFile}`,
  )
  try {
    await client.start()
  } catch (error) {
    await client.dispose().catch(() => undefined)
    return stopped(
      `cudoc lsp did not start: ${error instanceof Error ? error.message : String(error)}`,
      true,
    )
  }
  const entry: Entry = { folder: key, state: "running", client }
  entries.set(key, entry)
  return undefined
}

/**
 * Runs `task` after every start, stop and restart queued before it, so a
 * folder's client is stopped and started again as one step: two restarts
 * that overlap would otherwise each start a client after both stopped the
 * old one. A failure is logged, and the next task still runs after it.
 */
function queued(task: () => Promise<void>): Promise<void> {
  lifecycle = lifecycle
    .then(task)
    .catch((error: unknown) =>
      output.error(error instanceof Error ? error : String(error)),
    )
  return lifecycle
}

/** Starts the given folders, then shows one notification for all that did not. */
async function startFolders(
  folders: readonly vscode.WorkspaceFolder[],
): Promise<void> {
  const reasons: string[] = []
  for (const folder of folders) {
    const skipped = await startFolder(folder)
    if (skipped?.reason) reasons.push(`${folder.name}: ${skipped.reason}`)
  }
  if (!reasons.length) return
  const message =
    reasons.length === 1
      ? `cudoc did not start in ${reasons[0]}`
      : `cudoc did not start in ${reasons.length} folders. ${reasons.join(" ")}`
  notices.push(message)
  void vscode.window
    .showWarningMessage(message, "Show Output")
    .then((choice) => choice && output.show(true))
}

/** Stops the given folders' clients and forgets them. */
async function stopFolders(keys: string[]): Promise<void> {
  for (const key of keys) {
    const entry = entries.get(key)
    entries.delete(key)
    if (entry?.client) await entry.client.stop().catch(() => undefined)
  }
}

/** Stops every folder's client and starts the workspace's folders again. */
function restart(): Promise<void> {
  return queued(async () => {
    await stopFolders([...entries.keys()])
    await startFolders(vscode.workspace.workspaceFolders ?? [])
  })
}

/** The translations of the active document, opened beside it. */
async function openCounterpart(): Promise<void> {
  const editor = vscode.window.activeTextEditor
  const folder =
    editor && vscode.workspace.getWorkspaceFolder(editor.document.uri)
  const client = folder && entries.get(folder.uri.toString())?.client
  if (!editor || !client) {
    void vscode.window.showInformationMessage(
      "cudoc is not running for this document's folder.",
    )
    return
  }
  const found = await client.sendRequest<{ language: string; uri: string }[]>(
    "cudoc/counterpart",
    {
      textDocument: {
        uri: client.code2ProtocolConverter.asUri(editor.document.uri),
      },
    },
  )
  if (!found.length) {
    void vscode.window.showInformationMessage(
      "cudoc knows no translation of this document. Configure check.translations or check.translationGroups.",
    )
    return
  }
  const chosen =
    found.length === 1
      ? found[0]
      : await vscode.window
          .showQuickPick(
            found.map((entry) => ({
              label: entry.language,
              description: vscode.workspace.asRelativePath(
                vscode.Uri.parse(entry.uri),
              ),
              entry,
            })),
            { placeHolder: "The translation to open" },
          )
          .then((pick) => pick?.entry)
  if (!chosen) return
  // An editor that already shows it takes the focus, so going back and forth
  // between two languages keeps two editors rather than opening another.
  const target = vscode.Uri.parse(chosen.uri)
  const shown = vscode.window.visibleTextEditors.find(
    ({ document }) => document.uri.toString() === target.toString(),
  )
  await vscode.window.showTextDocument(target, {
    viewColumn: shown?.viewColumn ?? vscode.ViewColumn.Beside,
  })
}

export function activate(context: vscode.ExtensionContext): CudocApi {
  output = vscode.window.createOutputChannel("cudoc", { log: true })
  context.subscriptions.push(
    output,
    vscode.commands.registerCommand("cudoc.restartServer", restart),
    vscode.commands.registerCommand("cudoc.openCounterpart", openCounterpart),
    vscode.commands.registerCommand("cudoc.showOutput", () =>
      output.show(true),
    ),
    vscode.workspace.onDidChangeWorkspaceFolders((event) =>
      queued(async () => {
        await stopFolders(event.removed.map((folder) => folder.uri.toString()))
        await startFolders(event.added)
      }),
    ),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        event.affectsConfiguration("cudoc.configPath") ||
        event.affectsConfiguration("cudoc.nodePath")
      )
        void restart()
    }),
  )
  void queued(() => startFolders(vscode.workspace.workspaceFolders ?? []))
  return {
    ready: () => lifecycle,
    folders: () =>
      [...entries.values()].map(({ folder, state, reason }) => ({
        folder,
        state,
        ...(reason ? { reason } : {}),
      })),
    notices,
  }
}

export function deactivate(): Promise<void> {
  return queued(() => stopFolders([...entries.keys()]))
}
