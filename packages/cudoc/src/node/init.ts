/**
 * `cudoc init`: sets an existing site up for cudoc. It finds the host from the
 * site's `package.json`, says what to install, writes the files its host guide
 * adds that the site does not have yet (`cudoc.config.mjs`, a shared
 * `markdown.mjs`, an example document pair when it can assign a location) and the
 * package scripts, and prints the code the host's own configuration needs
 * instead of editing those files. Not a package entry point; `command.ts`
 * runs it.
 */

import fs from "node:fs"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import * as guide from "./init-templates.js"
import { contained } from "./storage.js"

export type InitHost =
  "next" | "nextra" | "docusaurus" | "vitepress" | "eleventy" | "starlight"

export const INIT_HOSTS: readonly InitHost[] = [
  "next",
  "nextra",
  "docusaurus",
  "vitepress",
  "eleventy",
  "starlight",
]

/** The documentation site, where every guide is a page. */
const SITE = "https://cudoment.github.io/cudoc"

/** The guide a host's reader follows, on the documentation site. */
export const guideUrl = (host: InitHost) => `${SITE}/docs/${host}.html`

/** The guide to exporting a folder of Markdown with no site generator. */
export const EXPORT_QUICKSTART_URL = `${SITE}/docs/export-quickstart.html`

/** The instructions a coding agent follows to fix references. */
export const AGENT_GUIDE_URL = `${SITE}/docs/check.html#for-coding-agents`
export type PackageManager = "npm" | "pnpm" | "yarn" | "bun"

/** One package script and what `init` does with it. */
export type ScriptChange = {
  name: string
  value: string
  /**
   * `add` a missing one, `change` a starter value, `keep` an exact match,
   * `conflict` to stop all writes, or `manual` to show the guide's example
   * in `value` and leave the script as it is.
   */
  action: "add" | "change" | "keep" | "conflict" | "manual"
  before?: string
}

/** A file init writes when the site does not have it. */
export type InitFile = {
  file: string
  content: string
  /**
   * `create` it, `keep` the site's own, `append` to the site's own, or
   * `print` it for the reader to add, with `reason` saying why init does not.
   */
  action: "create" | "keep" | "append" | "print"
  /** The agent instructions `--agents` asked for, rather than a guide's file. */
  agents?: boolean
  reason?: string
  /** For a kept or appended file, its text when planned; a change before writing stops `applyInit`. */
  current?: string
  /** A file shown without assigning it a destination. */
  unplaced?: true
}

/** Code for a file of the host's own, printed for the reader. */
export type HostFile = {
  file: string
  content: string
  /** `merge` into the file, add at the `top`, write a `new` file, or `adapt` an example. */
  placement: "merge" | "top" | "new" | "adapt"
  /** The site's file as planning read it, when the plan depends on it; `null` when it did not exist. */
  current?: string | null
  /** Configuration paths found during planning; a change stops `applyInit`. */
  candidates?: string[]
}

export type InitPlan = {
  host: InitHost
  /** The original inputs, including an omitted host for automatic detection. */
  options: InitOptions & { host?: string }
  packageManager: PackageManager
  /** The packages the site does not depend on yet, as they are installed. */
  install: string[]
  /** The command that installs them, or nothing when every one is there. */
  installCommand?: string
  /** The `overrides` the guide pins, merged by the reader before installing again. */
  overrides?: Record<string, string>
  /**
   * Where pnpm reads the pins: `pnpm-workspace.yaml` from pnpm 11, which
   * ignores the `pnpm` field of package.json, and on a pnpm site that names
   * no version; package.json before.
   */
  pinsIn?: "package.json" | "pnpm-workspace.yaml"
  /** The files init writes when they are missing, the example documents last. */
  files: InitFile[]
  /** Resolved paths for package.json and the files with assigned locations. */
  locations: Map<string, string>
  scripts: ScriptChange[]
  /** The Next.js dependency range used to select the development and build commands. */
  nextRange?: string
  /** Why the examples and any requested agent instructions require manual placement. */
  automaticIssue?: string
  /** Other host files whose contents establish the publishing paths. */
  checkedConfigFiles?: HostFile[]
  /** The host configuration as the guide shows it, for the reader to merge. */
  hostFiles: HostFile[]
  /** Where the example page opens once the site runs. */
  firstPage?: {
    script: string
    url: string
    /** The example sentence, while both examples hold init's templates. */
    sentence?: string
    source: string
    /** Whether the server reloads collected content without a restart. */
    refresh: boolean
    /** Whether `cudoc dev --restart` restarts the server to show a change. */
    restart?: boolean
  }
  /** What the reader still does by hand, one line each. */
  notes: string[]
}

/** The sentence the example section holds, which the embedding page shows. */
export const EXAMPLE_SENTENCE = "Requests are limited to ten per second."

const example = (frontMatter: boolean) => {
  const head = (title: string) =>
    frontMatter ? `---\ntitle: ${title}\n---\n\n` : `# ${title}\n\n`
  return {
    reference: `${head("Reference")}## Limits\n\n${EXAMPLE_SENTENCE}\n`,
    index: `${head("Welcome")}The limits below come from the reference, where they are written once.\n\n\`\`\`cudoc-embed\nsources: [reference.md#limits]\n\`\`\`\n`,
  }
}

/** The folder reserved for the examples inside the collection root. */
const EXAMPLE_FOLDER = "cudoc-example"

type Manifest = {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  scripts?: Record<string, string>
  packageManager?: string
  type?: string
}

