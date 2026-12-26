/**
 * The `cudoc` command line as a function: arguments in, exit code out. The
 * installed binary (`cli.ts`) runs it with the process's own streams; a test
 * calls it directly. It is not a package entry point.
 */

import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { loadLibrary } from "./library.js"
import { generateDataset } from "./dataset.js"
import { checkReferences } from "./check.js"
import {
  checkSources,
  readSources,
  hasSourceChecks,
  withCommandCache,
  withConfigKey,
} from "./source-rules.js"
import { applyFixes, formatFixes, type AppliedFixes } from "./fix.js"
import type { ReferenceIssue } from "./check.js"
import {
  formatCheckResult,
  formatGithubAnnotations,
  selectDocuments,
} from "./report.js"
import { collectDocuments, watchDocuments } from "./watch.js"
import { serveLanguageServer } from "./lsp.js"
import { runDev } from "./dev.js"
import { resolveRoots } from "./roots.js"
import { listSources } from "./collect.js"
import { applyInit, changesSomething, describePlan, planInit } from "./init.js"
import readline from "node:readline/promises"

export const USAGE =
  "Usage: cudoc <collect|check|dataset|lsp> --config config.mjs [--watch] [--format text|json|github] [--strict] [--only <glob>] [--source] [--fix] | cudoc dev --config config.mjs [--check] [--restart] -- <command> | cudoc init [--host <host>] [--agents [file]] [--dry-run] [--yes]"

/** Every option of the commands but `init`, which reads its own. */
const KNOWN_FLAGS = new Set([
  "--config",
  "--watch",
  "--format",
  "--strict",
  "--only",
  "--source",
  "--fix",
  "--check",
  "--restart",
])

/** Where the command writes: standard output and standard error. */
export type CommandOutput = {
  out(text: string): void
  error(value: unknown): void
  /** Asks a yes-or-no question, or is absent where nobody can answer. */
  confirm?(question: string): Promise<boolean>
}

/**
 * What the process prints for a failure. cudoc's own errors describe the
 * document and are printed as they read; anything else keeps its stack, since
 * it is a fault rather than a finding.
 */
export const describeError = (value: unknown): unknown => {
  if (
    !(value instanceof Error) ||
    !(/^cudoc[\w-]*: /.test(value.message) || value.message === USAGE)
  )
    return value
  // A finding may wrap what caused it, a parser's message for instance. A
  // cause the message already repeats, as a block's names its resolver's,
  // adds nothing.
  let text = value.message
  for (
    let cause: unknown = value.cause;
    cause !== undefined;
    cause = cause instanceof Error ? cause.cause : undefined
  ) {
    // YAML counts from inside the front matter, so its own coordinate would
    // stand beside the file's line the message already names.
    const written = cause instanceof Error ? cause.message : String(cause)
    const reason = written.replace(
      cause instanceof Error && "linePos" in cause
        ? /\s*at line \d+, column \d+(?=:)/
        : /(?!)/,
      "",
    )
    // A plugin that breaks inside a compiler is a fault as well, and only its
    // stack says which one it was.
    if (
      (cause instanceof TypeError ||
        cause instanceof ReferenceError ||
        cause instanceof RangeError) &&
      !/^cudoc[\w-]*: /.test(reason)
    )
      text += `\n  caused by: ${cause.stack ?? reason}`
    else if (
      ![reason, written].some((said) =>
        text.includes(said.replace(/^cudoc[\w-]*: /, "")),
      )
    )
      text += `\n  caused by: ${reason}`
  }
  return text
}

const processOutput: CommandOutput = {
  out: (text) => console.log(text),
  error: (value) => console.error(describeError(value)),
  ...(process.stdin.isTTY && process.stdout.isTTY
    ? {
        async confirm(question: string) {
          const prompt = readline.createInterface({
            input: process.stdin,
            output: process.stdout,
          })
          try {
            return /^y(es)?$/i.test((await prompt.question(question)).trim())
          } finally {
            prompt.close()
          }
        },
      }
    : {}),
}

/**
 * Runs one command. Resolves with the exit code; a `collect --watch` resolves
 * after its first pass and keeps watching until the process is signalled.
 */
