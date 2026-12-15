/**
 * What the guides promise that a file can hold them to. Reads files only.
 *
 * `tests/scripts/guide-consumers.mjs` follows each English host guide in a
 * new project, which needs the registry and minutes; the Korean guides are
 * held to the same steps here instead, block for block, so a fix made in one
 * language cannot leave the other describing a setup that does not build.
 * The supported versions table is held to the example lockfiles, which are
 * the releases continuous integration tests, and to the peer ranges the
 * adapters declare. A host whose later releases are known to break names the
 * releases it supports instead of a range, and is held to naming no range.
 */

import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { unified } from "unified"
import remarkParse from "remark-parse"
import remarkGfm from "remark-gfm"
import type { Root, Table, TableRow } from "mdast"
import { ROOT } from "./hosts.js"
import { readGuide } from "../scripts/guide-steps.mjs"
import {
  DOCUSAURUS_STARTER_CONFIG,
  ELEVENTY_STARTER_CONFIG,
  INIT_EXAMPLE_DIRS,
  NEXT_STARTER_CONFIG,
  mergeNextStarterConfig,
  NEXTRA_STARTER_CONFIG,
  STARLIGHT_STARTER_CONFIG,
  STARLIGHT_STARTER_CONTENT_CONFIG,
  VITEPRESS_STARTER_CONFIG,
} from "../fixtures/init-starters.mjs"
import { DEMOS, isHostDemo } from "../../docs-site/demos.mjs"
import os from "node:os"
import { applyInit, planInit } from "../../packages/cudoc/src/node/init.js"
import {
  NEXT_CONFIG,
  NEXT_HOST_CONFIG,
} from "../../packages/cudoc/src/node/init-templates.js"

type Step = ReturnType<typeof readGuide>[number]

const GUIDES = [
  "next",
  "docusaurus",
  "nextra",
  "vitepress",
  "eleventy",
  "starlight",
] as const

describe("the Korean guides give the steps of the English ones", () => {
  it.each(GUIDES)("docs/%s.ko.md", (guide) => {
    const english = readGuide(path.join(ROOT, `docs/${guide}.md`))
    const korean = readGuide(path.join(ROOT, `docs/${guide}.ko.md`))
    // A guide the check follows has files to write and commands to run.
    expect(english.some((step: Step) => step.kind === "file")).toBe(true)
    expect(korean).toEqual(english)
  })

  it.each([
    ["next", "next-mdx"],
    ["docusaurus", "docusaurus"],
    ["nextra", "nextra"],
    ["vitepress", "vitepress"],
    ["eleventy", "eleventy"],
    ["starlight", "starlight"],
  ])("docs/%s.md pins what examples/%s pins", (guide, example) => {
    // The example is where a pin is shown to build; the guide check
    // compares the audits of both, and this keeps the two lists one.
    const pinned = Object.assign(
      {},
      ...readGuide(path.join(ROOT, `docs/${guide}.md`))
        .filter((step: Step) => step.kind === "overrides")
        .map((step: Step) => step.overrides),
    )
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(ROOT, "examples", example, "package.json"),
        "utf8",
      ),
    ) as { overrides?: Record<string, string> }
    expect(pinned).toEqual(manifest.overrides ?? {})
  })

  it("docs/export-quickstart.ko.md runs the same commands", () => {
    // The two documents are written in each language; the commands are not.
    const commands = (file: string, section: string[]) =>
      readGuide(path.join(ROOT, file), section).filter(
        (step: Step) => step.kind === "command",
      )
    const english = commands("docs/export-quickstart.md", [
      "Start from an empty directory",
      "Add PDF and Word",
      "Export the folder you already have",
    ])
    expect(english.length).toBeGreaterThan(3)
    expect(
      commands("docs/export-quickstart.ko.md", [
        "빈 디렉터리에서 시작하기",
        "PDF와 Word 더하기",
        "이미 있는 폴더 내보내기",
      ]),
    ).toEqual(english)
  })
})

type Manifest = {
  engines?: Record<string, string>
  peerDependencies?: Record<string, string>
}
const read = <T>(file: string): T =>
  JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8")) as T