const readManifest = (cwd: string): Manifest => {
  const file = path.join(cwd, "package.json")
  if (!fs.existsSync(file))
    throw new Error(
      `cudoc: no package.json in ${cwd}; run cudoc init in the site's folder, or start without a site generator: ${EXPORT_QUICKSTART_URL}`,
    )
  return parseManifest(fs.readFileSync(file, "utf8").replace(/^﻿/, ""))
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

function parseManifest(text: string): Manifest {
  const manifest: unknown = JSON.parse(text)
  if (!isObject(manifest))
    throw new Error("cudoc: package.json must contain a JSON object")
  for (const field of ["scripts", "dependencies", "devDependencies"]) {
    const value = manifest[field]
    if (value === undefined) continue
    if (!isObject(value))
      throw new Error(
        `cudoc: package.json field "${field}" must be a JSON object`,
      )
    for (const [name, entry] of Object.entries(value))
      if (typeof entry !== "string")
        throw new Error(
          `cudoc: package.json field "${field}.${name}" must be a string`,
        )
  }
  for (const field of ["packageManager", "type"])
    if (manifest[field] !== undefined && typeof manifest[field] !== "string")
      throw new Error(`cudoc: package.json field "${field}" must be a string`)
  return manifest as Manifest
}

/** The host a site's dependencies name, the most specific first. */
export function detectHost(manifest: Manifest): InitHost | undefined {
  const has = (name: string) =>
    Boolean(manifest.dependencies?.[name] ?? manifest.devDependencies?.[name])
  if (has("@astrojs/starlight")) return "starlight"
  if (has("nextra")) return "nextra"
  if (has("@docusaurus/core")) return "docusaurus"
  if (has("vitepress")) return "vitepress"
  if (has("@11ty/eleventy")) return "eleventy"
  if (has("next")) return "next"
  return undefined
}

/** The package manager a site's `packageManager` field or lock file names. */
export function detectPackageManager(
  cwd: string,
  manifest: Manifest,
): PackageManager {
  const named = manifest.packageManager?.split("@")[0]
  if (
    named === "pnpm" ||
    named === "yarn" ||
    named === "npm" ||
    named === "bun"
  )
    return named
  const has = (file: string) => fs.existsSync(path.join(cwd, file))
  if (has("pnpm-lock.yaml")) return "pnpm"
  if (has("yarn.lock")) return "yarn"
  if (has("bun.lock") || has("bun.lockb")) return "bun"
  return "npm"
}

/** Where a pnpm site's pins go, by the pnpm version it names. */
const pnpmPinsIn = (
  manifest: Manifest,
): "package.json" | "pnpm-workspace.yaml" => {
  const major = Number(
    manifest.packageManager?.match(/^pnpm@(\d+)\./)?.[1] ?? Number.NaN,
  )
  return major < 11 ? "package.json" : "pnpm-workspace.yaml"
}

// Every manager is given `run`: Yarn Classic runs its own `yarn check`, an
// integrity check, before a package script of that name.
const runScript = (manager: PackageManager, name: string) =>
  `${manager} run ${name}`

const COLLECT = "cudoc collect --config cudoc.config.mjs"
const CHECK = "cudoc check --config cudoc.config.mjs"

type StarterScript = {
  name: string
  /** Absent when the starter leaves this name available for init. */
  starter?: string
  command: string
  webpackCommand?: string
}

// VitePress 1.6.4, `vitepress init` with ./docs and package scripts enabled
// (demos/vitepress/README.md and tests/scripts/dev-consumers.mjs).
const VITEPRESS_SCRIPTS = {
  "docs:dev": "vitepress dev docs",
  "docs:build": "vitepress build docs",
  "docs:preview": "vitepress preview docs",
}

/**
 * `vitepress init` prefills its prompt with `./` and drops one, so `./docs`
 * typed after it stays `./docs` in the scripts.
 */
const isVitePressScript = (written: string | undefined, value: string) =>
  written === value || written === value.replace(/ docs$/, " ./docs")

// tests/scripts/dev-consumers.mjs and init.test.ts hold the starters pinned in demos/*/README.md.
const STARTER_SCRIPTS: Record<
  InitHost,
  { dev: StarterScript; build: StarterScript }
> = {
  next: {
    dev: { name: "dev", starter: "next dev", command: "next dev" },
    build: { name: "build", starter: "next build", command: "next build" },
  },
  docusaurus: {
    dev: {
      name: "start",
      starter: "docusaurus start",
      command: "docusaurus start",
    },
    build: {
      name: "build",
      starter: "docusaurus build",
      command: "docusaurus build",
    },
  },
  nextra: {
    dev: {
      name: "dev",
      starter: "next --turbopack",
      command: "next dev",
      webpackCommand: "next dev --webpack",
    },
    build: {
      name: "build",
      starter: "next build",
      command: "next build",
      webpackCommand: "next build --webpack",
    },
  },
  vitepress: {
    dev: { name: "dev", command: VITEPRESS_SCRIPTS["docs:dev"] },
    build: { name: "build", command: VITEPRESS_SCRIPTS["docs:build"] },
  },
  eleventy: {
    dev: { name: "dev", command: "eleventy --serve" },
    build: {
      name: "build",
      starter: "npx @11ty/eleventy",
      command: "eleventy",
    },
  },
  starlight: {
    dev: { name: "dev", starter: "astro dev", command: "astro dev" },
    build: { name: "build", starter: "astro build", command: "astro build" },
  },
}

function starterChange(
  { name, starter }: StarterScript,
  value: string,
  before: string | undefined,
  printOnly: boolean,
  forceManual = false,
): ScriptChange {
  if (!forceManual && before === value) return { name, value, action: "keep" }
  if (!forceManual && !printOnly && before === starter)
    return before === undefined
      ? { name, value, action: "add" }
      : { name, value, action: "change", before }
  return {
    name,
    value,
    action: "manual",
    ...(before === undefined ? {} : { before }),
  }
}

function nextDependency(manifest: Manifest): string | undefined {
  const range = manifest.dependencies?.next ?? manifest.devDependencies?.next
  return typeof range === "string" ? range : undefined
}

/** Exact releases and the starter's caret or tilde ranges stay in one major. */
function nextMajor(range: string | undefined): number | undefined {
  const version =
    /^[~^]?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/.exec(
      range ?? "",
    )?.[1]
  const numbers = version?.split(".").map(Number)
  return numbers?.every(Number.isSafeInteger) ? numbers[0] : undefined
}

/** The first of `names` the site has, or the guide's name. */
const existing = (cwd: string, names: string[], fallback: string) =>
  names.find((name) => fs.existsSync(path.join(cwd, name))) ?? fallback

function readExistingText(file: string): string | null | undefined {
  try {
    const entry = fs.statSync(file, { throwIfNoEntry: false })
    if (entry === undefined) return null
    if (entry.isFile()) return fs.readFileSync(file, "utf8")
  } catch {
    return undefined
  }
}

/** Find possible configs for manual guidance. Verify only recorded filenames. */
function hostConfig(
  cwd: string,
  recorded: string[],
  fallback: string,
  template: string | ((file: string) => string),
  alternateStems: string[] = [],
): { config: HostFile; nameIssue?: string } {
  const candidates: string[] = []
  let nameIssue: string | undefined
  for (const stem of [
    fallback.slice(0, fallback.lastIndexOf(".")),
    ...alternateStems,
  ]) {
    const dir = path.posix.dirname(stem)
    const prefix = `${path.posix.basename(stem)}.`
    const issue = pathIssue(cwd, dir, "directory")
    if (issue !== undefined) {
      nameIssue ??= issue
      continue
    }
    try {
      for (const name of directoryNames(cwd, dir))
        if (name.toLowerCase().startsWith(prefix))
          candidates.push(path.posix.join(dir, name))
    } catch {
      nameIssue ??= `init cannot list configuration files in ${dir}`
    }
  }
  candidates.sort()
  const file = candidates.length === 1 ? candidates[0]! : fallback
  if (candidates.length > 1)
    nameIssue ??= `multiple configuration files exist (${candidates.join(", ")}); confirm which file your site uses before merging`
  else if (candidates.length === 1 && !recorded.includes(file))
    nameIssue ??= `${file} is not a recorded starter filename; confirm your site's configuration before merging`
  const fileIssue = pathIssue(cwd, file, "file")
  nameIssue ??= fileIssue
  const current =
    fileIssue === undefined ? readExistingText(path.join(cwd, file)) : undefined
  const content = typeof template === "string" ? template : template(file)
  const placement = nameIssue === undefined ? "merge" : "adapt"
  return {
    config: { file, content, placement, current, candidates },
    nameIssue,
  }
}

function publishingPathIssue(
  config: HostFile,
  confirmed: boolean,
): string | undefined {
  if (!confirmed)
    return `init cannot confirm the publishing paths from ${config.file}`
}

/** What `init` does for one host, in the words of its guide. */
type HostSetup = {
  /** The packages the guide's first step installs. */
  packages: string[]
  overrides?: Record<string, string>
  /** The files the guide adds, written when missing; `cudoc.config.mjs` first. */
  files: { file: string; content: string }[]
  /** The documents folder the configuration collects. */
  sourceRoot: string
  hostFiles: HostFile[]
  /**
   * Whether `cudoc dev` runs the development server: the host shows a
   * collection without a restart. Otherwise the script collects first, or,
   * with `restart`, `cudoc dev --restart` starts the host again after each
   * collection.
   */
  refresh: boolean
  /** The host reads the collection only at start: `cudoc dev` restarts it. */
  restart?: boolean
  /** Why the host's document paths must be set by hand. */
  pathsUnknown?: string
  /** Why init cannot verify the host's configuration. */
  hostConfigIssue?: string
  checkedConfigFiles?: HostFile[]
  /** Example documents carry a `title` in front matter instead of a `#` heading. */
  frontMatter: boolean
  /** The address the example's `index.md` is served at, when init can assign one. */
  page?: (folder: string) => string | undefined
  port: number
  notes: string[]
}

const servedAt = (prefix: string, folder: string, slash: boolean) => {
  const parts = [prefix.replace(/\/$/, ""), folder].filter(Boolean)
  const url = `${parts.join("/")}`.replace(/^(?!\/)/, "/")
  return slash && !url.endsWith("/") ? `${url}/` : url
}

/**
 * The App Router folder as Next.js finds it: `app` before `src/app`, and a
 * new one beside the `pages` folder, since Next.js refuses the two apart.
 */
function nextAppDir(cwd: string): "app" | "src/app" {
  const has = (dir: string) => fs.existsSync(path.join(cwd, dir))
  if (has("app")) return "app"
  if (has("src/app")) return "src/app"
  return !has("pages") && has("src/pages") ? "src/app" : "app"
}

const nextLayout = (cwd: string, app: string) => {
  const layouts = ["tsx", "jsx", "ts", "js"].map(
    (ext) => `${app}/layout.${ext}`,
  )
  return existing(cwd, layouts, `${app}/layout.jsx`)
}

/** The App Router wrapper init prints for the selected Markdown pair. */
function nextExamplePage(cwd: string, folder: string): HostFile | undefined {
  const app = nextAppDir(cwd)
  const layout = nextLayout(cwd, app)
  if (pathIssue(cwd, layout, "file") || !fs.existsSync(path.join(cwd, layout)))
    return undefined
  const up = app === "src/app" ? "../../../" : "../../"
  return {
    file: `${app}/${EXAMPLE_FOLDER}/page.jsx`,
    content: `import Page from "${up}${folder}/index.md"\n\nexport default Page\n`,
    placement: "new",
  }
}

/** A missing directory has no entries. Other read failures are significant. */
function directoryNames(cwd: string, dir: string): string[] {
  try {
    return fs.readdirSync(path.join(cwd, dir))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return []
    throw error
  }
}

/**
 * The note for a CommonJS `next.config.js`, which cannot take the module
 * code printed for it.
 */
function cjsNextNote(file: string, manifest: Manifest): string[] {
  return file === "next.config.js" && manifest.type !== "module"
    ? [
        "next.config.js is CommonJS in this package: rename it next.config.mjs and write its module.exports as export default before merging the code below.",
      ]
    : []
}

const IGNORE_NOTE =
  "Add .cudoc/, the collected library, to .gitignore; every collection rewrites it."

/** The command that adds `spec` as a dev dependency with `manager`. */
const devInstall = (manager: PackageManager, spec: string): string =>
  manager === "npm"
    ? `npm install --save-dev ${spec}`
    : `${manager} add ${manager === "bun" ? "-d" : "-D"} ${spec}`

function setupFor(
  host: InitHost,
  cwd: string,
  manifest: Manifest,
  manager: PackageManager,
): HostSetup {
  switch (host) {
    case "next": {
      const app = nextAppDir(cwd)
      const hasComponents = ["", "src"].some((dir) =>
        [
          "mdx-components.tsx",
          "mdx-components.ts",
          "mdx-components.jsx",
          "mdx-components.js",
        ].some((file) => fs.existsSync(path.join(cwd, dir, file))),
      )
      const { config, nameIssue } = hostConfig(
        cwd,
        Object.keys(guide.NEXT_STARTER_CONFIGS),
        "next.config.mjs",
        guide.NEXT_HOST_CONFIG,
      )
      const defaultApp =
        config.file === "next.config.ts" &&
        (config.current === guide.NEXT_APP_STARTER_CONFIG ||
          config.current === guide.NEXT_APP_STARTER_MERGE)
      if (defaultApp) config.content = guide.NEXT_APP_STARTER_MERGE
      return {
        packages: [
          "@cudoment/cudoc",
          "cudoc-remark",
          "remark-gfm",
          "@next/mdx",
          "@mdx-js/loader",
          "@mdx-js/react",
        ],
        files: [{ file: "cudoc.config.mjs", content: guide.NEXT_CONFIG }],
        sourceRoot: "docs",
        hostConfigIssue:
          nameIssue ??
          publishingPathIssue(
            config,
            defaultApp ||
              config.current === config.content ||
              guide.NEXT_STARTER_CONFIGS[config.file] === config.current,
          ),
        hostFiles: [config],
        refresh: true,
        frontMatter: false,
        port: 3000,
        notes: [
          IGNORE_NOTE,
          ...cjsNextNote(config.file, manifest),
          `Import "@cudoment/cudoc/styles.css" once, from ${nextLayout(cwd, app)}.`,
          ...(hasComponents
            ? []
            : [
                "Add mdx-components.jsx, which Next.js requires for MDX: export function useMDXComponents(components) { return { ...components } }",
              ]),
        ],
      }
    }
    case "docusaurus": {
      const { config, nameIssue } = hostConfig(
        cwd,
        guide.DOCUSAURUS_STARTER_FILES,
        "docusaurus.config.mjs",
        guide.DOCUSAURUS_HOST_CONFIG,
      )
      // `future: { v4: true }`, which today's starter sets, turns every MDX 1
      // compatibility option off, and collection has to compile alike.
      const compatibility =
        nameIssue !== undefined || config.current === undefined
          ? "manual"
          : guide.docusaurusCompatibility(config.file, config.current)
      const MDX1 =
        "mdx1Compat: { comments: true, admonitions: true, headingIds: true },"
      return {
        packages: ["@cudoment/cudoc", "cudoc-remark", "cudoc-docusaurus"],
        overrides: {
          "postcss-selector-parser": "7.1.8",
          "serialize-javascript": "7.1.3",
          tinypool: "2.2.0",
          uuid: "11.1.1",
        },
        files: [
          {
            file: "cudoc.config.mjs",
            content:
              compatibility === "v4"
                ? guide.DOCUSAURUS_CONFIG.replace(
                    MDX1,
                    MDX1.replaceAll("true", "false"),
                  )
                : guide.DOCUSAURUS_CONFIG,
          },
        ],
        sourceRoot: "docs",
        hostConfigIssue:
          nameIssue ??
          publishingPathIssue(
            config,
            config.current !== null && compatibility !== "manual",
          ),
        hostFiles: [
          config,
          {
            file: "src/css/custom.css",
            content: guide.DOCUSAURUS_CSS,
            placement: "top",
          },
        ],
        refresh: true,
        frontMatter: false,
        page: (folder) => servedAt("/docs", folder, true),
        port: 3000,
        notes: [
          IGNORE_NOTE,
          ...(compatibility === "v4"
            ? [
                `${config.file} disables MDX 1 compatibility through future.v4. The template also disables the three markdownConfig.mdx1Compat options. If you change those options in a kept cudoc.config.mjs to match, update its compilerId.`,
              ]
            : []),
          ...(compatibility === "manual"
            ? [
                `cudoc init could not follow ${config.file} to its future.v4 and markdown.mdx1Compat settings: match markdownConfig.mdx1Compat in cudoc.config.mjs to what they make Docusaurus use.`,
              ]
            : []),
        ],
      }
    }
    case "nextra": {
      // Nextra's `examples/docs` starter keeps its pages in `src/content`
      // and serves them under /docs.
      const { config: host, nameIssue } = hostConfig(
        cwd,
        ["next.config.mjs"],
        "next.config.mjs",
        guide.NEXTRA_HOST_CONFIG,
      )
      const docsConfig =
        host.current === guide.NEXTRA_DOCS_HOST_CONFIG ||
        host.current === guide.NEXTRA_DOCS_STARTER_MERGE ||
        guide.NEXTRA_STARTER_CONFIGS.includes(host.current ?? "")
      const starter =
        !fs.existsSync(path.join(cwd, "content")) &&
        (docsConfig || fs.existsSync(path.join(cwd, "src/content")))
      const root = starter ? "src/content" : "content"
      const app = nextAppDir(cwd)
      const config = starter
        ? guide.NEXTRA_CONFIG.replace(
            'sourceRoot: "content",',
            'sourceRoot: "src/content",\n  routeBase: "/docs",',
          )
        : guide.NEXTRA_CONFIG
      if (starter) host.content = guide.NEXTRA_DOCS_HOST_CONFIG
      return {
        packages: ["@cudoment/cudoc", "cudoc-remark", "cudoc-nextra"],
        overrides: { "@xmldom/xmldom": "0.9.12", postcss: "8.5.28" },
        files: [{ file: "cudoc.config.mjs", content: config }],
        sourceRoot: root,
        hostConfigIssue:
          nameIssue ??
          publishingPathIssue(
            host,
            starter ? docsConfig : host.current === host.content,
          ),
        hostFiles: [
          host,
          {
            file: existing(
              cwd,
              [`${app}/layout.tsx`, `${app}/layout.jsx`, `${app}/layout.js`],
              `${app}/layout.jsx`,
            ),
            content: guide.NEXTRA_LAYOUT,
            placement: "top",
          },
        ],
        refresh: true,
        frontMatter: false,
        page: (folder) => {
          const prefix = starter ? "docs" : ""
          const route = path.posix.join(app, prefix, "[[...mdxPath]]")
          const page = ["tsx", "jsx", "ts", "js"].some((ext) => {
            const file = `${route}/page.${ext}`
            return (
              pathIssue(cwd, file, "file") === undefined &&
              fs.existsSync(path.join(cwd, file))
            )
          })
          if (page) return servedAt(prefix, folder, false)
        },
        port: 3000,
        notes: [
          IGNORE_NOTE,
          ...cjsNextNote(host.file, manifest),
          // twoslash 0.3.10 and later take TypeScript 7 as a peer, and
          // Nextra 4.6 does not build with it (shuding/nextra#5046).
          ...(manifest.dependencies?.typescript ||
          manifest.devDependencies?.typescript
            ? []
            : [
                `Nextra 4.6 does not build with TypeScript 7, which the package manager installs for twoslash when the site names none: run ${devInstall(manager, "typescript@6")} (shuding/nextra#5046).`,
              ]),
          ...(starter
            ? [
                `A page that shows an image by a relative path out of ${root} fails cudoc check as missing-asset; copy the image into public/ and link it from the site root.`,
              ]
            : []),
        ],
      }
    }
    case "vitepress": {
      const { config, nameIssue } = hostConfig(
        cwd,
        ["js", "mjs", "ts", "mts"].map(
          (ext) => `docs/.vitepress/config.${ext}`,
        ),
        "docs/.vitepress/config.mjs",
        (file) =>
          guide.VITEPRESS_HOST_CONFIG.replace(
            '"../../markdown.mjs"',
            JSON.stringify(
              path.posix.relative(path.posix.dirname(file), "markdown.mjs"),
            ),
          ),
        ["docs/.vitepress/config/index"],
      )
      const otherScripts = Object.entries(VITEPRESS_SCRIPTS).filter(
        ([name, value]) => !isVitePressScript(manifest.scripts?.[name], value),
      )
      const pathsUnknown = otherScripts.length
        ? `docs:dev, docs:build and docs:preview must match the VitePress starter's values for docs, and ${otherScripts
            .map(([name, value]) => {
              const written = manifest.scripts?.[name]
              return `${name} is ${written === undefined ? "missing" : JSON.stringify(written)} instead of ${JSON.stringify(value)}`
            })
            .join(", ")}`
        : (nameIssue ??
          (!guide.isVitePressStarterConfig(config.current ?? "", config.content)
            ? `init cannot confirm the document folder from ${config.file}`
            : undefined))
      return {
        packages: ["@cudoment/cudoc", "cudoc-vitepress"],
        files: [
          { file: "cudoc.config.mjs", content: guide.VITEPRESS_CONFIG },
          { file: "markdown.mjs", content: guide.VITEPRESS_MARKDOWN },
        ],
        sourceRoot: "docs",
        hostFiles: [
          config,
          ...(() => {
            const theme = [
              "docs/.vitepress/theme/index.ts",
              "docs/.vitepress/theme/index.js",
            ].find((file) => fs.existsSync(path.join(cwd, file)))
            return theme
              ? [
                  {
                    file: theme,
                    content: 'import "@cudoment/cudoc/styles.css"\n',
                    placement: "top" as const,
                  },
                ]
              : [
                  {
                    file: "docs/.vitepress/theme/index.js",
                    content: guide.VITEPRESS_THEME,
                    placement: "new" as const,
                  },
                ]
          })(),
        ],
        refresh: false,
        restart: true,
        frontMatter: false,
        pathsUnknown,
        page: (folder) => servedAt("", folder, true),
        port: 5173,
        notes: [
          IGNORE_NOTE,
          ...(pathsUnknown === undefined
            ? ["Run the site with dev and build to collect the documents."]
            : [
                `Set up VitePress's paths by hand: ${pathsUnknown}. Adjust the files and scripts shown here to your site's root as the guide shows.`,
              ]),
          "Restart the dev server after collecting again: VitePress keeps the library it loaded at start.",
        ],
      }
    }
    case "eleventy": {
      const { config, nameIssue } = hostConfig(
        cwd,
        ["eleventy.config.js"],
        "eleventy.config.mjs",
        // A CommonJS file cannot hold import statements.
        (file) =>
          file.endsWith(".cjs") ||
          (file.endsWith(".js") && manifest.type !== "module")
            ? guide.ELEVENTY_HOST_CONFIG_CJS
            : guide.ELEVENTY_HOST_CONFIG,
        [".eleventy"],
      )
      const starterMerge =
        nameIssue === undefined &&
        manifest.type === "module" &&
        config.file === "eleventy.config.js"
          ? guide.eleventyStarterMerge(config.current)
          : undefined
      const confirmed =
        starterMerge !== undefined || config.current === config.content
      if (starterMerge !== undefined) config.content = starterMerge
      const sourceRoot = starterMerge === undefined ? "docs" : "content"
      return {
        packages: [
          "@cudoment/cudoc",
          "cudoc-eleventy",
          "markdown-it-attrs",
          "markdown-it-anchor",
          "markdown-it-container",
        ],
        files: [
          {
            file: "cudoc.config.mjs",
            content:
              starterMerge === undefined
                ? guide.ELEVENTY_CONFIG
                : guide.ELEVENTY_STARTER_CONFIG,
          },
          { file: "markdown.mjs", content: guide.ELEVENTY_MARKDOWN },
        ],
        sourceRoot,
        hostConfigIssue:
          nameIssue ??
          (confirmed
            ? undefined
            : `init cannot confirm the publishing paths from ${config.file}; Eleventy can publish Markdown from the site's top-level folder`),
        hostFiles: [config],
        refresh: false,
        restart: true,
        frontMatter: false,
        page: (folder) => servedAt("", folder, true),
        port: 8080,
        notes: [
          IGNORE_NOTE,
          ...(manifest.scripts?.start !== undefined
            ? ["Run the site with dev to collect the documents."]
            : []),
          "Eleventy reads the documents folder the configuration above names as dir.input; keep the two the same.",
          'In your layout\'s <head>, link the stylesheet the configuration copies: <link rel="stylesheet" href="/cudoc.css">.',
          "Restart the dev server after collecting again: the renderer keeps the library it loaded at start.",
        ],
      }
    }
    case "starlight": {
      const { config, nameIssue } = hostConfig(
        cwd,
        ["astro.config.mjs"],
        "astro.config.mjs",
        guide.STARLIGHT_HOST_CONFIG,
      )
      const { config: content, nameIssue: loaderNameIssue } = hostConfig(
        cwd,
        ["src/content.config.ts"],
        "src/content.config.ts",
        guide.STARLIGHT_CONTENT_CONFIG,
      )
      const loaderIssue =
        loaderNameIssue ??
        publishingPathIssue(
          content,
          content.current === content.content ||
            content.current === guide.STARLIGHT_STARTER_CONTENT_CONFIG,
        )
      return {
        packages: [
          "@cudoment/cudoc",
          "cudoc-starlight",
          "@astrojs/markdown-remark",
        ],
        files: [
          { file: "cudoc.config.mjs", content: guide.STARLIGHT_CONFIG },
          { file: "src/styles/tables.css", content: guide.STARLIGHT_TABLES },
        ],
        sourceRoot: "src/content/docs",
        hostConfigIssue:
          nameIssue ??
          publishingPathIssue(
            config,
            config.current === config.content ||
              config.current === guide.STARLIGHT_STARTER_MERGE ||
              guide.STARLIGHT_STARTER_CONFIGS.includes(config.current ?? ""),
          ) ??
          loaderIssue,
        checkedConfigFiles: [content],
        hostFiles: [config],
        refresh: true,
        frontMatter: true,
        page: (folder) => servedAt("", folder, true),
        port: 4321,
        notes: [
          IGNORE_NOTE,
          ...(manifest.scripts?.start !== undefined
            ? ["Run the site with dev to collect the documents."]
            : []),
        ],
      }
    }
  }
}

/** What `cudoc init` was asked for beyond the host's setup. */
export type InitOptions = {
  /** The file, relative to the site, that gets the coding agent instructions. */
  agents?: string
}

/**
 * What `cudoc init` would do in `cwd`, without writing anything. `host`
 * overrides the one the dependencies name.
 */
export function planInit(
  cwd: string,
  host?: string,
  options: InitOptions = {},
): InitPlan {
  const manifest = readManifest(cwd)
  if (host !== undefined && !INIT_HOSTS.includes(host as InitHost))
    throw new Error(
      `cudoc: unknown host ${host}; use one of ${INIT_HOSTS.join(", ")}`,
    )
  const found = (host as InitHost | undefined) ?? detectHost(manifest)
  if (!found)
    throw new Error(
      `cudoc: no supported host in package.json; give --host with one of ${INIT_HOSTS.join(", ")}, or start without a site generator: ${EXPORT_QUICKSTART_URL}`,
    )
  const manager = detectPackageManager(cwd, manifest)
  const setup = setupFor(found, cwd, manifest, manager)
  const dependencies = {
    ...manifest.devDependencies,
    ...manifest.dependencies,
  }
  // `@next/mdx` has to match Next.js, so an exact Next.js version is kept.
  const nextRange = nextDependency(manifest)
  const nextVersion = nextRange?.match(/^\d+\.\d+\.\d+$/)?.[0]
  const install = setup.packages
    .filter((name) => !dependencies[name])
    .map((name) =>
      name === "@next/mdx" && nextVersion ? `${name}@${nextVersion}` : name,
    )
  const verb = manager === "npm" ? "install" : "add"

  const files: InitFile[] = setup.files.map(({ file, content }) => {
    const current = readExistingText(path.join(cwd, file))
    if (current === undefined)
      return {
        file,
        content,
        action: "print",
        reason: `init cannot read ${file}`,
      }
    if (current !== null) return { file, content, action: "keep", current }
    return setup.pathsUnknown
      ? { file, content, action: "print", reason: setup.pathsUnknown }
      : { file, content, action: "create" }
  })

  const scripts = manifest.scripts ?? {}
  const printOnly = setup.pathsUnknown !== undefined
  const changes: ScriptChange[] = Object.entries({
    collect: COLLECT,
    check: CHECK,
  }).map(([name, value]) =>
    scripts[name] === undefined
      ? { name, value, action: printOnly ? "manual" : "add" }
      : scripts[name] === value
        ? { name, value, action: "keep" }
        : { name, value, action: "conflict", before: scripts[name] },
  )
  const { dev, build } = STARTER_SCRIPTS[found]
  const usesNext = found === "next" || found === "nextra"
  const major = usesNext ? nextMajor(nextRange) : undefined
  const manualNext = usesNext && major === undefined
  const webpack = found === "nextra" && major !== undefined && major >= 16
  const command = (row: StarterScript) =>
    (webpack && row.webpackCommand) || row.command
  const collect = runScript(manager, "collect")
  const devValue = setup.refresh
    ? `cudoc dev --config cudoc.config.mjs -- ${command(dev)}`
    : setup.restart
      ? `cudoc dev --config cudoc.config.mjs --restart -- ${command(dev)}`
      : `${collect} && ${command(dev)}`
  const buildValue = `${collect} && ${runScript(manager, "check")} && ${command(build)}`
  const devChange = starterChange(
    dev,
    devValue,
    scripts[dev.name],
    printOnly,
    manualNext,
  )
  changes.push(
    devChange,
    starterChange(build, buildValue, scripts.build, printOnly, manualNext),
  )
  if (found === "vitepress" && !printOnly) {
    // These scripts establish the paths the plan uses.
    for (const [name, value] of Object.entries(VITEPRESS_SCRIPTS))
      changes.push({ name, value: scripts[name] ?? value, action: "keep" })
  }

  const agentName = agentFileName(cwd, options.agents ?? "AGENTS.md")
  const requested = options.agents !== undefined
  // The instruction file joins the gate only when the reader asked for it.
  const automatic = automaticExamples(
    cwd,
    found,
    setup,
    files,
    changes,
    requested ? agentName : undefined,
  )
  const hostFiles = [...setup.hostFiles]
  if (automatic.page) hostFiles.push(automatic.page)

  if (requested) {
    files.push(
      automatic.issue === undefined
        ? agentFile(cwd, agentName, manager, [
            "package.json",
            ...files.map((file) => file.file),
            ...automatic.files.map((file) => file.file),
            ...[...hostFiles, ...(setup.checkedConfigFiles ?? [])].flatMap(
              (file) => [file.file, ...(file.candidates ?? [])],
            ),
          ])
        : {
            file: agentName,
            content: guide.agentInstructions(manager),
            agents: true,
            action: "print",
            unplaced: true,
          },
    )
  }
  files.push(...automatic.files)

  const siteRoot = fs.realpathSync.native(cwd)
  const locations = new Map<string, string>()
  for (const file of [
    "package.json",
    ...files.filter((file) => file.action !== "print").map((file) => file.file),
  ]) {
    const location = siteFileLocation(cwd, siteRoot, file)
    if (location === undefined)
      throw new Error(
        `cudoc: ${file} does not resolve to a file inside the site's folder`,
      )
    locations.set(file, location)
  }

  const firstPage =
    automatic.issue === undefined
      ? {
          script: dev.name,
          url: `http://localhost:${setup.port}${automatic.route}`,
          // Only the original pair demonstrates the first embed as described.
          ...(automatic.templates ? { sentence: EXAMPLE_SENTENCE } : {}),
          refresh: setup.refresh,
          ...(setup.restart ? { restart: true } : {}),
          source: automatic.files[0]!.file,
        }
      : undefined
  // Without the flag, the suggestion takes the same path and name checks
  // that would hold the default file back from the automatic writes.
  const defaultAgentIssue = requested
    ? undefined
    : agentFileIssue(cwd, agentName)
  const notes = [
    ...setup.notes,
    ...(automatic.issue === undefined
      ? []
      : [
          `Init cannot place the examples: ${automatic.issue}. Put the two example documents shown below together under the actual collection source, where they leave existing pages intact.`,
          ...(found === "next"
            ? [
                "Add a page at an unused App Router route and import the example index.md there.",
              ]
            : []),
        ]),
    ...(manualNext
      ? [
          `Confirm the installed Next.js version before updating dev and build. For Next.js 15, use next dev and next build (webpack by default). For Next.js 16, use ${found === "nextra" ? "next dev --webpack and next build --webpack for Nextra" : "next dev and next build (Turbopack by default)"}.`,
        ]
      : webpack
        ? [
            "On Next.js 16, use --webpack in both Nextra scripts as shown. Turbopack cannot carry Nextra's plugins.",
          ]
        : []),
    automatic.issue !== undefined
      ? `For a coding agent, add the reference-checking instructions by hand to a Markdown file outside the folders your site collects, publishes or replaces: ${AGENT_GUIDE_URL}`
      : requested
        ? `A coding agent finds the steps that fix references in ${agentName}, explained at ${AGENT_GUIDE_URL}`
        : defaultAgentIssue === undefined
          ? `A coding agent that edits the documents fixes their references with these steps: ${AGENT_GUIDE_URL}; cudoc init --agents writes them into ${agentName}.`
          : `A coding agent that edits the documents fixes their references with these steps: ${AGENT_GUIDE_URL}. Init cannot write them into ${agentName} (${defaultAgentIssue}); add them by hand, or name another top-level Markdown file with cudoc init --agents <file>.`,
    `The rest of the setup is in the guide: ${guideUrl(found)}`,
  ]

  return {
    host: found,
    options: { host, agents: options.agents },
    packageManager: manager,
    install,
    ...(install.length
      ? { installCommand: `${manager} ${verb} ${install.join(" ")}` }
      : {}),
    ...(setup.overrides ? { overrides: setup.overrides } : {}),
    ...(setup.overrides && manager === "pnpm"
      ? { pinsIn: pnpmPinsIn(manifest) }
      : {}),
    files,
    locations,
    scripts: changes,
    ...(major === undefined || nextRange === undefined ? {} : { nextRange }),
    automaticIssue: automatic.issue,
    checkedConfigFiles: setup.checkedConfigFiles,
    hostFiles,
    ...(firstPage ? { firstPage } : {}),
    notes,
  }
}

function examples(
  folder: string,
  pages: { reference: string; index: string },
  action: InitFile["action"],
): InitFile[] {
  return [
    { file: path.posix.join(folder, "reference.md"), content: pages.reference },
    { file: path.posix.join(folder, "index.md"), content: pages.index },
  ].map((file) => ({ ...file, action }))
}

/** Resolves a file destination, including one that has yet to be created. */
function siteFileLocation(
  cwd: string,
  siteRoot: string,
  file: string,
): string | undefined {
  const location = realLocation(cwd, file)
  if (
    location === undefined ||
    (fs.existsSync(location) && !fs.statSync(location).isFile())
  )
    return undefined
  if (location !== siteRoot && contained(siteRoot, location)) return location
}

/**
 * Where `file` lands once its links are followed: the real path of the nearest
 * part of it that exists, with the parts still to be created appended.
 * A dangling or cyclic link leaves the location unconfirmed.
 */
function realLocation(cwd: string, file: string): string | undefined {
  let existing = path.resolve(cwd, file)
  const rest: string[] = []
  while (!fs.existsSync(existing)) {
    // existsSync follows links. A broken link is an entry, not a missing
    // path component that init can create.
    try {
      if (fs.lstatSync(existing, { throwIfNoEntry: false })?.isSymbolicLink())
        return undefined
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === "ELOOP" || code === "ENOTDIR") return undefined
      throw error
    }
    rest.unshift(path.basename(existing))
    existing = path.dirname(existing)
  }
  if (rest.length && !fs.statSync(existing).isDirectory()) return undefined
  return path.join(fs.realpathSync.native(existing), ...rest)
}

