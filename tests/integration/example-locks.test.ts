/**
 * Each example and each host demo installs from its own lockfile, and that
 * lockfile records the workspace packages it links — version and
 * dependencies — as npm saw them when it was written. A stale record means
 * `npm ci` there installs yesterday's dependency set beside today's code, so
 * this reads nothing but files and fails naming the command that rewrites
 * them.
 *
 * A host demo shows the host release the support table names, which is the
 * one its example locks, so the two lockfiles name the same host release.
 */

import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { ROOT } from "./hosts.js"

type Manifest = {
  name: string
  version: string
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  engines?: Record<string, string>
}
type Lockfile = {
  packages: Record<string, Partial<Manifest> & { link?: boolean }>
}

const read = <T>(file: string): T =>
  JSON.parse(fs.readFileSync(file, "utf8")) as T

/** npm writes maps with sorted keys; a manifest lists them in any order. */
const canonical = (value: unknown): string =>
  JSON.stringify(
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
            a.localeCompare(b),
          ),
        )
      : (value ?? null),
  )

/** The directories under `parent` that install from a lockfile. */
const locked = (parent: string) =>
  fs.existsSync(path.join(ROOT, parent))
    ? fs
        .readdirSync(path.join(ROOT, parent), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => `${parent}/${entry.name}`)
        .filter((dir) =>
          fs.existsSync(path.join(ROOT, dir, "package-lock.json")),
        )
    : []

const examples = [...locked("examples"), ...locked("demos")]

/**
 * Install units below an example that link no workspace package, so the
 * one-level scan above and `npm run lock:examples` leave them alone: the
 * retrieval tutorials read the RAG example's `chunks.json` and nothing else.
 * Each still installs from the lockfile beside its manifest.
 */
const UNLINKED: Record<string, string[]> = {
  "examples/rag/langchain": ["package.json", "package-lock.json"],
  "examples/rag/mcp": ["package.json", "package-lock.json"],
  "examples/rag/llamaindex": ["pyproject.toml", "uv.lock"],
}

/**
 * For each host demo, the example that tests its host and the packages
 * whose release the two lockfiles must agree on, the host itself first.
 */
const DEMO_HOSTS: Record<string, { example: string; host: string[] }> = {
  docusaurus: { example: "docusaurus", host: ["@docusaurus/core"] },
  starlight: {
    example: "starlight",
    host: ["@astrojs/starlight", "astro", "@astrojs/markdown-remark"],
  },
  vitepress: { example: "vitepress", host: ["vitepress"] },
  eleventy: { example: "eleventy", host: ["@11ty/eleventy"] },
  nextra: { example: "nextra", host: ["nextra", "nextra-theme-docs", "next"] },
  next: { example: "next-mdx", host: ["next", "@next/mdx"] },
}

/** The fields npm copies from a linked package's manifest into the lockfile. */
const RECORDED = [
  "version",
  "dependencies",
  "optionalDependencies",
  "peerDependencies",
  "engines",
] as const

describe("example and demo lockfiles", () => {
  it.each(examples)(
    "%s records the linked workspace packages as they are",
    (example) => {
      const lock = read<Lockfile>(path.join(ROOT, example, "package-lock.json"))
      const linked = Object.keys(lock.packages).filter((key) =>
        key.startsWith("../../packages/"),
      )
      expect(linked.length).toBeGreaterThan(0)
      const stale: string[] = []
      for (const key of linked) {
        const manifest = read<Manifest>(
          path.join(ROOT, example, key, "package.json"),
        )
        const recorded = lock.packages[key]!
        for (const field of RECORDED)
          if (canonical(recorded[field]) !== canonical(manifest[field]))
            stale.push(`${manifest.name} ${field}`)
      }
      expect(
        stale,
        `${example}/package-lock.json is behind the workspace (${stale.join(", ")}); run \`npm run lock:examples\``,
      ).toEqual([])
    },
  )
})

describe("install units that link no workspace package", () => {
  it.each(Object.entries(UNLINKED))(
    "%s has its manifest and lockfile",
    (dir, files) => {
      for (const file of files)
        expect(
          fs.existsSync(path.join(ROOT, dir, file)),
          `${dir}/${file}`,
        ).toBe(true)
    },
  )

  it.each(
    Object.keys(UNLINKED).filter((dir) =>
      fs.existsSync(path.join(ROOT, dir, "package-lock.json")),
    ),
  )("%s links no workspace package", (dir) => {
    const lock = read<Lockfile>(path.join(ROOT, dir, "package-lock.json"))
    expect(
      Object.entries(lock.packages)
        .filter(([key, entry]) => key.includes("packages/") || entry.link)
        .map(([key]) => key),
    ).toEqual([])
  })
})

describe("host demo lockfiles", () => {
  const demos = locked("demos").map((dir) => dir.slice("demos/".length))

  it("name a host for every demo", () => {
    expect(demos.filter((demo) => !DEMO_HOSTS[demo])).toEqual([])
  })

  it.each(demos.filter((demo) => DEMO_HOSTS[demo]))(
    "demos/%s locks the host release its example locks",
    (demo) => {
      const { example, host } = DEMO_HOSTS[demo]!
      const version = (dir: string, name: string) =>
        read<Lockfile>(path.join(ROOT, dir, "package-lock.json")).packages[
          `node_modules/${name}`
        ]?.version
      for (const name of host) {
        const expected = version(`examples/${example}`, name)
        expect(expected, `examples/${example} locks ${name}`).toBeDefined()
        expect(version(`demos/${demo}`, name), name).toBe(expected)
      }
    },
  )
})