/** The version an example's lockfile resolved a package to. */
const locked = (example: string, name: string): string => {
  const lock = read<{ packages: Record<string, { version?: string }> }>(
    `examples/${example}/package-lock.json`,
  )
  const version = lock.packages[`node_modules/${name}`]?.version
  if (!version) throw new Error(`examples/${example} does not lock ${name}`)
  return version
}

/**
 * Each table row: the example that tests the host, the packages whose locked
 * versions the "tested" cell names (the host itself first), the adapter
 * whose host peers the "declared" cell names, and whether support runs on
 * through the major release (`open`) or stops at the releases it names.
 */
const ROWS = [
  {
    host: "Next.js",
    example: "next-mdx",
    tested: ["next", "@next/mdx"],
    adapter: "cudoc-remark",
    open: true,
  },
  {
    host: "Docusaurus",
    example: "docusaurus",
    tested: ["@docusaurus/core"],
    adapter: "cudoc-docusaurus",
    open: true,
  },
  {
    host: "Nextra",
    example: "nextra",
    tested: ["nextra", "next"],
    adapter: "cudoc-nextra",
    // Nextra 4.6.1 builds nothing beside a current zod.
    open: false,
  },
  {
    host: "VitePress",
    example: "vitepress",
    tested: ["vitepress"],
    adapter: "cudoc-vitepress",
    open: true,
  },
  {
    host: "Eleventy",
    example: "eleventy",
    tested: ["@11ty/eleventy"],
    adapter: "cudoc-eleventy",
    open: true,
  },
  {
    host: "Starlight",
    example: "starlight",
    tested: ["@astrojs/starlight", "astro"],
    adapter: "cudoc-starlight",
    // Starlight is 0.x: each minor may change what the adapter relies on.
    open: false,
  },
]

/** Peers that are the host or its parser, not React or type packages. */
const hostPeers = (adapter: string): [string, string][] =>
  Object.entries(
    read<Manifest>(`packages/${adapter}/package.json`).peerDependencies ?? {},
  ).filter(([name]) => name !== "react" && !name.startsWith("@types/"))

const text = (node: { value?: string; children?: unknown[] }): string =>
  node.value ??
  (node.children ?? []).map((child) => text(child as typeof node)).join("")

/** The rows of the first table under a `##` heading, as cell text. */
const tableUnder = (file: string, title: string): string[][] => {
  const tree = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .parse(fs.readFileSync(path.join(ROOT, file), "utf8")) as Root
  const start = tree.children.findIndex(
    (node) =>
      node.type === "heading" && node.depth === 2 && text(node) === title,
  )
  expect(start, `${file} has a "${title}" section`).toBeGreaterThan(-1)
  const table = tree.children
    .slice(start + 1)
    .find((node) => node.type === "table") as Table
  return table.children.map((row: TableRow) =>
    row.children.map((cell) => text(cell)),
  )
}