/**
 * Check every existing component without following links. A missing component
 * means its descendants do not exist yet. Errors leave the path unconfirmed.
 */
function pathIssue(
  cwd: string,
  file: string,
  kind: "directory" | "file",
): string | undefined {
  const target = path.resolve(cwd, file)
  const root = path.parse(target).root
  const parts = target.slice(root.length).split(path.sep)
  let current = root
  try {
    for (const [index, part] of parts.entries()) {
      current = path.join(current, part)
      const entry = fs.lstatSync(current, { throwIfNoEntry: false })
      if (entry === undefined) return undefined
      const name = path.relative(cwd, current)
      const label = name && !name.startsWith("..") ? name : current
      if (entry.isSymbolicLink()) return `symbolic link at ${label}`
      const expected = index < parts.length - 1 ? "directory" : kind
      if (!(expected === "directory" ? entry.isDirectory() : entry.isFile()))
        return `expected a ${expected} at ${label}`
    }
  } catch {
    return `init cannot inspect ${file}`
  }
}

type ExamplePlacement =
  | { issue: string; files: InitFile[]; page?: undefined }
  | {
      issue?: undefined
      files: InitFile[]
      route: string
      page?: HostFile
      /** Whether both examples are new or still hold init's templates. */
      templates: boolean
    }

