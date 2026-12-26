#!/usr/bin/env node
import fs from "node:fs"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { pathToFileURL } from "node:url"
import { parse as parseYaml } from "yaml"
import {
  buildExport,
  type ExportFormat,
  type ExportGranularity,
} from "./export.js"
import { browserInstallCommand } from "./pdf.js"
import { runAnnotationsCommand } from "./annotations/cli.js"
import type { SiteOptions } from "./index.js"
import type { PaperSize } from "./design/page.js"

const USAGE = `Usage: cudoc-export <build|annotations|install-browser>

cudoc-export build [sourceRoot] [--out-dir site] [--config config.mjs|.json|.yml]
  [--mode site|standalone|annotate] [--document id]... [--strict]
  [--missing-targets warn|error]
  [--format html|pdf|docx] [--granularity documents|volume|both]
  [--library directory] [--links relative|host|none]
  [--host-url https://example.com/] [--site-url https://example.com/]
  [--asset-dir directory]
  [--external-path /prefix] [--paper A4|Letter] [--landscape]
  [--theme-switch] [--separator text]

cudoc-export annotations [notes.json|page.annotated.html]... [--token token]...
  [--library directory] [--out report.md] [--json] [--separator text]

cudoc-export install-browser`

/** A command line that cannot be read, as opposed to a build that failed. */
class UsageError extends Error {}

/**
 * An error's message, and that of each cause it does not repeat already. A
 * YAML cause counts its lines from inside the front matter, so its own place
 * is left out beside the file's, which the message names.
 */
const withCauses = (error: Error): string => {
  let text = error.message
  for (let cause = error.cause; cause !== undefined;) {
    const written = cause instanceof Error ? cause.message : String(cause)
    const reason =
      cause instanceof Error && "linePos" in cause
        ? written.replace(/\s*at line \d+, column \d+(?=:)/, "")
        : written
    if (
      ![reason, written].some((said) =>
        text.includes(said.replace(/^cudoc[\w-]*: /, "")),
      )
    )
      text += `\n  caused by: ${reason}`
    cause = cause instanceof Error ? cause.cause : undefined
  }
  return text
}

const VALUE_FLAGS = [
  "--out-dir",
  "--config",
  "--library",
  "--links",
  "--host-url",
  "--site-url",
  "--asset-dir",
  "--external-path",
  "--format",
  "--granularity",
  "--paper",
  "--mode",
  "--document",
  "--missing-targets",
  "--separator",
]
const BOOLEAN_FLAGS = ["--landscape", "--theme-switch", "--strict"]