export async function runCommand(
  argv: string[],
  io: CommandOutput = processOutput,
  /** Where `init` sets a site up; the other commands read paths from their config. */
  cwd: string = process.cwd(),
): Promise<number> {
  try {
    // Everything after the first `--` belongs to the command `dev` runs and
    // is passed on unread, its own `--format` or `--config` included.
    const separator = argv.indexOf("--")
    const own = separator === -1 ? argv : argv.slice(0, separator)
    const rest = separator === -1 ? [] : argv.slice(separator + 1)
    const [command] = own
    if (command === "init") return await runInit(own.slice(1), rest, io, cwd)
    const flags = new Set(own.filter((value) => value.startsWith("--")))
    const configIndex = own.indexOf("--config")
    const formatIndex = own.indexOf("--format")
    const format = formatIndex === -1 ? "text" : own[formatIndex + 1]
    // `--only` may be given more than once; each takes the pattern after it.
    const only = own.flatMap((value, index) =>
      value === "--only" ? [own[index + 1] ?? ""] : [],
    )
    if (
      !["collect", "check", "dataset", "lsp", "dev"].includes(command ?? "") ||
      configIndex === -1 ||
      !own[configIndex + 1] ||
      !["text", "json", "github"].includes(format ?? "") ||
      only.some((pattern) => !pattern || pattern.startsWith("--")) ||
      (only.length > 0 && command !== "check") ||
      (flags.has("--check") && command !== "dev") ||
      (flags.has("--restart") && command !== "dev") ||
      (flags.has("--source") && command !== "check") ||
      (flags.has("--fix") && command !== "check") ||
      (format === "github" && command !== "check") ||
      (command === "dev") !== rest.length > 0
    )
      throw new Error(USAGE)
    // A mistyped `--strict` would otherwise pass in silence what it was to
    // stop. It stays a warning, since an unread argument never failed a run.
    for (const flag of flags)
      if (!KNOWN_FLAGS.has(flag))
        io.error(`cudoc: unknown option ${flag} is ignored`)
    const configPath = own[configIndex + 1]!
    const loaded = configPath.endsWith(".json")
      ? JSON.parse(fs.readFileSync(configPath, "utf8"))
      : (await import(pathToFileURL(path.resolve(configPath)).href)).default
    if (typeof loaded !== "object" || loaded === null || Array.isArray(loaded))
      throw new Error(
        `cudoc: ${configPath} ${configPath.endsWith(".json") ? "holds no configuration object" : "has no default export object"}`,
      )
    // A rule may close over a constant of the file, which the rule's own
    // text does not show, so the content rules' cache keys its findings by
    // the file's text too.
    const config = ["check", "lsp", "dev"].includes(command!)
      ? {
          ...loaded,
          check: withConfigKey(loaded.check, fs.readFileSync(configPath)),
        }
      : loaded

    if (command === "lsp") {
      // The editor talks on stdin and stdout, so nothing else is written
      // there; collection reports its diagnostics on stderr.
      const code = await serveLanguageServer(config, {
        input: process.stdin,
        output: process.stdout,
      })
      // A paused stdin still holds the process open.
      process.stdin.destroy()
      return code
    }
    if (command === "dataset") {
      io.out(JSON.stringify(generateDataset(config)))
      return 0
    }
    if (command === "check") {
      // Checking reads the library the last collection published, which is
      // the one the host build renders from, with its prepared embeds, and
      // writes nothing. It needs no compiler: a host's collector script
      // keeps that, not this config.
      const outDir = config.outDir ?? ".cudoc/documents"
      // The content rules keep what they found beside the library, so an
      // unchanged document is not read again.
      // A fix is written into a file, so `--fix` finds every finding again
      // rather than taking one from the cache.
      const checkOptions = flags.has("--fix")
        ? { ...(config.check ?? {}), cache: false as const }
        : withCommandCache(config.check ?? {}, outDir)
      // `--source` checks the files as they are on disk, with the rules that
      // read source text, and needs no collection: it is what still works
      // while a document fails to compile.
      const { check: _sourceCheck, ...sourceConfig } = config
      let library: ReturnType<typeof loadLibrary> | undefined
      let checked
      // The text of each document the check read, by id: what a fix edits.
      let read = new Map<string, { sourcePath: string; text?: string }>()
      if (flags.has("--source")) {
        const sources = readSources(sourceConfig, checkOptions)
        checked = sources.result
        read = sources.texts
      } else {
        if (!fs.existsSync(path.join(outDir, "manifest.json")))
          throw new Error(
            `cudoc: no collected library in ${outDir}; collect documents before checking them, or pass --source to check the files without collecting`,
          )
        library = loadLibrary(
          outDir,
          undefined,
          config.roots ?? config.sourceRoot,
        )
        // A stored library keeps no functions: a table column that names an
        // extractor is checked with the one the same configuration registers.
        if (config.extractors) library.extractors = config.extractors
        // The presets are the ones stored with the library: a preset
        // changed since without a collection is not what the site shows.
        // The embed policies are judged by what that collection's preparation
        // took; a library published without one is resolved here instead.
        const embeds = path.join(outDir, "embeds.json")
        checked = checkReferences(
          library,
          checkOptions,
          fs.existsSync(embeds)
            ? JSON.parse(fs.readFileSync(embeds, "utf8"))
            : undefined,
        )
        for (const doc of library.documents)
          read.set(doc.id, {
            sourcePath: doc.sourcePath,
            text: doc.source?.text,
          })
      }
      // The roots the check read the files from, which `check.sourceRoot`
      // or `check.roots` set apart from the library's, name the files that
      // `--only` selects and the annotations point at.
      const roots =
        checkOptions.roots !== undefined ||
        checkOptions.sourceRoot !== undefined
          ? resolveRoots(checkOptions)
          : (library?.roots ?? resolveRoots(sourceConfig))
      let result = only.length ? selectDocuments(checked, only, roots) : checked
      let fixes: AppliedFixes | undefined
      if (flags.has("--fix")) {
        // A fix is an edit of the text the check read, the collected
        // snapshot or the file as `--source` read it, of the document it
        // was found in: a file edited since is left alone. It goes only
        // into a file the configuration lists now, whatever a stored
        // library names.
        const listed = new Map(
          listSources(roots, sourceConfig).map((entry) => [entry.id, entry]),
        )
        const documentOf = (issue: ReferenceIssue) => {
          const doc = read.get(issue.documentId)
          const entry = listed.get(issue.documentId)
          return doc &&
            entry &&
            doc.sourcePath === issue.sourcePath &&
            entry.sourcePath === issue.sourcePath
            ? { ...doc, file: entry.file }
            : undefined
        }
        fixes = applyFixes(
          result.issues,
          (issue) => documentOf(issue)?.file,
          (issue) => documentOf(issue)?.text ?? "",
          library
            ? "the file changed since it was collected; collect again"
            : "the file changed while it was checked; check again",
        )
        const fixed = new Set(fixes.fixed)
        result = {
          ...result,
          issues: result.issues.filter((issue) => !fixed.has(issue)),
        }
      }
      // Files fixed against a collected library differ from its snapshot,
      // and its prepared embeds, until the next collection.
      const recollect = !!library && !!fixes?.files.length
      const recollectLine =
        "cudoc check --fix: the fixed files differ from the collected library; collect again before building"
      // GitHub annotations keep stdout to themselves.
      if (fixes && format === "github")
        io.error(
          [
            formatFixes(fixes, roots),
            ...(recollect ? [recollectLine] : []),
          ].join("\n"),
        )
      io.out(
        format === "json"
          ? JSON.stringify(
              fixes
                ? {
                    ...result,
                    fixed: fixes.fixed,
                    notFixed: fixes.skipped,
                    recollect,
                  }
                : result,
              null,
              2,
            )
          : format === "github"
            ? formatGithubAnnotations(result, roots)
            : [
                // Without a rule that reads source text, `--source` reads
                // nothing, and a clean report would say more than it knows.
                ...(flags.has("--source") && !hasSourceChecks(checkOptions)
                  ? [
                      "cudoc check --source: check sets no content rule and no source rule, so nothing was checked",
                    ]
                  : []),
                ...(fixes ? [formatFixes(fixes, roots)] : []),
                formatCheckResult(result),
                ...(recollect ? [recollectLine] : []),
              ].join("\n"),
      )
      const blocking = result.issues.filter(
        (issue) => issue.severity === "error" || flags.has("--strict"),
      )
      return blocking.length ? 1 : 0
    }
    // The check's options do not change what is collected, so they stay out
    // of the library's configuration, as `cudoc lsp` leaves them out too.
    const { check: _check, ...collectConfig } = config
    if (command === "dev") {
      let previousIssues: ReferenceIssue[] | undefined
      return await runDev(collectConfig, rest, {
        onPass: ({ documentCount, compiled, reused, elapsed }) =>
          io.out(
            `cudoc dev: ${documentCount} documents, ${compiled.length} compiled, ${reused} reused, ${elapsed} ms`,
          ),
        onError: (error) => io.error(error),
        ...(flags.has("--restart")
          ? {
              restart: true,
              onRestart: () =>
                io.out(`cudoc dev: restarting ${rest.join(" ")}`),
            }
          : {}),
        ...(flags.has("--check")
          ? {
              check: {
                options: withCommandCache(
                  config.check ?? {},
                  collectConfig.outDir ?? ".cudoc/documents",
                ),
                // Collection failed: the rules that read source still ran
                // over the files, so a broken document does not hide them.
                onSourceResult: (result) =>
                  io.out(
                    `cudoc dev check: collection failed; source rules only\n${formatCheckResult(result)}`,
                  ),
                onResult: (result) => {
                  if (!previousIssues) {
                    previousIssues = result.issues
                    io.out(`cudoc dev check:\n${formatCheckResult(result)}`)
                    return
                  }
                  // Count identical issues, rather than using a set, so that
                  // repeated findings at the same location remain visible.
                  const counts = (issues: ReferenceIssue[]) => {
                    const found = new Map<string, number>()
                    for (const issue of issues) {
                      const key = JSON.stringify(issue)
                      found.set(key, (found.get(key) ?? 0) + 1)
                    }
                    return found
                  }
                  const prior = counts(previousIssues)
                  const added = result.issues.filter((issue) => {
                    const key = JSON.stringify(issue)
                    const count = prior.get(key) ?? 0
                    if (!count) return true
                    prior.set(key, count - 1)
                    return false
                  })
                  const resolved = [...prior.values()].reduce(
                    (a, b) => a + b,
                    0,
                  )
                  previousIssues = result.issues
                  const errors = result.issues.filter(
                    (issue) => issue.severity === "error",
                  ).length
                  const warnings = result.issues.length - errors
                  const summary = `cudoc dev check: ${added.length} new, ${resolved} resolved; errors: ${errors}, warnings: ${warnings}`
                  io.out(
                    added.length
                      ? `${summary}\n${formatCheckResult({ ...result, issues: added })}`
                      : summary,
                  )
                },
              },
            }
          : {}),
      })
    }
    if (flags.has("--watch")) {
      // The first pass starts from whatever the output directory holds, and
      // every pass reports what it compiled; a failed pass is a message and
      // the last good output stays in place.
      const watcher = watchDocuments(collectConfig, {
        onPass: ({
          documentCount,
          compiled,
          reused,
          blocks,
          reusedBlocks,
          outDir,
          elapsed,
        }) =>
          io.out(
            JSON.stringify({
              documentCount,
              compiled,
              reused,
              blocks,
              reusedBlocks,
              outDir,
              elapsed,
            }),
          ),
        onError: (error) => io.error(error),
      })
      const stop = () => {
        watcher.close()
        process.exit(0)
      }
      process.on("SIGINT", stop)
      process.on("SIGTERM", stop)
      await watcher.ready
      return 0
    }
    const { documentCount, outDir } = await collectDocuments(collectConfig)
    io.out(JSON.stringify({ documentCount, outDir }))
    return 0
  } catch (error) {
    io.error(error)
    return 1
  }
}