/**
 * Chooses an example placement from the site's current setup. The setup
 * files must match their templates, since collection and the build read
 * them. The example folder and file names decide placement. The text only
 * decides whether init describes how the first embed works.
 * `agentName` is the instruction file `--agents` asked for, checked with them.
 */
function automaticExamples(
  cwd: string,
  host: InitHost,
  setup: HostSetup,
  initFiles: InitFile[],
  scripts: ScriptChange[],
  agentName: string | undefined,
): ExamplePlacement {
  const pages = example(setup.frontMatter)
  const manual = (issue: string): ExamplePlacement => ({
    issue,
    files: examples("", pages, "print").map((file) => ({
      ...file,
      unplaced: true,
    })),
  })
  const hostIssue = setup.pathsUnknown ?? setup.hostConfigIssue
  if (hostIssue !== undefined) return manual(hostIssue)
  const blockedFile = initFiles.find(
    ({ action, current, content }) =>
      action !== "create" && (action !== "keep" || current !== content),
  )
  if (blockedFile)
    return manual(
      blockedFile.reason ??
        `${blockedFile.file} differs from the template for this site`,
    )
  for (const { file } of initFiles) {
    const issue = pathIssue(cwd, file, "file")
    if (issue !== undefined) return manual(issue)
  }
  const blockedScript = scripts.find(
    ({ action }) => action === "manual" || action === "conflict",
  )
  if (blockedScript)
    return manual(`the ${blockedScript.name} script needs manual setup`)

  const agentIssue =
    agentName === undefined ? undefined : agentFileIssue(cwd, agentName)
  if (agentIssue !== undefined) return manual(agentIssue)

  const source = setup.sourceRoot
  const from = path.resolve(cwd, source).toLowerCase()
  const to = path.resolve(cwd, guide.OUT_DIR).toLowerCase()
  for (const file of [source, guide.OUT_DIR]) {
    const issue = pathIssue(cwd, file, "directory")
    if (issue !== undefined) return manual(issue)
  }
  if (contained(from, to) || contained(to, from))
    return manual(
      `${source} and ${guide.OUT_DIR} overlap; use separate collection and output folders`,
    )

  try {
    const folder = path.posix.join(source, EXAMPLE_FOLDER)
    const wrapperDir =
      host === "next" ? `${nextAppDir(cwd)}/${EXAMPLE_FOLDER}` : undefined
    const nestedIssue = pathIssue(cwd, folder, "directory")
    if (nestedIssue !== undefined) return manual(nestedIssue)
    // These two exact directories need their contents checked for ownership.
    const scanIssue = siteExampleIssue(cwd, [folder, wrapperDir])
    if (scanIssue !== undefined) return manual(scanIssue)

    const pair = examples(folder, pages, "create").map((file): InitFile => {
      const issue = pathIssue(cwd, file.file, "file")
      if (issue !== undefined) throw new Error(issue)
      const current = readExistingText(path.join(cwd, file.file))
      if (current === undefined)
        throw new Error(`init cannot read ${file.file}`)
      return current === null ? file : { ...file, current, action: "keep" }
    })
    if (
      fs.existsSync(path.join(cwd, folder)) &&
      (!pair.every((file) => file.action === "keep") ||
        exampleAliases(cwd, folder, host))
    )
      return manual(`${folder} already uses the example name`)
    const templates = pair.every(
      (file) => file.action === "create" || file.current === file.content,
    )

    if (wrapperDir !== undefined) {
      const wrapper = nextExamplePage(cwd, folder)
      if (wrapper === undefined)
        return manual("init cannot confirm the example page route")
      const entries = directoryNames(cwd, wrapperDir)
      const ownPage =
        entries.length === 1 &&
        entries[0] === "page.jsx" &&
        pathIssue(cwd, wrapper.file, "file") === undefined &&
        readExistingText(path.join(cwd, wrapper.file)) === wrapper.content
      if (fs.existsSync(path.join(cwd, wrapperDir)) && !ownPage)
        return manual(`${wrapperDir} already uses the example name`)
      return {
        files: pair,
        route: `/${EXAMPLE_FOLDER}`,
        page: ownPage ? undefined : wrapper,
        templates,
      }
    }
    const route = setup.page?.(EXAMPLE_FOLDER)
    if (route === undefined)
      return manual("init cannot confirm the example page route")
    return { files: pair, route, templates }
  } catch (error) {
    return manual((error as Error).message)
  }
}

