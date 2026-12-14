/**
 * The instructions `docs/check.md` gives a coding agent, held to what the
 * commands do. The block names scripts every host guide adds, so its
 * commands run here as those scripts run them. Each rule the block states is
 * a case: a failed collection leaves the previous library for the check, and
 * a suggestion names an anchor that exists, which need not be the section
 * the author meant.
 */

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { runCommand } from "../../packages/cudoc/src/node/command.js"
import { agentInstructions } from "../../packages/cudoc/src/node/init-templates.js"
import { readGuide } from "../scripts/guide-steps.mjs"
import { ROOT } from "./hosts.js"

const GUIDES = [
  "next",
  "docusaurus",
  "nextra",
  "vitepress",
  "eleventy",
  "starlight",
]

/** The block an agent copies, from the English and the Korean page. */
const block = (file: string) => {
  const text = fs.readFileSync(path.join(ROOT, file), "utf8")
  const start = text.indexOf("```md\n## Checking documentation references")
  return text.slice(start + 6, text.indexOf("\n```", start + 6))
}

/** The JSON the record under the block shows, from the English and the Korean page. */
const record = (file: string) => {
  const text = fs.readFileSync(path.join(ROOT, file), "utf8")
  const start = text.indexOf("```json\n", text.indexOf("```md\n## Checking"))
  return JSON.parse(text.slice(start + 8, text.indexOf("\n```", start + 8)))
}

