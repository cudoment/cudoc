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
import { DEMOS, isHostDemo } from "../../docs-site/demos.mjs"

type Step = ReturnType<typeof readGuide>[number]

const GUIDES = [
  "next",
  "docusaurus",
  "nextra",
  "vitepress",
  "eleventy",
  "starlight",
]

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