const EXAMPLE_SCAN_LIMIT = 10_000
const EXAMPLE_SCAN_OUTPUTS = new Set([
  guide.OUT_DIR,
  ".next",
  "build",
  "dist",
  "_site",
  ".docusaurus",
  "docs/.vitepress/dist",
  "docs/.vitepress/cache",
  ".astro",
])

/** Compare entry names without resolving host routes or following links. */
const exampleName = (name: string) => {
  const stem = name
    .toLowerCase()
    .replace(/[\[\]()]/g, "")
    .replace(/^\d+[-_.]+/, "")
  return stem
    .slice(0, stem.length - path.extname(stem).length)
    .replace(/[\s_.]+/g, "-")
}

function siteExampleIssue(
  cwd: string,
  possibleExampleDirs: (string | undefined)[],
) {
  const folders = [""]
  let count = 0
  while (folders.length) {
    const folder = folders.pop()!
    const directory = fs.opendirSync(path.join(cwd, folder))
    try {
      for (
        let entry = directory.readSync();
        entry !== null;
        entry = directory.readSync()
      ) {
        if (++count > EXAMPLE_SCAN_LIMIT)
          return `init cannot check example names beyond ${EXAMPLE_SCAN_LIMIT} site entries`
        const file = path.posix.join(folder, entry.name)
        if (
          entry.isDirectory() &&
          (entry.name === ".git" ||
            entry.name === "node_modules" ||
            EXAMPLE_SCAN_OUTPUTS.has(file))
        )
          continue
        if (
          exampleName(entry.name) === EXAMPLE_FOLDER &&
          !(entry.isDirectory() && possibleExampleDirs.includes(file))
        )
          return `${file} already uses the example name`
        if (entry.isDirectory()) folders.push(file)
      }
    } finally {
      directory.closeSync()
    }
  }
}

