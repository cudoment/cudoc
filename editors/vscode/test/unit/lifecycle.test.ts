/**
 * The extension's clients as it starts and stops them, run in plain Node.js
 * with VS Code, the language client and the server lookup stood in for:
 * `npm run test:unit`.
 */

import assert from "node:assert/strict"
import Module from "node:module"
import { describe, it } from "node:test"
import type { CudocApi } from "../../src/extension"

/** Every client started and not yet stopped. */
const running = new Set<FakeClient>()
/** What the next `stop()` waits for, if anything. */
let stopGate: Promise<void> | undefined

class FakeClient {
  async start(): Promise<void> {
    running.add(this)
  }
  async stop(): Promise<void> {
    const gate = stopGate
    stopGate = undefined
    if (gate) await gate
    running.delete(this)
  }
  async dispose(): Promise<void> {
    running.delete(this)
  }
}

const commands = new Map<string, () => Promise<void>>()
const disposable = { dispose: () => {} }
const folder = {
  uri: { scheme: "file", fsPath: "/site", toString: () => "file:///site" },
  name: "site",
  index: 0,
}

const vscode = {
  workspace: {
    isTrusted: true,
    workspaceFolders: [folder],
    getConfiguration: () => ({ get: () => undefined, inspect: () => ({}) }),
    onDidChangeWorkspaceFolders: () => disposable,
    onDidChangeConfiguration: () => disposable,
  },
  window: {
    createOutputChannel: () => ({
      info: () => {},
      error: () => {},
      show: () => {},
      dispose: () => {},
    }),
    showWarningMessage: async () => undefined,
    showInformationMessage: async () => undefined,
  },
  commands: {
    registerCommand: (name: string, run: () => Promise<void>) => {
      commands.set(name, run)
      return disposable
    },
  },
}

const server = {
  findConfig: () => "/site/cudoc.config.mjs",
  resolveServer: () => ({ ok: true, bin: "/site/cli.js", version: "1.2.0" }),
  probeConfig: async () => ({ ok: true }),
}

// The extension loads these by name; everything else loads as usual.
const loader = Module as unknown as {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown
}
const load = loader._load
loader._load = function (request, parent, isMain) {
  if (request === "vscode") return vscode
  if (request === "vscode-languageclient/node")
    return { LanguageClient: FakeClient }
  if (request === "./server") return server
  return load.call(this, request, parent, isMain)
}

describe("restarting the server", () => {
  it("leaves one client per folder when two restarts overlap", async () => {
    // Loaded only now, once the stand-ins above answer its imports.
    const extension = require("../../src/extension") as {
      activate: (context: { subscriptions: unknown[] }) => CudocApi
      deactivate: () => Promise<void>
    }
    const api = extension.activate({ subscriptions: [] })
    await api.ready()
    assert.equal(running.size, 1)

    let release!: () => void
    stopGate = new Promise((resolve) => (release = resolve))
    const restart = commands.get("cudoc.restartServer")!
    // The first restart's stop is still under way when the second begins.
    const first = restart()
    const second = restart()
    await new Promise((resolve) => setTimeout(resolve, 50))
    release()
    await Promise.all([first, second])

    assert.equal(running.size, 1, "clients still running")
    assert.deepEqual(api.folders(), [
      { folder: "file:///site", state: "running" },
    ])
    await extension.deactivate()
    assert.equal(running.size, 0)
  })
})