describe.each([
  ["docs/README.md", "Supported versions", "no host peer"],
  ["docs/README.ko.md", "지원 버전", "호스트 피어 없음"],
])("%s", (file, title, none) => {
  const rows = tableUnder(file, title)
  const row = (host: string) => {
    const found = rows.find((cells) => cells[0] === host)
    expect(found, `a ${host} row`).toBeDefined()
    return found!
  }

  it("lists every host once", () => {
    expect(rows.slice(1).map((cells) => cells[0])).toEqual(
      ROWS.map(({ host }) => host),
    )
  })

  it.each(ROWS)(
    "names the $host release the example locks, and support from it on",
    ({ host, example, tested, open }) => {
      const [, testedCell, , supportedCell] = row(host)
      for (const name of tested)
        expect(testedCell).toContain(locked(example, name))
      const [major, minor] = locked(example, tested[0]!).split(".")
      expect(supportedCell).toContain(`${major}.${minor}`)
      if (open) expect(supportedCell).toContain(`${major}.x`)
      else expect(supportedCell).not.toMatch(/\d\.x\b/)
    },
  )

  it.each(ROWS)(
    "gives the peer range $adapter declares for $host",
    ({ host, adapter }) => {
      const declared = row(host)[4]!
      const peers = hostPeers(adapter)
      if (!peers.length) expect(declared.startsWith(none)).toBe(true)
      for (const [name, range] of peers) {
        expect(declared).toContain(name)
        expect(declared).toContain(range)
      }
    },
  )

  it.each(ROWS.filter(({ adapter }) => hostPeers(adapter).length))(
    "declares a $host peer range that starts where support starts",
    ({ host, tested, adapter }) => {
      // A range that starts lower accepts a release nothing tests, and npm
      // installs it without a word.
      const [, , , supportedCell] = row(host)
      const range = Object.fromEntries(hostPeers(adapter))[tested[0]!]
      expect(range, `${adapter} names ${tested[0]} as a peer`).toBeDefined()
      const floor = range!.match(/^\^(\d+)\.(\d+)\.(\d+)$/)
      expect(floor, `${adapter}: ${range}`).not.toBeNull()
      const [, major, minor, patch] = floor!
      expect(supportedCell.split(/\s+/)).toContain(
        patch === "0" ? `${major}.${minor}` : `${major}.${minor}.${patch}`,
      )
    },
  )

  it("names the Node.js version every package requires", () => {
    const source = fs.readFileSync(path.join(ROOT, file), "utf8")
    expect(source).toContain("Node.js 22")
    const packages = fs
      .readdirSync(path.join(ROOT, "packages"))
      .filter((dir) =>
        fs.existsSync(path.join(ROOT, "packages", dir, "package.json")),
      )
    expect(packages.length).toBeGreaterThan(0)
    for (const dir of packages)
      expect(
        read<Manifest>(`packages/${dir}/package.json`).engines?.node,
        dir,
      ).toBe(">=22")
  })
})

/**
 * Where a host's demo is offered, the release it names is the one the
 * example locks, which is what the published demo is built from: the demo
 * table, the guide's opening line and the adapter's package README.
 */
describe.each(ROWS)("the $host demo", ({ host, example, tested, adapter }) => {
  const release = `${host} ${locked(example, tested[0]!)}`
  const guide = { "Next.js": "next" }[host] ?? host.toLowerCase()
  const lineOf = (file: string, start: string) =>
    fs
      .readFileSync(path.join(ROOT, file), "utf8")
      .split("\n")
      .find((line) => line.startsWith(start))

  it.each([
    ["docs/README.md", "Host demos"],
    ["docs/README.ko.md", "호스트별 데모"],
  ])("is listed in %s with that release", (file, title) => {
    const row = tableUnder(file, title).find((cells) =>
      cells[0]!.startsWith(`${host} `),
    )
    expect(row?.[0]).toBe(release)
  })

  it.each([
    [`docs/${guide}.md`, "**See it first:**"],
    [`docs/${guide}.ko.md`, "**먼저 보기:**"],
  ])("is offered by %s with that release", (file, start) => {
    expect(lineOf(file, start), file).toContain(release)
  })

  it("is named in the package README with that release", () => {
    const readme = fs.readFileSync(
      path.join(ROOT, `packages/${adapter}/README.md`),
      "utf8",
    )
    expect(readme).toContain(`Tested with ${release}`)
    expect(readme).toContain(`as ${release} renders them`)
  })

  // A host with a demo under demos/ is offered at that demo's home page,
  // where its feature tour starts. A host without one has no such case,
  // rather than a skipped one, which `CUDOC_STRICT` would fail.
  const hostDemo = DEMOS.find((demo) => isHostDemo(demo) && demo.name === guide)
  if (hostDemo)
    it("is linked at its demo's home page", () => {
      const home = `https://cudoment.github.io/cudoc/demos/${guide}/`
      const links = (file: string) =>
        [
          ...fs
            .readFileSync(path.join(ROOT, file), "utf8")
            .matchAll(
              /https:\/\/cudoment\.github\.io\/cudoc\/demos\/[^\s)"'>]+/g,
            ),
        ].map(([url]) => url)
      for (const file of [
        "README.md",
        "README.ko.md",
        "docs/README.md",
        "docs/README.ko.md",
        `docs/${guide}.md`,
        `docs/${guide}.ko.md`,
        `packages/${adapter}/README.md`,
      ])
        expect(
          links(file).filter((url) => url.includes(`/demos/${guide}/`)),
          file,
        ).toEqual([home])
    })
})