function exampleAliases(cwd: string, folder: string, host: InitHost) {
  const page =
    host === "eleventy"
      ? /^(index|reference)\.(mdx?|liquid|njk|html|11ty\.js)$/i
      : /^(index|reference)\.mdx?$/i
  return fs
    .readdirSync(path.join(cwd, folder), { withFileTypes: true })
    .some((entry) => {
      const { name } = entry
      if (page.test(name)) return name !== "index.md" && name !== "reference.md"
      // The two reference paths coincide only with directory URLs.
      if (host === "vitepress" || name.toLowerCase() !== "reference")
        return false
      if (entry.isSymbolicLink()) return true
      return (
        entry.isDirectory() &&
        directoryNames(cwd, path.posix.join(folder, name)).some(
          (file) => /^index\./i.test(file) && page.test(file),
        )
      )
    })
}

function agentFileName(cwd: string, file: string): string {
  const target = path.resolve(cwd, file)
  if (path.dirname(target) !== path.resolve(cwd))
    throw new Error(
      `cudoc: --agents requires a Markdown file directly in the site's top-level folder; ${file} is not there`,
    )
  if (!/\.md$/i.test(target))
    throw new Error(
      `cudoc: --agents names ${file}, which is not a Markdown file; name one such as AGENTS.md`,
    )
  return path.basename(target)
}