/** `cudoc init [--host <host>] [--agents [file]] [--dry-run] [--yes]`, in the working directory. */
async function runInit(
  args: string[],
  rest: string[],
  io: CommandOutput,
  cwd: string,
): Promise<number> {
  const hostIndex = args.indexOf("--host")
  const host = hostIndex === -1 ? undefined : args[hostIndex + 1]
  // `--agents` names its file, or takes AGENTS.md when a flag or nothing follows.
  const agentsIndex = args.indexOf("--agents")
  const agentsValue = agentsIndex === -1 ? undefined : args[agentsIndex + 1]
  const agentsNamed = agentsValue !== undefined && !agentsValue.startsWith("--")
  const options =
    agentsIndex === -1
      ? {}
      : { agents: agentsNamed ? agentsValue : "AGENTS.md" }
  const known = new Set(["--host", "--agents", "--dry-run", "--yes"])
  const value = (index: number) =>
    (hostIndex !== -1 && index === hostIndex + 1) ||
    (agentsNamed && index === agentsIndex + 1)
  if (
    rest.length ||
    (hostIndex !== -1 && (!host || host.startsWith("--"))) ||
    args.filter((arg) => arg === "--agents" || arg === "--host").length >
      new Set(args.filter((arg) => arg === "--agents" || arg === "--host"))
        .size ||
    args.some((arg, index) => !known.has(arg) && !value(index))
  )
    throw new Error(USAGE)
  const plan = planInit(cwd, host, options)
  const conflict = plan.scripts.some((s) => s.action === "conflict")
  // A plan with a conflict writes nothing, and one with nothing to change
  // has nothing to ask about.
  if (args.includes("--dry-run") || conflict || !changesSomething(plan)) {
    io.out(describePlan(plan, false))
    if (conflict && !args.includes("--dry-run"))
      io.error(
        new Error(
          "cudoc: init wrote nothing; set the scripts marked above up by hand, or rename them and run it again",
        ),
      )
    return conflict ? 1 : 0
  }
  if (!args.includes("--yes")) {
    if (!io.confirm)
      throw new Error(
        "cudoc: init writes the files and package.json scripts it lists; pass --yes to let it, or --dry-run to see what it would do",
      )
    io.out(describePlan(plan, false))
    // Declining leaves the site as it was, as a conflict does, and fails the
    // same way, so a script that runs init and then the site stops here.
    if (!(await io.confirm("\nWrite these changes? [y/N] ")))
      throw new Error(
        "cudoc: init wrote nothing; run it again and answer y to write the changes above",
      )
    applyInit(cwd, plan)
    io.out("cudoc init: wrote the changes above")
    return 0
  }
  applyInit(cwd, plan)
  io.out(describePlan(plan, true))
  return 0
}