describe("cudoc init", () => {
  // A host guide's steps and what `cudoc init` writes and prints are one
  // setup, so a reader who runs init and one who follows the guide end with
  // the same files. Each guide is read for the last version of each file it
  // shows, the install line of its first step, its pins and its scripts.
  // The inputs init reads from the starters in tests/scripts/dev-consumers.mjs.
  const STARTERS: Record<
    string,
    {
      dependencies: Record<string, string>
      type?: "module"
      scripts?: Record<string, string>
      keptScripts: Record<string, string>
      files: Record<string, string>
      hostFiles: [string, "merge" | "top" | "new"][]
      firstUrl: string
    }
  > = {
    next: {
      // A range lets the install line match the guide's unpinned @next/mdx.
      dependencies: { next: "^16.4.6" },
      scripts: { dev: "next dev", build: "next build" },
      keptScripts: { start: "next start", lint: "eslint" },
      files: {
        "next.config.ts": NEXT_STARTER_CONFIG,
        "src/app/layout.tsx": "",
        "src/app/page.tsx": "",
      },
      hostFiles: [
        ["next.config.ts", "merge"],
        ["src/app/cudoc-example/page.jsx", "new"],
      ],
      firstUrl: "http://localhost:3000/cudoc-example",
    },
    docusaurus: {
      dependencies: { "@docusaurus/core": "3.10.2" },
      scripts: { start: "docusaurus start", build: "docusaurus build" },
      keptScripts: { serve: "docusaurus serve" },
      files: {
        "docusaurus.config.js": DOCUSAURUS_STARTER_CONFIG,
        "docs/intro.md": "# Introduction\n",
        "src/css/custom.css": "",
      },
      hostFiles: [
        ["docusaurus.config.js", "merge"],
        ["src/css/custom.css", "top"],
      ],
      firstUrl: "http://localhost:3000/docs/cudoc-example/",
    },
    nextra: {
      dependencies: { next: "15.5.29", nextra: "4.6.0" },
      scripts: { dev: "next --turbopack", build: "next build" },
      keptScripts: { start: "next start" },
      files: {
        "next.config.mjs": NEXTRA_STARTER_CONFIG,
        "src/app/layout.jsx": "",
        "src/app/docs/[[...mdxPath]]/page.jsx": "",
        "src/content/index.mdx": "# Introduction\n",
      },
      hostFiles: [
        ["next.config.mjs", "merge"],
        ["src/app/layout.jsx", "top"],
      ],
      firstUrl: "http://localhost:3000/docs/cudoc-example",
    },
    vitepress: {
      dependencies: { vitepress: "1.6.4" },
      keptScripts: {
        "docs:dev": "vitepress dev docs",
        "docs:build": "vitepress build docs",
        "docs:preview": "vitepress preview docs",
      },
      files: {
        "docs/.vitepress/config.mjs": VITEPRESS_STARTER_CONFIG,
        "docs/index.md": "# Home\n",
      },
      hostFiles: [
        ["docs/.vitepress/config.mjs", "merge"],
        ["docs/.vitepress/theme/index.js", "new"],
      ],
      firstUrl: "http://localhost:5173/cudoc-example/",
    },
    eleventy: {
      dependencies: { "@11ty/eleventy": "3.1.7" },
      type: "module",
      scripts: { build: "npx @11ty/eleventy" },
      keptScripts: { start: "npx @11ty/eleventy --serve --quiet" },
      files: {
        "eleventy.config.js": ELEVENTY_STARTER_CONFIG,
        "content/index.njk": "<h1>Existing home</h1>\n",
      },
      hostFiles: [["eleventy.config.js", "merge"]],
      firstUrl: "http://localhost:8080/cudoc-example/",
    },
    starlight: {
      dependencies: { astro: "7.5.0", "@astrojs/starlight": "0.43.2" },
      type: "module",
      scripts: { dev: "astro dev", build: "astro build" },
      keptScripts: { start: "astro dev", preview: "astro preview" },
      files: {
        "astro.config.mjs": STARLIGHT_STARTER_CONFIG,
        "src/content.config.ts": STARLIGHT_STARTER_CONTENT_CONFIG,
        "src/content/docs/index.mdx": "---\ntitle: Welcome\n---\n",
      },
      hostFiles: [["astro.config.mjs", "merge"]],
      firstUrl: "http://localhost:4321/cudoc-example/",
    },
  }
  const planFor = (guide: string) => {
    const starter = STARTERS[guide]!
    const root = fs.realpathSync.native(
      fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-init-guide-")),
    )
    try {
      fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({
          dependencies: starter.dependencies,
          type: starter.type,
          scripts: { ...starter.scripts, ...starter.keptScripts },
        }),
      )
      for (const [name, content] of Object.entries(starter.files)) {
        const file = path.join(root, name)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, content)
      }
      const plan = planInit(root, undefined, { agents: "AGENTS.md" })
      applyInit(root, plan)
      for (const { action, file, content } of plan.files) {
        if (action === "create")
          expect(fs.readFileSync(path.join(root, file), "utf8"), file).toBe(
            content,
          )
      }
      const scripts = JSON.parse(
        fs.readFileSync(path.join(root, "package.json"), "utf8"),
      ).scripts
      return { plan, scripts }
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  }
  const lastFiles = (steps: Step[]) => {
    const files = new Map<string, Step>()
    for (const step of steps)
      if (step.kind === "file") files.set(step.file, step)
    return files
  }

  it.each(GUIDES)("follows docs/%s.md and its Korean counterpart", (guide) => {
    const { plan, scripts } = planFor(guide)
    const starter = STARTERS[guide]!
    expect(plan.host).toBe(guide)
    expect(plan.firstPage?.url).toBe(starter.firstUrl)
    expect(plan.files.find((file) => file.agents)?.action).toBe("create")
    const folder = INIT_EXAMPLE_DIRS[guide]
    const source = `${folder}/reference.md`
    expect(plan.firstPage?.source).toBe(source)
    expect(
      plan.files
        .filter((file) => file.action === "create")
        .map((file) => file.file),
    ).toEqual(expect.arrayContaining([source, `${folder}/index.md`]))
    // The files the reference names for this host, none of them missing.
    expect(
      plan.files
        .filter((f) => f.action === "create" && !f.file.endsWith(".md"))
        .map((f) => f.file)
        .sort(),
    ).toEqual(
      [
        "cudoc.config.mjs",
        ...(guide === "vitepress" || guide === "eleventy"
          ? ["markdown.mjs"]
          : []),
        ...(guide === "starlight" ? ["src/styles/tables.css"] : []),
      ].sort(),
    )
    expect(
      plan.hostFiles.map(({ file, placement }) => [file, placement]),
    ).toEqual(starter.hostFiles)
    if (guide === "next")
      expect(
        plan.hostFiles.find((f) => f.file === "src/app/cudoc-example/page.jsx")
          ?.content,
      ).toBe(
        'import Page from "../../../docs/cudoc-example/index.md"\n\nexport default Page\n',
      )
    for (const file of [`docs/${guide}.md`, `docs/${guide}.ko.md`]) {
      const steps = readGuide(path.join(ROOT, file))
      const files = lastFiles(steps)
      // The files init writes are the guide's, as its last step leaves them.
      for (const written of plan.files.filter(
        (f) => f.action === "create" && !f.file.endsWith(".md"),
      )) {
        let expected = String(files.get(written.file)?.content)
        // The guides describe these two official starter settings in prose.
        if (guide === "docusaurus" && written.file === "cudoc.config.mjs")
          expected = expected.replace(
            "mdx1Compat: { comments: true, admonitions: true, headingIds: true }",
            "mdx1Compat: { comments: false, admonitions: false, headingIds: false }",
          )
        if (guide === "nextra" && written.file === "cudoc.config.mjs")
          expected = expected.replace(
            'sourceRoot: "content",',
            'sourceRoot: "src/content",\n  routeBase: "/docs",',
          )
        if (guide === "eleventy" && written.file === "cudoc.config.mjs")
          expected = expected.replace(
            'sourceRoot: "docs",',
            'sourceRoot: "content",\n  exclude: ["./about.md", "blog/fifthpost.md"],',
          )
        expect(written.content, `${file}: ${written.file}`).toBe(expected)
      }
      // So is the host configuration it prints, but the route Next.js has
      // no file of its own for, and the Next.js configuration, which init
      // prints as step 5 leaves it, before the optional local links.
      // These guides name the starter's existing file in the prose and
      // show the same code block under the guide's default file name.
      const alternatePath =
        guide === "nextra"
          ? (["app/layout.jsx", "src/app/layout.jsx"] as const)
          : guide === "docusaurus"
            ? (["docusaurus.config.mjs", "docusaurus.config.js"] as const)
            : guide === "eleventy"
              ? (["eleventy.config.mjs", "eleventy.config.js"] as const)
              : undefined
      if (alternatePath) {
        const [from, to] = alternatePath
        files.set(to, files.get(from)!)
        files.delete(from)
      }
      for (const printed of plan.hostFiles) {
        if (guide === "next") {
          if (printed.file === "next.config.ts") {
            const step5 = steps.find(isNextStep5)
            expect(printed.content, file).toBe(
              mergeNextStarterConfig(String(step5?.content)),
            )
          }
          continue
        }
        const shown = files.get(printed.file)
        expect(shown, `${file}: ${printed.file}`).toBeDefined()
        expect(Boolean(shown!.prepend), `${file}: ${printed.file}`).toBe(
          printed.placement === "top",
        )
        const expected = String(shown!.content)
        if (guide === "eleventy") {
          const imports = expected.slice(0, expected.indexOf("\n\n"))
          const setup = expected.slice(
            expected.indexOf("  eleventyConfig."),
            expected.indexOf("  return {"),
          )
          const firstLine = "export default async function(eleventyConfig) {\n"
          const merged = `${imports}\n\n${ELEVENTY_STARTER_CONFIG}`
            .replace(firstLine, firstLine + setup.replace(/^  /gm, "\t") + "\n")
            .replace(
              'markdownTemplateEngine: "njk",',
              "markdownTemplateEngine: false,",
            )
          expect(printed.content, file).toBe(merged)
          continue
        }
        expect(printed.content, `${file}: ${printed.file}`).toBe(
          guide === "nextra" && printed.file === "next.config.mjs"
            ? expected
                .replace('sourceRoot: "content"', 'sourceRoot: "src/content"')
                .replace(
                  "const withNextra = nextra({\n",
                  'const withNextra = nextra({\n  contentDirBasePath: "/docs",\n',
                )
            : expected,
        )
      }
      const [install] = steps.flatMap((step) =>
        step.kind === "command" &&
        String(step.command).startsWith("npm install")
          ? [step.command]
          : [],
      )
      expect(plan.installCommand, file).toBe(install)
      const pins = Object.assign(
        {},
        ...steps.flatMap((step) =>
          step.kind === "overrides" ? [step.overrides] : [],
        ),
      )
      expect(plan.overrides ?? {}, file).toEqual(pins)
      const guided = steps.flatMap((step) =>
        step.kind === "scripts" ? [step.scripts] : [],
      )
      expect(scripts, file).toMatchObject(starter.keptScripts)
      expect([scripts], file).toEqual(
        guided.slice(-1).map((script) => ({
          ...starter.keptScripts,
          ...script,
        })),
      )
    }
  })

  const isNextStep5 = (step: Step) =>
    step.kind === "file" &&
    step.file === "next.config.mjs" &&
    String(step.content).includes("libraryLoader") &&
    !String(step.content).includes("localLinks")

  it("prints the Next.js guide's next.config.mjs as step 5 leaves it", () => {
    const steps = readGuide(path.join(ROOT, "docs/next.md"))
    const step5 = steps.find(isNextStep5)
    expect(String(step5?.content)).toBe(NEXT_HOST_CONFIG)
    expect(String(lastFiles(steps).get("cudoc.config.mjs")?.content)).toBe(
      NEXT_CONFIG,
    )
  })

  it("writes the guide's scripts into a create-next-app starter", () => {
    const root = fs.realpathSync.native(
      fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-init-guide-")),
    )
    try {
      fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({
          scripts: { dev: "next dev", build: "next build" },
          dependencies: { next: "16.4.6" },
        }),
      )
      fs.writeFileSync(path.join(root, "next.config.ts"), NEXT_STARTER_CONFIG)
      applyInit(root, planInit(root))
      const written = JSON.parse(
        fs.readFileSync(path.join(root, "package.json"), "utf8"),
      ).scripts
      const guide = readGuide(path.join(ROOT, "docs/next.md")).flatMap(
        (step) => (step.kind === "scripts" ? [step.scripts] : []),
      )
      expect(guide).toEqual([written])
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  it("follows the complete Eleventy config files for a blank site", () => {
    const root = fs.realpathSync.native(
      fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-eleventy-guide-")),
    )
    try {
      fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({
          dependencies: { "@11ty/eleventy": "3.1.7" },
          scripts: { build: "npx @11ty/eleventy" },
        }),
      )
      for (const file of ["docs/eleventy.md", "docs/eleventy.ko.md"]) {
        const files = lastFiles(readGuide(path.join(ROOT, file)))
        const config = String(files.get("eleventy.config.mjs")?.content)
        fs.writeFileSync(path.join(root, "eleventy.config.mjs"), config)
        const plan = planInit(root)
        expect(plan.firstPage, file).toBeUndefined()
        expect(plan.automaticIssue, file).toContain(
          "eleventy.config.mjs is not a recorded starter filename",
        )
        expect(plan.hostFiles[0]?.content, file).toBe(config)
        expect(
          plan.files.find(({ file }) => file === "cudoc.config.mjs")?.content,
        ).toBe(files.get("cudoc.config.mjs")?.content)
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  it("shares init's Next.js collection, Markdown configuration, example documents and scripts except the dev bundler", () => {
    const starter = path.join(ROOT, "starters/next")
    const read = (file: string) =>
      fs.readFileSync(path.join(starter, file), "utf8")
    expect(read("cudoc.config.mjs")).toBe(NEXT_CONFIG)
    expect(read("loader.cjs").trim()).toBe(
      'module.exports = require("cudoc-remark/loader").default',
    )
    expect(read("next.config.mjs")).toBe(
      NEXT_HOST_CONFIG.replace(
        "    config.module",
        '    const loader = process.cwd() + "/loader.cjs"\n    config.module',
      ).replace("use: [library]", "use: [{ ...library, loader }]"),
    )
    const root = fs.realpathSync.native(
      fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-init-starter-")),
    )
    try {
      const manifest = JSON.parse(read("package.json"))
      fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({
          scripts: { dev: "next dev", build: "next build" },
          dependencies: manifest.dependencies,
        }),
      )
      fs.mkdirSync(path.join(root, "app"))
      fs.writeFileSync(
        path.join(root, "app/layout.jsx"),
        read("app/layout.jsx"),
      )
      fs.writeFileSync(path.join(root, "next.config.mjs"), NEXT_HOST_CONFIG)
      const plan = planInit(root, undefined, { agents: "AGENTS.md" })
      const examples = plan.files.filter((f) => f.file.startsWith("docs/"))
      expect(examples.map((f) => f.file)).toEqual([
        "docs/cudoc-example/reference.md",
        "docs/cudoc-example/index.md",
      ])
      for (const file of examples) expect(read(file.file)).toBe(file.content)
      applyInit(root, plan)
      const written = JSON.parse(
        fs.readFileSync(path.join(root, "package.json"), "utf8"),
      ).scripts
      expect({ ...manifest.scripts, start: undefined }).toEqual({
        ...written,
        dev: `${written.dev} --webpack`,
        start: undefined,
      })
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})