/** Why init cannot write the instructions to `name` along with the examples. */
function agentFileIssue(cwd: string, name: string): string | undefined {
  if (exampleName(name) === EXAMPLE_FOLDER)
    return `${name} would use the example name`
  return pathIssue(cwd, name, "file")
}

/**
 * Whether `file` is, through a link, the same file as one of `others`, existing
 * or still to be written, or the folder of one, or in one. Names are compared without case, as a
 * case-insensitive file system holds docs/INDEX.md and docs/index.md as one.
 */
function sharesFile(cwd: string, location: string, others: string[]): boolean {
  const real = location.toLowerCase()
  return others.some((other) => {
    const at = realLocation(cwd, other)?.toLowerCase()
    // One needed as the other's folder clashes as well.
    return (
      at !== undefined &&
      (at === real ||
        at.startsWith(real + path.sep) ||
        real.startsWith(at + path.sep))
    )
  })
}

/**
 * Whether a Markdown file has `heading` as a heading of its own, outside
 * code fences, and whether it ends inside a fence never closed.
 */
function headingScan(
  text: string,
  heading: string,
): { found: boolean; open: boolean } {
  let fence: string | undefined
  for (const line of text.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence === undefined) {
      if (marker) fence = marker
      // Up to three spaces before it, and closing hashes after it.
      else if (
        line
          .replace(/^ {0,3}/, "")
          .replace(/\s+#+\s*$/, "")
          .trimEnd() === heading
      )
        return { found: true, open: false }
    } else if (
      marker &&
      marker[0] === fence[0] &&
      marker.length >= fence.length &&
      line.trim() === marker
    )
      fence = undefined
  }
  return { found: false, open: fence !== undefined }
}

/**
 * The agent instructions for `file`: a new file, an addition at the end of
 * one without them, or the file kept when it already has their heading. The
 * file is Markdown at the site's top level and separate from its setup files.
 */
function agentFile(
  cwd: string,
  file: string,
  manager: PackageManager,
  taken: string[],
): InitFile {
  const target = path.resolve(cwd, file)
  if (sharesFile(cwd, path.join(fs.realpathSync.native(cwd), file), taken))
    throw new Error(
      `cudoc: --agents names ${file}, which leads to a file cudoc init writes or the host reads; name another file`,
    )
  const content = guide.agentInstructions(manager)
  if (!fs.existsSync(target))
    return { file, content, action: "create", agents: true }
  const current = fs.readFileSync(target, "utf8")
  const { found, open } = headingScan(current, guide.AGENT_HEADING)
  // Text added after an open fence would land inside it, and the next run
  // would not see the heading there either.
  if (!found && open)
    throw new Error(
      `cudoc: ${file} ends inside a code fence that is never closed; close it and run cudoc init again`,
    )
  return {
    file,
    content,
    action: found ? "keep" : "append",
    current,
    agents: true,
  }
}

/** A file's text with the agent instructions after it, in its line endings. */
const appended = (current: string, content: string) => {
  const eol = current.includes("\r\n") ? "\r\n" : "\n"
  const end = current === "" || current.endsWith("\n") ? "" : eol
  return `${current}${end}${current === "" ? "" : eol}${content.replace(/\n/g, eol)}`
}

/** Whether applying the plan would write anything. */
export const changesSomething = (plan: InitPlan): boolean =>
  plan.files.some(
    (file) => file.action === "create" || file.action === "append",
  ) || plan.scripts.some((s) => s.action === "add" || s.action === "change")

const PLACEMENT = {
  adapt: "configuration example, adapt it to your site",
  merge: "merge into the file, keeping the site's other settings",
  top: "add at the top of the file",
  new: "a new file",
} as const

/** The plan as `cudoc init` prints it. */
export function describePlan(plan: InitPlan, written: boolean): string {
  const will = (done: string, todo: string) => (written ? done : todo)
  const lines: string[] = [
    `cudoc init: ${plan.host} site, ${plan.packageManager}`,
    "",
    plan.installCommand
      ? `Install:\n  ${plan.installCommand}`
      : "Install: every package is already a dependency",
  ]
  if (plan.overrides && plan.pinsIn === "pnpm-workspace.yaml") {
    // pnpm 11 and later read their settings from this file alone.
    lines.push(
      "",
      "Merge these into the overrides of pnpm-workspace.yaml, then install again:",
      "  overrides:",
      ...Object.entries(plan.overrides).map(
        ([name, version]) =>
          `    ${JSON.stringify(name)}: ${JSON.stringify(version)}`,
      ),
      "  pnpm 10 and earlier read them from pnpm.overrides in package.json instead.",
    )
  } else if (plan.overrides) {
    // Each package manager reads its pins from its own field.
    const [field, pins] =
      plan.packageManager === "pnpm"
        ? ["pnpm.overrides", { pnpm: { overrides: plan.overrides } }]
        : plan.packageManager === "yarn"
          ? ["resolutions", { resolutions: plan.overrides }]
          : ["overrides", { overrides: plan.overrides }]
    lines.push(
      "",
      `Merge these into the ${field} of package.json, then install again:`,
      ...JSON.stringify(pins, null, 2)
        .split("\n")
        .map((line) => `  ${line}`),
    )
  }
  lines.push("", "Files:")
  for (const file of plan.files.filter((file) => !file.unplaced))
    lines.push(
      file.action === "create"
        ? `  ${will("Wrote", "Will write")} ${file.file}${file.agents ? ", the coding agent instructions" : ""}`
        : file.action === "append"
          ? `  ${will("Added", "Will add")} the coding agent instructions at the end of ${file.file}`
          : file.action === "keep"
            ? file.agents
              ? `  Kept ${file.file}, which has the coding agent instructions`
              : `  Kept ${file.file}, which exists; compare it with the guide's`
            : `  Add ${file.file} yourself, shown below: ${file.reason}`,
    )
  lines.push("", "Scripts in package.json:")
  for (const change of plan.scripts)
    lines.push(
      change.action === "conflict"
        ? `  ${change.name}: left as "${change.before}"; cudoc expects "${change.value}"`
        : change.action === "manual"
          ? `  ${change.name}: ${change.before === undefined ? "missing" : `left as "${change.before}"`}; set it up as the guide shows, for example "${change.value}"`
          : change.action === "keep"
            ? `  ${change.name}: kept "${change.value}"`
            : `  ${change.name}: ${will(change.action === "add" ? "added" : "changed to", change.action === "add" ? "will add" : "will change to")} "${change.value}"`,
    )
  lines.push("", "Still to do:", ...plan.notes.map((note) => `  - ${note}`))
  if (plan.firstPage) {
    const { script, url, sentence, source, refresh, restart } = plan.firstPage
    const command = runScript(plan.packageManager, script)
    const run = plan.hostFiles.length
      ? "With the host files shown below in place, run"
      : "Run"
    lines.push(
      "",
      sentence === undefined
        ? "Open the example page:"
        : "Check the first embed:",
      `  ${run} "${command}" and open ${url}.`,
    )
    if (sentence === undefined) {
      const index = path.posix.join(path.posix.dirname(source), "index.md")
      lines.push(`  Example files: ${index} and ${source}.`)
    } else {
      const result = refresh
        ? "The same page shows the change."
        : restart
          ? "The server restarts after each collection; reload the page to see the change."
          : `Run "${command}" again to see the change.`
      lines.push(
        `  It shows "${sentence}". To update it, change that sentence in ${source}. ${result}`,
      )
    }
  }
  for (const file of plan.files.filter((file) => file.action === "print"))
    lines.push(
      "",
      `--- ${file.file}${file.unplaced ? "" : ` (${PLACEMENT.new})`} ---`,
      file.content.trimEnd(),
    )
  for (const file of plan.hostFiles)
    lines.push(
      "",
      `--- ${file.file} (${PLACEMENT[file.placement]}) ---`,
      file.content.trimEnd(),
    )
  return lines.join("\n")
}