/** The commands the block's first rule runs, in order. */
const commands = (instructions: string) =>
  [...instructions.split("\n")[2]!.matchAll(/`(npm run [^`]+)`/g)].map(
    ([, command]) => command!,
  )

const temporary: string[] = []
afterEach(() => {
  for (const dir of temporary.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

/** A site with the guides' scripts, run as `npm run` runs them. */
function site(files: Record<string, string>, base?: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-agent-"))
  temporary.push(root)
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, "docs", name)), {
      recursive: true,
    })
    fs.writeFileSync(path.join(root, "docs", name), text)
  }
  const config = path.join(root, "cudoc.config.json")
  fs.writeFileSync(
    config,
    JSON.stringify({
      ...(base
        ? { roots: [{ dir: path.join(root, "docs"), base }] }
        : { sourceRoot: path.join(root, "docs") }),
      outDir: path.join(root, ".cudoc/documents"),
    }),
  )
  const scripts: Record<string, string[]> = {
    collect: ["collect", "--config", config],
    check: ["check", "--config", config],
  }
  const run = async (command: string) => {
    // `npm run [--silent] <name> -- <arguments>`; `--silent` is npm's own.
    const [name, ...rest] = command
      .split(" ")
      .slice(2)
      .filter((word) => word !== "--silent")
    const out: string[] = []
    const errors: unknown[] = []
    const code = await runCommand(
      [...scripts[name!]!, ...rest.filter((arg) => arg !== "--")],
      { out: (text) => out.push(text), error: (value) => errors.push(value) },
    )
    return { code, out: out.join("\n"), errors: errors.map(String).join("\n") }
  }
  return { root, run }
}

describe("the instructions for coding agents", () => {
  it("are one block in both languages, run the guides' scripts and read JSON", () => {
    const english = block("docs/check.md")
    expect(block("docs/check.ko.md")).toBe(english)
    // `cudoc init --agents` writes the same text, from one constant.
    expect(`${english}\n`).toBe(agentInstructions("npm"))
    expect(commands(english)).toEqual([
      "npm run collect",
      "npm run --silent check -- --format json",
    ])
    // Every guide gives a site those two scripts, so the block applies as
    // it is to a site set up from any of them.
    for (const guide of GUIDES) {
      const scripts = readGuide(path.join(ROOT, `docs/${guide}.md`))
        .flatMap((step) => (step.kind === "scripts" ? [step.scripts] : []))
        .at(-1) as Record<string, string>
      expect(scripts.collect, guide).toBe(
        "cudoc collect --config cudoc.config.mjs",
      )
      expect(scripts.check, guide).toBe("cudoc check --config cudoc.config.mjs")
    }
  })

  it("collect before checking: a failed collection leaves the old library to the check", async () => {
    const { root, run } = site({
      "limits.md": "# Limits (#top)\n\n## Requests (#requests)\n\nTen.\n",
      "guide.md": "# Guide (#guide)\n\nSee [requests](limits.md#requests).\n",
    })
    const [collect, check] = commands(block("docs/check.md"))
    expect((await run(collect!)).code).toBe(0)
    expect((await run(check!)).code).toBe(0)
    // An embed of a document that does not exist stops collection, which
    // names it and publishes nothing.
    fs.writeFileSync(
      path.join(root, "docs/guide.md"),
      "# Guide (#guide)\n\n```cudoc-embed\nsources: [gone.md]\n```\n",
    )
    const failed = await run(collect!)
    expect(failed.code).toBe(1)
    expect(failed.errors).toMatch(
      /guide\.md, embed 1: missing document gone\.md/,
    )
    // The check still reads the last library, which has no such embed: a
    // check after a failed collection says nothing about the edit.
    const stale = await run(check!)
    expect(stale.code).toBe(0)
    expect(JSON.parse(stale.out).issues).toEqual([])
  })

  it("find the file: a root's base leaves sourcePath before it joins the root's dir", async () => {
    const { root, run } = site(
      { "api/guide.md": "# Guide (#guide)\n\nSee [nothing](../gone.md).\n" },
      "handbook",
    )
    const [collect, check] = commands(block("docs/check.md"))
    await run(collect!)
    const [issue] = JSON.parse((await run(check!)).out).issues as {
      sourcePath: string
      position: { start: { line: number } }
    }[]
    expect(issue!.sourcePath).toBe("handbook/api/guide.md")
    // As the instructions say: drop the base, join the rest to the dir.
    const file = path.join(
      root,
      "docs",
      path.posix.relative("handbook", issue!.sourcePath),
    )
    expect(
      fs.readFileSync(file, "utf8").split("\n")[issue!.position.start.line - 1],
    ).toContain("../gone.md")
  })

  it("open the target: the first suggestion is an anchor that exists, not the one meant", async () => {
    // The author meant the retry limits and wrote `#limit`; the nearest id
    // by spelling is the request limits, whose heading says so.
    const { root, run } = site({
      "limits.md":
        "# Limits (#top)\n\n## Requests per second (#limits)\n\nTen.\n\n## Retries after a 429 (#limit-retries)\n\nThree.\n",
      "api/guide.md":
        "# Guide (#guide)\n\nA client that is throttled may retry, up to [the retry limit](../limits.md#limit).\n",
    })
    const [collect, check] = commands(block("docs/check.md"))
    await run(collect!)
    const result = await run(check!)
    expect(result.code).toBe(1)
    const [issue] = JSON.parse(result.out).issues as {
      code: string
      suggestions?: string[]
      available?: string[]
    }[]
    expect(issue!.code).toBe("missing-anchor")
    // `sourcePath` is inside the collected folder, `sourceRoot`, and the
    // file is that folder joined with it, as the instructions say.
    const { sourcePath, position } = issue as unknown as {
      sourcePath: string
      position: { start: { line: number } }
    }
    const file = path.join(root, "docs", sourcePath)
    expect(
      fs.readFileSync(file, "utf8").split("\n")[position.start.line - 1],
    ).toContain("../limits.md#limit")
    expect(issue!.suggestions?.[0]).toBe("../limits.md#limits")
    // The JSON holds ids only; the heading that tells the two apart is in
    // the target, which the instructions have the agent open.
    expect(issue!.available).toEqual(
      expect.arrayContaining(["limits", "limit-retries"]),
    )
    expect(JSON.stringify(issue)).not.toContain("Retries after a 429")
    // The record under the block is this run, in both languages.
    expect(record("docs/check.md")).toEqual(JSON.parse(result.out))
    expect(record("docs/check.ko.md")).toEqual(JSON.parse(result.out))
    // The heading in the target settles it; collected again, the check passes.
    fs.writeFileSync(
      file,
      fs
        .readFileSync(file, "utf8")
        .replace("../limits.md#limit)", "../limits.md#limit-retries)"),
    )
    expect((await run(collect!)).code).toBe(0)
    const fixed = await run(check!)
    expect(fixed.code).toBe(0)
    expect(JSON.parse(fixed.out).issues).toEqual([])
  })
})