try {
  const args = process.argv.slice(2)
  if (args[0] === "annotations") {
    const result = runAnnotationsCommand(args.slice(1))
    if (result.exitCode !== 0) console.error(result.output)
    else if (result.outFile)
      console.error(`cudoc-export: wrote ${result.outFile}`)
    else process.stdout.write(result.output)
    process.exitCode = result.exitCode
  } else if (args[0] === "install-browser") {
    const [command, commandArgs] = browserInstallCommand()
    const result = spawnSync(command, commandArgs, { stdio: "inherit" })
    process.exitCode = result.status ?? 1
  } else if (args[0] === "build") {
    const options: Record<string, string> = {}
    const assetDirs: string[] = []
    const externalPaths: string[] = []
    const formats: ExportFormat[] = []
    const documents: string[] = []
    const flags = new Set<string>()
    let sourceRoot: string | undefined
    for (let i = 1; i < args.length; i++) {
      const argument = args[i]!
      if (VALUE_FLAGS.includes(argument)) {
        const next = args[i + 1]
        if (!next || next.startsWith("--"))
          throw new UsageError(`Missing value for ${argument}`)
        i += 1
        // Repeatable flags replace the config's array rather than adding to it.
        if (argument === "--asset-dir") assetDirs.push(next)
        else if (argument === "--external-path") externalPaths.push(next)
        else if (argument === "--format") formats.push(next as ExportFormat)
        else if (argument === "--document") documents.push(next)
        else options[argument] = next
      } else if (argument === "--annotations")
        throw new UsageError(
          "--annotations was replaced by --mode annotate, which writes one page per document carrying the review-note runtime",
        )
      else if (BOOLEAN_FLAGS.includes(argument)) flags.add(argument)
      else if (!argument.startsWith("-") && !sourceRoot) sourceRoot = argument
      else throw new UsageError(`Unknown argument: ${argument}`)
    }
    const configPath = options["--config"]
    const config = configPath
      ? configPath.endsWith(".json")
        ? JSON.parse(fs.readFileSync(configPath, "utf8"))
        : /\.ya?ml$/i.test(configPath)
          ? parseYaml(fs.readFileSync(configPath, "utf8"))
          : (await import(pathToFileURL(path.resolve(configPath)).href)).default
      : {}
    if (typeof config !== "object" || config === null || Array.isArray(config))
      throw new Error(
        `cudoc-export: ${configPath} ${/\.(?:json|ya?ml)$/i.test(configPath!) ? "holds no configuration object" : "has no default export object"}`,
      )
    const page = {
      ...config.page,
      ...(options["--paper"] ? { paper: options["--paper"] as PaperSize } : {}),
      ...(flags.has("--landscape")
        ? { orientation: "landscape" as const }
        : {}),
    }
    const result = await buildExport({
      ...config,
      // A config that lists roots keeps them unless a source root is given
      // on the command line, which then replaces them.
      ...(sourceRoot || !config.roots
        ? {
            sourceRoot: sourceRoot ?? config.sourceRoot ?? "docs",
            roots: undefined,
          }
        : {}),
      outDir: options["--out-dir"] ?? config.outDir ?? "site",
      library: options["--library"] ?? config.library,
      links: (options["--links"] ?? config.links) as SiteOptions["links"],
      hostUrl: options["--host-url"] ?? config.hostUrl,
      siteUrl: options["--site-url"] ?? config.siteUrl,
      assetDirs: assetDirs.length ? assetDirs : config.assetDirs,
      externalPaths: externalPaths.length
        ? externalPaths
        : config.externalPaths,
      formats: formats.length ? formats : config.formats,
      granularity: (options["--granularity"] ??
        config.granularity) as ExportGranularity,
      ...(options["--mode"]
        ? { mode: options["--mode"] as SiteOptions["mode"] }
        : {}),
      ...(documents.length ? { documents } : {}),
      ...(flags.has("--strict") ? { strict: true } : {}),
      ...(options["--missing-targets"]
        ? {
            missingTargets: options[
              "--missing-targets"
            ] as SiteOptions["missingTargets"],
          }
        : {}),
      ...(flags.has("--theme-switch") ? { themeSwitch: true } : {}),
      ...(options["--separator"] ? { separator: options["--separator"] } : {}),
      ...(Object.keys(page).length ? { page } : {}),
    })
    // What a format left out goes to stderr, so a script reading the JSON
    // result on stdout still sees it.
    for (const diagnostic of result.diagnostics)
      console.error(
        `cudoc-export: ${diagnostic.document}: ${diagnostic.message}`,
      )
    for (const dependency of result.dependencies)
      console.error(
        `cudoc-export: ${dependency.document}: needs ${dependency.kind === "remote" ? "a remote resource" : dependency.kind === "file" ? "a file beside it" : "a page beside it"}: ${dependency.url}`,
      )
    console.log(JSON.stringify(result))
  } else throw new UsageError(USAGE)
} catch (error) {
  // cudoc's own errors describe the documents or the configuration, and are
  // printed as they read; anything else is a fault and keeps its stack.
  const own =
    error instanceof Error &&
    (/^cudoc[\w-]*: /.test(error.message) || error instanceof UsageError)
  console.error(own ? withCauses(error) : error)
  process.exitCode = 1
}