/**
 * Writes what the plan creates or changes: the missing files and the
 * scripts. A script whose name cudoc needs but holds another command is a
 * conflict, and nothing is written while one remains.
 */
export function applyInit(cwd: string, plan: InitPlan): void {
  const conflicts = plan.scripts.filter((s) => s.action === "conflict")
  if (conflicts.length)
    throw new Error(
      `cudoc: package.json already has ${conflicts.map((s) => `"${s.name}": "${s.before}"`).join(", ")}, which cudoc init does not change; set ${conflicts.length === 1 ? "it" : "them"} up by hand as the guide shows, or rename ${conflicts.length === 1 ? "it" : "them"} and run cudoc init again`,
    )
  const changed =
    "cudoc: the site changed after cudoc init planned its changes; run cudoc init again"
  let current: InitPlan
  try {
    current = planInit(cwd, plan.options.host, plan.options)
  } catch (cause) {
    throw new Error(changed, { cause })
  }
  if (!isDeepStrictEqual(current, plan)) throw new Error(changed)

  const siteRoot = fs.realpathSync.native(cwd)
  const checkLocation = (file: string) => {
    if (siteFileLocation(cwd, siteRoot, file) !== plan.locations.get(file))
      throw new Error(changed)
  }
  // A write that fails, say on a file the reader cannot write, undoes the
  // ones before it, so the site is left as it was rather than half set up.
  const undo: (() => void)[] = []
  // What a finished run lets go: the originals kept for undoing.
  const done: (() => void)[] = []
  try {
    for (const file of plan.files.filter((file) => file.action === "create")) {
      const target = plan.locations.get(file.file)!
      checkLocation(file.file)
      const first = fs.mkdirSync(path.dirname(target), { recursive: true })
      if (first !== undefined) {
        // The folders it made, outermost first, so undoing removes the
        // innermost first.
        const made: string[] = []
        for (
          let dir = path.dirname(target);
          dir.length >= first.length;
          dir = path.dirname(dir)
        )
          made.unshift(dir)
        for (const dir of made) undo.push(() => fs.rmdirSync(dir))
      }
      // Undone from the moment it exists, so a write cut short goes too.
      checkLocation(file.file)
      const descriptor = fs.openSync(target, "wx")
      undo.push(() => fs.unlinkSync(target))
      try {
        fs.writeFileSync(descriptor, file.content)
      } finally {
        fs.closeSync(descriptor)
      }
    }
    for (const file of plan.files.filter((file) => file.action === "append")) {
      const target = plan.locations.get(file.file)!
      const { restore, release } = replaceWhole(
        target,
        appended(file.current!, file.content),
        () => checkLocation(file.file),
      )
      undo.push(restore)
      done.push(release)
    }
    const scripts = writeScripts(plan, () => checkLocation("package.json"))
    if (scripts) {
      undo.push(scripts.restore)
      done.push(scripts.release)
    }
  } catch (error) {
    for (const step of undo.reverse())
      try {
        step()
      } catch {
        // What cannot be undone stays; the error below still reports why.
      }
    throw error
  }
  // Every write went through, so the originals kept for undoing go. One that
  // cannot be removed is left beside its file rather than undoing the run.
  for (const step of done)
    try {
      step()
    } catch {
      // A leftover copy of the original changes nothing the site reads.
    }
}

/** Writes the package scripts the plan adds or changes into package.json. */
function writeScripts(
  plan: InitPlan,
  checkLocation: () => void,
): ReturnType<typeof replaceWhole> | undefined {
  const changed = plan.scripts.filter(
    (s) => s.action === "add" || s.action === "change",
  )
  if (!changed.length) return undefined
  const file = plan.locations.get("package.json")!
  checkLocation()
  const read = fs.readFileSync(file, "utf8")
  // The file keeps its byte order mark, line endings and indentation.
  const bom = read.startsWith("﻿") ? "﻿" : ""
  const text = read.slice(bom.length)
  const eol = text.includes("\r\n") ? "\r\n" : "\n"
  const manifest = parseManifest(text)
  manifest.scripts = {
    ...manifest.scripts,
    ...Object.fromEntries(changed.map((s) => [s.name, s.value])),
  }
  const indent = /^\{\r?\n([ \t]+)"/.exec(text)?.[1] ?? "  "
  return replaceWhole(
    file,
    `${bom}${JSON.stringify(manifest, null, indent).replace(/\n/g, eol)}${eol}`,
    checkLocation,
  )
}

/**
 * Writes `text` over the resolved file in one step: a full copy
 * beside it takes its place, so a write cut short leaves the file as it was.
 * A link stays a link, and the file keeps its mode. Returns how to put the
 * original back, by a rename that needs no room on the disk, and how to let
 * it go once every write has gone through.
 */
function replaceWhole(
  real: string,
  text: string,
  checkLocation: () => void,
): { restore: () => void; release: () => void } {
  const beside = (role: string) =>
    path.join(
      path.dirname(real),
      `.${path.basename(real)}.cudoc-${role}-${process.pid}-${Math.random().toString(36).slice(2)}`,
    )
  // Only what this run made is ever removed.
  const temporary = beside("new")
  let made = false
  try {
    fs.writeFileSync(temporary, "", {
      flag: "wx",
      mode: fs.statSync(real).mode,
    })
    made = true
    fs.writeFileSync(temporary, text)
    // A new file takes the umask; the original's mode, group write included,
    // is put back before it takes the original's place.
    fs.chmodSync(temporary, fs.statSync(real).mode & 0o7777)
  } catch (error) {
    if (made) fs.rmSync(temporary, { force: true })
    throw error
  }
  const original = beside("old")
  try {
    // A file system without hard links keeps a copy instead.
    try {
      fs.linkSync(real, original)
    } catch {
      fs.copyFileSync(real, original, fs.constants.COPYFILE_EXCL)
    }
  } catch (error) {
    fs.rmSync(temporary, { force: true })
    throw error
  }
  try {
    checkLocation()
    fs.renameSync(temporary, real)
  } catch (error) {
    fs.rmSync(temporary, { force: true })
    fs.rmSync(original, { force: true })
    throw error
  }
  return {
    restore: () => fs.renameSync(original, real),
    release: () => fs.rmSync(original, { force: true }),
  }
}
