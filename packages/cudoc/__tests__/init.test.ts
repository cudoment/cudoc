/**
 * `cudoc init` on the sites a reader starts from: what it plans, what it
 * writes, what it leaves alone, and that a second run changes nothing.
 */

import { describe, it, expect, afterEach, vi } from "vitest"
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  applyInit,
  changesSomething,
  describePlan,
  EXAMPLE_SENTENCE,
  EXPORT_QUICKSTART_URL,
  guideUrl,
  planInit,
} from "../src/node/init.js"
import {
  AGENT_HEADING,
  agentInstructions,
  DOCUSAURUS_CONFIG,
  DOCUSAURUS_HOST_CONFIG,
  ELEVENTY_CONFIG,
  ELEVENTY_HOST_CONFIG,
  ELEVENTY_MARKDOWN,
  NEXT_CONFIG,
  STARLIGHT_HOST_CONFIG,
  STARLIGHT_STARTER_CONTENT_CONFIG,
  STARLIGHT_TABLES,
  VITEPRESS_HOST_CONFIG,
  VITEPRESS_MARKDOWN,
} from "../src/node/init-templates.js"
import * as templates from "../src/node/init-templates.js"
import { describeError, runCommand, USAGE } from "../src/node/command.js"
import {
  DOCUSAURUS_STARTER_CONFIG,
  DOCUSAURUS_TS_STARTER_CONFIG,
  ELEVENTY_STARTER_CONFIG,
  NEXT_STARTER_CONFIG,
  NEXTRA_STARTER_CONFIG,
  STARLIGHT_STARTER_CONFIG,
  VITEPRESS_STARTER_CONFIG,
} from "../../../tests/fixtures/init-starters.mjs"

const RERUN =
  "the site changed after cudoc init planned its changes; run cudoc init again"

const temporary: string[] = []
afterEach(() => {
  for (const dir of temporary.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

/** The `package.json` of a `create-next-app` starter. */
const STARTER = {
  name: "site",
  private: true,
  scripts: {
    dev: "next dev",
    build: "next build",
    start: "next start",
    lint: "eslint",
  },
  dependencies: { next: "16.4.6", react: "19.3.0", "react-dom": "19.3.0" },
}

/** VitePress 1.6.4 with ./docs and package scripts enabled. */
const VITEPRESS_STARTER = {
  devDependencies: { vitepress: "1.6.4" },
  scripts: {
    "docs:dev": "vitepress dev docs",
    "docs:build": "vitepress build docs",
    "docs:preview": "vitepress preview docs",
  },
}
const VITEPRESS_FILES = {
  "docs/.vitepress/config.mjs": VITEPRESS_STARTER_CONFIG,
  "docs/index.md": "# Home\n",
}
const STARLIGHT_STARTER = {
  scripts: { dev: "astro dev", build: "astro build" },
  dependencies: { "@astrojs/starlight": "0.43.2", astro: "7.5.0" },
}

const DOCUSAURUS_STARTER = {
  scripts: { start: "docusaurus start", build: "docusaurus build" },
  dependencies: { "@docusaurus/core": "3.10.2" },
}

const site = (
  manifest: object = STARTER,
  files: Record<string, string> = {},
) => {
  const root = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-init-")),
  )
  if (
    "dependencies" in manifest &&
    manifest.dependencies &&
    "next" in (manifest.dependencies as object) &&
    !("nextra" in (manifest.dependencies as object)) &&
    !Object.keys(files).some((name) => name.startsWith("next.config."))
  )
    files = { "next.config.ts": NEXT_STARTER_CONFIG, ...files }
  if (
    files["next.config.ts"] === NEXT_STARTER_CONFIG &&
    !Object.keys(files).some((name) => /^(?:src\/)?(?:app|pages)\//.test(name))
  )
    files = {
      "app/layout.jsx": "export default function Layout() {}\n",
      ...files,
    }
  temporary.push(root)
  fs.writeFileSync(
    path.join(root, "package.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  )
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), content)
  }
  return root
}

const read = (root: string, file: string) =>
  fs.readFileSync(path.join(root, file), "utf8")
/** Every file under `root`, by its path from there. */
const snapshot = (root: string) =>
  Object.fromEntries(
    (fs.readdirSync(root, { recursive: true }) as string[])
      .filter((file) => fs.statSync(path.join(root, file)).isFile())
      .sort()
      .map((file) => [file, read(root, file)]),
  )

const run = async (root: string, argv: string[]) => {
  const out: string[] = []
  const errors: unknown[] = []
  const code = await runCommand(
    ["init", ...argv],
    {
      out: (text) => out.push(text),
      error: (value) => errors.push(value),
    },
    root,
  )
  return { code, out: out.join("\n"), errors: errors.map(String).join("\n") }
}

describe("cudoc init on a Next.js starter", () => {
  it("writes the guide's configuration and scripts and names what to install", async () => {
    const root = site()
    const result = await run(root, ["--yes"])
    expect(result.code).toBe(0)
    expect(read(root, "cudoc.config.mjs")).toBe(NEXT_CONFIG)
    expect(JSON.parse(read(root, "package.json")).scripts).toEqual({
      dev: "cudoc dev --config cudoc.config.mjs -- next dev",
      build: "npm run collect && npm run check && next build",
      start: "next start",
      lint: "eslint",
      collect: "cudoc collect --config cudoc.config.mjs",
      check: "cudoc check --config cudoc.config.mjs",
    })
    // `@next/mdx` follows the Next.js the site pins.
    expect(result.out).toContain(
      "npm install @cudoment/cudoc cudoc-remark remark-gfm @next/mdx@16.4.6 @mdx-js/loader @mdx-js/react",
    )
    // The host configuration is printed for the reader to merge, not written.
    expect(result.out).toContain(
      'import { libraryLoader } from "cudoc-remark/loader"',
    )
    expect(read(root, "next.config.ts")).toBe(NEXT_STARTER_CONFIG)
    expect(result.out).toContain(guideUrl("next"))
  })

  it("recognizes the default TypeScript and Tailwind App Router starter", async () => {
    const root = site(STARTER, {
      "src/app/layout.tsx": "",
      "src/app/page.tsx": "",
    })
    const plan = planInit(root, undefined, { agents: "AGENTS.md" })
    expect(plan.firstPage?.url).toBe("http://localhost:3000/cudoc-example")
    expect(
      plan.files
        .filter(({ action }) => action === "create")
        .map(({ file }) => file),
    ).toEqual([
      "cudoc.config.mjs",
      "AGENTS.md",
      "docs/cudoc-example/reference.md",
      "docs/cudoc-example/index.md",
    ])
    const [config, route] = plan.hostFiles
    expect(config?.file).toBe("next.config.ts")
    expect(config?.content).toContain("cacheComponents: true,")
    expect(config?.content).toContain("partialPrefetching: true,")
    expect(config?.content).toContain('"*.css": {')
    expect(config?.content).toContain('"*.{md,mdx}": {')
    expect(route?.file).toBe("src/app/cudoc-example/page.jsx")
    applyInit(root, plan)
    expect(read(root, "next.config.ts")).toBe(NEXT_STARTER_CONFIG)
  })

  it("changes nothing on a second run", async () => {
    const root = site()
    await run(root, ["--yes"])
    const before = snapshot(root)
    const again = await run(root, ["--yes"])
    expect(again.code).toBe(0)
    expect(snapshot(root)).toEqual(before)
    expect(again.out).toContain("Kept cudoc.config.mjs")
    expect(again.out).toContain(
      'dev: kept "cudoc dev --config cudoc.config.mjs -- next dev"',
    )
  })

  it("writes nothing with --dry-run, and says what it would do", async () => {
    const root = site()
    const before = snapshot(root)
    const result = await run(root, ["--dry-run"])
    expect(result.code).toBe(0)
    expect(snapshot(root)).toEqual(before)
    expect(result.out).toContain("Will write cudoc.config.mjs")
    expect(result.out).toContain(
      'build: will change to "npm run collect && npm run check && next build"',
    )
  })

  it("asks before writing, and refuses to write unasked where nobody can answer", async () => {
    const root = site()
    const refused = await run(root, [])
    expect(refused.code).toBe(1)
    expect(refused.errors).toMatch(/pass --yes/)
    expect(fs.existsSync(path.join(root, "cudoc.config.mjs"))).toBe(false)
    const asked: string[] = []
    const errors: unknown[] = []
    const declined = await runCommand(
      ["init"],
      {
        out: () => {},
        error: (value) => errors.push(describeError(value)),
        confirm: async (question) => {
          asked.push(question)
          return false
        },
      },
      root,
    )
    expect(declined).toBe(1)
    expect(asked).toHaveLength(1)
    // A refusal says so, as every failure on stderr does.
    expect(errors).toEqual([
      "cudoc: init wrote nothing; run it again and answer y to write the changes above",
    ])
    expect(fs.existsSync(path.join(root, "cudoc.config.mjs"))).toBe(false)
  })

  it("uses the site's package manager and leaves a custom dev alone", async () => {
    const root = site(
      {
        ...STARTER,
        scripts: { dev: "next dev --turbopack -p 4000", build: "next build" },
        dependencies: { next: "^16.4.0", "@next/mdx": "^16.4.0" },
      },
      { "pnpm-lock.yaml": "", "next.config.ts": "export default {}\n" },
    )
    const plan = await planInit(root)
    expect(plan.packageManager).toBe("pnpm")
    // A range is no exact version to pin, and `@next/mdx` is there already.
    expect(plan.installCommand).toBe(
      "pnpm add @cudoment/cudoc cudoc-remark remark-gfm @mdx-js/loader @mdx-js/react",
    )
    expect(plan.hostFiles[0]!.file).toBe("next.config.ts")
    expect(
      Object.fromEntries(plan.scripts.map((s) => [s.name, s.value])),
    ).toEqual({
      collect: "cudoc collect --config cudoc.config.mjs",
      check: "cudoc check --config cudoc.config.mjs",
      dev: "cudoc dev --config cudoc.config.mjs -- next dev",
      build: "pnpm run collect && pnpm run check && next build",
    })
    expect(plan.firstPage).toBeUndefined()
    applyInit(root, plan)
    expect(JSON.parse(read(root, "package.json")).scripts.dev).toBe(
      "next dev --turbopack -p 4000",
    )
    expect(read(root, "next.config.ts")).toBe("export default {}\n")
  })

  it("writes nothing while a script it needs holds another command", async () => {
    const root = site({
      ...STARTER,
      scripts: { ...STARTER.scripts, check: "tsc --noEmit" },
    })
    const before = snapshot(root)
    const dry = await run(root, ["--dry-run"])
    expect(dry.code).toBe(1)
    expect(dry.out).toContain(
      'check: left as "tsc --noEmit"; cudoc expects "cudoc check --config cudoc.config.mjs"',
    )
    const result = await run(root, ["--yes"])
    expect(result.code).toBe(1)
    expect(result.errors).toContain("init wrote nothing")
    expect(snapshot(root)).toEqual(before)
    // The function refuses too, naming the script.
    const plan = await planInit(root)
    expect(() => applyInit(root, plan)).toThrow(
      'package.json already has "check": "tsc --noEmit"',
    )
    expect(snapshot(root)).toEqual(before)
  })

  it("plans again after the answer and writes nothing when the site changed meanwhile", async () => {
    // The Next.js version decides Nextra's bundler flags.
    const root = site({
      scripts: { dev: "next dev", build: "next build" },
      dependencies: { next: "15.5.0", nextra: "4.6.0" },
    })
    const manifest = path.join(root, "package.json")
    const errors: unknown[] = []
    const io = {
      out: () => {},
      error: (value: unknown) => errors.push(value),
      confirm: async () => {
        const changed = JSON.parse(fs.readFileSync(manifest, "utf8"))
        changed.dependencies.next = "16.4.6"
        fs.writeFileSync(manifest, JSON.stringify(changed))
        return true
      },
    }
    expect(await runCommand(["init"], io, root)).toBe(1)
    expect(errors.map(String).join("\n")).toContain(
      "the site changed after cudoc init planned its changes",
    )
    expect(fs.existsSync(path.join(root, "cudoc.config.mjs"))).toBe(false)
  })

  it.each([undefined, "next"])(
    "replans from the original host option %s if detection changes",
    (host) => {
      const root = site()
      const plan = planInit(root, host, { agents: "AGENTS.md" })
      fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({
          ...STARTER,
          dependencies: { ...STARTER.dependencies, nextra: "4.6.0" },
        }),
      )
      expect(planInit(root).host).toBe("nextra")
      const before = snapshot(root)
      if (host) {
        applyInit(root, plan)
        expect(read(root, "cudoc.config.mjs")).toBe(NEXT_CONFIG)
        expect(read(root, "AGENTS.md")).toBe(agentInstructions("npm"))
      } else {
        expect(() => applyInit(root, plan)).toThrow(RERUN)
        expect(snapshot(root)).toEqual(before)
      }
    },
  )

  it("aborts when replanning fails", () => {
    const root = site()
    const plan = planInit(root)
    fs.unlinkSync(path.join(root, "package.json"))
    const before = snapshot(root)
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(snapshot(root)).toEqual(before)
  })

  it("asks nothing when there is a conflict or nothing to change", async () => {
    const asked: string[] = []
    const io = {
      out: () => {},
      error: () => {},
      confirm: async (question: string) => {
        asked.push(question)
        return true
      },
    }
    const conflicted = site({
      ...STARTER,
      scripts: { ...STARTER.scripts, collect: "node collect.mjs" },
    })
    expect(await runCommand(["init"], io, conflicted)).toBe(1)
    const done = site()
    await run(done, ["--yes"])
    expect(await runCommand(["init"], io, done)).toBe(0)
    expect(asked).toEqual([])
  })

  it("leaves an app's own dev and build to the reader beside VitePress's docs scripts", async () => {
    // `npx vitepress init` in an existing Vite app adds docs:dev and
    // docs:build beside the app's own scripts.
    const plan = await planInit(
      site(
        {
          ...VITEPRESS_STARTER,
          scripts: {
            ...VITEPRESS_STARTER.scripts,
            dev: "vite",
            build: "vite build",
          },
        },
        VITEPRESS_FILES,
      ),
    )
    for (const name of ["dev", "build"])
      expect(
        plan.scripts.find((s) => s.name === name),
        name,
      ).toMatchObject({
        action: "manual",
      })
  })

  it("keeps a CRLF package.json's line endings, indentation and byte order mark", async () => {
    const root = site()
    const text = `\uFEFF${JSON.stringify(STARTER, null, 4).replace(/\n/g, "\r\n")}\r\n`
    fs.writeFileSync(path.join(root, "package.json"), text)
    applyInit(root, await planInit(root))
    const written = read(root, "package.json")
    expect(written.startsWith('\uFEFF{\r\n    "name"')).toBe(true)
    expect(written.replace(/\r\n/g, "")).not.toContain("\n")
    expect(JSON.parse(written.slice(1)).scripts.collect).toBe(
      "cudoc collect --config cudoc.config.mjs",
    )
  })
})

describe("cudoc init on the other hosts", () => {
  it("sets up unconfirmed Docusaurus config without placing the examples", async () => {
    const root = site(
      {
        scripts: { start: "docusaurus start", build: "docusaurus build" },
        dependencies: { "@docusaurus/core": "3.9.2" },
      },
      {
        "docs/intro.md": "# Intro\n",
        "docusaurus.config.ts": "export default {}\n",
      },
    )
    const result = await run(root, ["--yes"])
    expect(result.code).toBe(0)
    expect(read(root, "cudoc.config.mjs")).toBe(DOCUSAURUS_CONFIG)
    expect(JSON.parse(read(root, "package.json")).scripts).toEqual({
      start: "cudoc dev --config cudoc.config.mjs -- docusaurus start",
      build: "npm run collect && npm run check && docusaurus build",
      collect: "cudoc collect --config cudoc.config.mjs",
      check: "cudoc check --config cudoc.config.mjs",
    })
    expect(fs.existsSync(path.join(root, "docs/cudoc-example"))).toBe(false)
    expect(result.out).toContain("--- index.md ---")
    expect(result.out).toContain('"postcss-selector-parser": "7.1.6"')
    expect(result.out).toContain(
      "--- docusaurus.config.ts (merge into the file, keeping the site's other settings) ---",
    )
    expect(result.out).toContain(
      "--- src/css/custom.css (add at the top of the file) ---",
    )
    expect(result.out).not.toContain("Check the first embed")
    expect(read(root, "docs/intro.md")).toBe("# Intro\n")
    expect(read(root, "docusaurus.config.ts")).toBe("export default {}\n")
  })

  it.each([false, true])(
    "reads Nextra's docs starter when src/content already exists: %s",
    (existing) => {
      const root = site(
        {
          scripts: { dev: "next --turbopack", build: "next build" },
          dependencies: {
            next: "15.5.0",
            nextra: "4.6.0",
            "nextra-theme-docs": "4.6.0",
          },
        },
        {
          ...(existing ? { "src/content/index.mdx": "# Home\n" } : {}),
          "src/app/layout.jsx": "export default 1\n",
          "src/app/docs/[[...mdxPath]]/page.jsx": "",
          "next.config.mjs": NEXTRA_STARTER_CONFIG,
        },
      )
      const plan = planInit(root, undefined, { agents: "AGENTS.md" })
      expect(plan.host).toBe("nextra")
      expect(plan.files[0]!.content).toContain(
        'sourceRoot: "src/content",\n  routeBase: "/docs",',
      )
      expect(plan.hostFiles.map((file) => [file.file, file.placement])).toEqual(
        [
          ["next.config.mjs", "merge"],
          ["src/app/layout.jsx", "top"],
        ],
      )
      expect(plan.hostFiles[0]!.content).toContain('sourceRoot: "src/content"')
      expect(plan.scripts.find((s) => s.name === "dev")).toMatchObject({
        value: "cudoc dev --config cudoc.config.mjs -- next dev",
        before: "next --turbopack",
      })
      expect(plan.firstPage?.url).toBe(
        "http://localhost:3000/docs/cudoc-example",
      )
      expect(plan.firstPage?.source).toBe(
        "src/content/cudoc-example/reference.md",
      )
      applyInit(root, plan)
      expect(read(root, "src/content/cudoc-example/index.md")).toContain(
        "sources: [reference.md#limits]",
      )
      expect(read(root, "AGENTS.md")).toBe(agentInstructions("npm"))
    },
  )

  it("puts the App Router page where Next.js looks for it, beside a pages folder", async () => {
    const page = async (files: Record<string, string>) =>
      (await planInit(site(STARTER, files))).hostFiles[1]!
    // When routers coexist, the App Router can live beside Pages Router.
    expect(
      await page({ "src/pages/index.jsx": "", "src/app/layout.jsx": "" }),
    ).toMatchObject({
      file: "src/app/cudoc-example/page.jsx",
      content: expect.stringContaining(
        '"../../../docs/cudoc-example/index.md"',
      ),
    })
    // The root app wins over src/app, as Next.js reads it.
    expect(
      (await page({ "app/layout.jsx": "", "src/app/layout.jsx": "" })).file,
    ).toBe("app/cudoc-example/page.jsx")
    expect(
      (await page({ "pages/index.jsx": "", "app/layout.jsx": "" })).file,
    ).toBe("app/cudoc-example/page.jsx")
    // The page init printed on an earlier run keeps the example route.
    const again = await planInit(
      site(STARTER, {
        "app/layout.jsx": "",
        "app/cudoc-example/page.jsx":
          'import Page from "../../docs/cudoc-example/index.md"\n\nexport default Page\n',
      }),
    )
    expect(again.firstPage?.url).toBe("http://localhost:3000/cudoc-example")
    expect(again.hostFiles.map((file) => file.file)).toEqual(["next.config.ts"])
    // The existing /guide page uses a different name.
    const taken = await planInit(
      site(STARTER, { "pages/guide.jsx": "", "app/layout.jsx": "" }),
    )
    expect(taken.hostFiles[1]!.file).toBe("app/cudoc-example/page.jsx")
    expect(taken.firstPage?.url).toBe("http://localhost:3000/cudoc-example")
    const nextra = await planInit(
      site(
        { dependencies: { next: "15.5.0", nextra: "4.6.0" } },
        { "app/layout.jsx": "", "src/app/layout.jsx": "" },
      ),
    )
    expect(nextra.hostFiles[1]!.file).toBe("app/layout.jsx")
    // A Nextra site that names no TypeScript gets 7 through twoslash, which
    // Nextra 4.6 does not build with.
    expect(nextra.notes.join("\n")).toContain(
      "npm install --save-dev typescript@6",
    )
    const typed = await planInit(
      site(
        {
          dependencies: { next: "15.5.0", nextra: "4.6.0" },
          devDependencies: { typescript: "6.0.3" },
        },
        { "app/layout.jsx": "" },
      ),
    )
    expect(typed.notes.join("\n")).not.toContain("typescript@6")
    // In the site's own package manager.
    const pnpm = await planInit(
      site(
        {
          dependencies: { next: "15.5.0", nextra: "4.6.0" },
          packageManager: "pnpm@10.0.0",
        },
        { "app/layout.jsx": "" },
      ),
    )
    expect(pnpm.notes.join("\n")).toContain("run pnpm add -D typescript@6 ")
    expect(pnpm.notes.join("\n")).not.toContain("npm install --save-dev")
  })

  it.each([
    "app/cudoc-example/page.jsx",
    "pages/cudoc-example/index.mdx",
    "pages/02.cudoc-example.jsx",
    "app/(docs)/cudoc-example/page.jsx",
    "app/(docs)/@preview/(group)/cudoc-example/page.jsx",
    "public/cudoc-example",
  ])(
    "leaves the example page to the reader when %s uses its name",
    async (occupied) => {
      const root = site(STARTER, {
        "pages/guide.jsx": "export default function Guide() {}\n",
        "app/layout.jsx": "",
        [occupied]: "# Another guide\n",
      })
      const plan = await planInit(root)
      expect(plan.hostFiles.map((file) => file.file)).toEqual([
        "next.config.ts",
      ])
      expect(plan.firstPage).toBeUndefined()
      const result = await run(root, ["--yes"])
      expect(result.code, result.errors).toBe(0)
      expect(result.out).toContain("Add a page at an unused App Router route")
      expect(result.out).not.toContain("Check the first embed:")
      expect(result.out).not.toContain("app/cudoc-example/page.jsx")
      expect(read(root, occupied)).toBe("# Another guide\n")
    },
  )

  it("writes nothing when the site changed while init waited for an answer", async () => {
    const root = site()
    const plan = await planInit(root)
    fs.writeFileSync(path.join(root, "cudoc.config.mjs"), "// mine\n")
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(fs.readFileSync(path.join(root, "cudoc.config.mjs"), "utf8")).toBe(
      "// mine\n",
    )
    fs.rmSync(path.join(root, "cudoc.config.mjs"))
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "package.json"), "utf8"),
    )
    manifest.scripts.dev = "next dev --port 4040"
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify(manifest))
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    // So is a kept configuration, which named the examples' folder.
    const configured = site(STARTER, {
      "cudoc.config.mjs": 'export default { sourceRoot: "docs" }\n',
    })
    const configuredPlan = await planInit(configured)
    fs.writeFileSync(
      path.join(configured, "cudoc.config.mjs"),
      'export default { sourceRoot: "handbook" }\n',
    )
    expect(() => applyInit(configured, configuredPlan)).toThrow(RERUN)
    expect(fs.existsSync(path.join(configured, "docs"))).toBe(false)
    // A script the plan keeps and runs is watched too.
    const kept = site({
      ...STARTER,
      scripts: {
        ...STARTER.scripts,
        collect: "cudoc collect --config cudoc.config.mjs",
      },
    })
    const keptPlan = await planInit(kept)
    const keptManifest = JSON.parse(
      fs.readFileSync(path.join(kept, "package.json"), "utf8"),
    )
    keptManifest.scripts.collect = "echo collect replaced"
    fs.writeFileSync(
      path.join(kept, "package.json"),
      JSON.stringify(keptManifest),
    )
    expect(() => applyInit(kept, keptPlan)).toThrow(RERUN)
    // And the examples a plan keeps and names as the first embed.
    const written = site()
    applyInit(written, await planInit(written))
    const manifestFile = path.join(written, "package.json")
    const scripts = JSON.parse(fs.readFileSync(manifestFile, "utf8"))
    delete scripts.scripts.check
    fs.writeFileSync(manifestFile, JSON.stringify(scripts))
    const writtenPlan = await planInit(written)
    fs.rmSync(path.join(written, "docs/cudoc-example/index.md"))
    expect(() => applyInit(written, writtenPlan)).toThrow(RERUN)
    // A Docusaurus configuration whose settings shaped the collection.
    const docusaurusSite = site(
      { devDependencies: { "@docusaurus/core": "3.10.2" } },
      { "docusaurus.config.js": "export default { future: { v4: false } }\n" },
    )
    const docusaurusPlan = await planInit(docusaurusSite)
    fs.writeFileSync(
      path.join(docusaurusSite, "docusaurus.config.js"),
      "export default { future: { v4: true } }\n",
    )
    expect(() => applyInit(docusaurusSite, docusaurusPlan)).toThrow(RERUN)
    expect(fs.existsSync(path.join(docusaurusSite, "cudoc.config.mjs"))).toBe(
      false,
    )
    // One created while init waited counts as well.
    const bare = site({ devDependencies: { "@docusaurus/core": "3.10.2" } })
    const barePlan = await planInit(bare)
    fs.writeFileSync(
      path.join(bare, "docusaurus.config.mjs"),
      "export default { future: { v4: true } }\n",
    )
    expect(() => applyInit(bare, barePlan)).toThrow(RERUN)
    // Two names there from the start plan and apply as they are.
    const both = site(
      { devDependencies: { "@docusaurus/core": "3.10.2" } },
      {
        "docusaurus.config.js": "export default {}\n",
        "docusaurus.config.mjs": "export default {}\n",
      },
    )
    const bothPlan = await planInit(both)
    expect(() => applyInit(both, bothPlan)).not.toThrow()
    // An unrecorded filename still gets configuration to adapt by hand.
    const typed = await planInit(
      site(
        { devDependencies: { "@docusaurus/core": "3.10.2" } },
        {
          "docusaurus.config.mts": "export default { future: { v4: true } }\n",
        },
      ),
    )
    expect(typed.hostFiles[0]!.file).toBe("docusaurus.config.mts")
    expect(typed.files[0]!.content).toBe(DOCUSAURUS_CONFIG)
    expect(typed.notes.join("\n")).toContain("could not follow")
    // A configuration added under a recorded name also invalidates the plan.
    const other = site({ devDependencies: { "@docusaurus/core": "3.10.2" } })
    const otherPlan = await planInit(other)
    fs.writeFileSync(
      path.join(other, "docusaurus.config.ts"),
      "export default { future: { v4: true } }\n",
    )
    expect(() => applyInit(other, otherPlan)).toThrow(RERUN)
    // And a page added to the folder the examples were to fill.
    const empty = site()
    const emptyPlan = await planInit(empty)
    fs.mkdirSync(path.join(empty, "docs/cudoc-example"), { recursive: true })
    fs.writeFileSync(
      path.join(empty, "docs/cudoc-example/intro.md"),
      "# Intro\n",
    )
    expect(() => applyInit(empty, emptyPlan)).toThrow(RERUN)
    expect(
      fs.existsSync(path.join(empty, "docs/cudoc-example/reference.md")),
    ).toBe(false)
    expect(fs.existsSync(path.join(root, "cudoc.config.mjs"))).toBe(false)
  })

  it("prints the pins in the field each package manager reads", async () => {
    const printed = async (lock: string) =>
      describePlan(
        await planInit(
          site(
            { devDependencies: { "@docusaurus/core": "3.10.2" } },
            { [lock]: "" },
          ),
        ),
        false,
      )
    expect(await printed("package-lock.json")).toContain(
      'Merge these into the overrides of package.json, then install again:\n  {\n    "overrides": {',
    )
    // pnpm 11 and later read pins from pnpm-workspace.yaml alone, and a
    // site that names no version is taken to run a current pnpm.
    expect(await printed("pnpm-lock.yaml")).toContain(
      'Merge these into the overrides of pnpm-workspace.yaml, then install again:\n  overrides:\n    "',
    )
    const pnpm = async (version: string) =>
      describePlan(
        await planInit(
          site({
            packageManager: `pnpm@${version}`,
            devDependencies: { "@docusaurus/core": "3.10.2" },
          }),
        ),
        false,
      )
    expect(await pnpm("11.0.0")).toContain("overrides of pnpm-workspace.yaml")
    expect(await pnpm("10.20.0")).toContain(
      'Merge these into the pnpm.overrides of package.json, then install again:\n  {\n    "pnpm": {\n      "overrides": {',
    )
    expect(await printed("yarn.lock")).toContain(
      'Merge these into the resolutions of package.json, then install again:\n  {\n    "resolutions": {',
    )
  })

  it("runs a yarn site's scripts with yarn run, since yarn check is Yarn's own", async () => {
    const plan = await planInit(site(STARTER, { "yarn.lock": "" }))
    expect(plan.scripts.find((s) => s.name === "build")!.value).toBe(
      "yarn run collect && yarn run check && next build",
    )
  })

  it.each([
    ["the classic starter", "docusaurus.config.js", DOCUSAURUS_STARTER_CONFIG],
    [
      "the classic TypeScript starter",
      "docusaurus.config.ts",
      DOCUSAURUS_TS_STARTER_CONFIG,
    ],
    [
      "the printed merge with the starter flag kept",
      "docusaurus.config.js",
      DOCUSAURUS_HOST_CONFIG.replace(
        "export default {\n",
        "export default {\n  future: { v4: true },\n",
      ),
    ],
    [
      "the printed merge with the starter flag kept and Faster disabled",
      "docusaurus.config.js",
      DOCUSAURUS_HOST_CONFIG.replace(
        "export default {\n",
        "export default {\n  future: { v4: true, faster: false },\n",
      ),
    ],
  ])("turns off MDX 1 compatibility for %s", async (_name, file, config) => {
    const manifest = { dependencies: { "@docusaurus/core": "3.10.2" } }
    const root = site(manifest, { [file]: config })
    const plan = await planInit(root)
    expect(plan.files[0]!.content).toContain(
      "mdx1Compat: { comments: false, admonitions: false, headingIds: false },",
    )
    expect(plan.notes.join("\n")).toContain(
      `${file} disables MDX 1 compatibility through future.v4`,
    )
    expect(plan.notes.join("\n")).not.toContain("could not follow")
    applyInit(root, plan)
    expect(read(root, file)).toBe(config)
    expect(changesSomething(await planInit(root))).toBe(false)

    const kept = site(manifest, {
      [file]: config,
      "cudoc.config.mjs": DOCUSAURUS_CONFIG,
    })
    expect((await planInit(kept)).notes.join("\n")).toContain(
      "If you change those options in a kept cudoc.config.mjs to match, update its compilerId",
    )
  })

  it.each([
    [
      "a reassignment before the starter export",
      DOCUSAURUS_STARTER_CONFIG.replace(
        "export default config;",
        "config.future.v4 = false;\nexport default config;",
      ),
    ],
    [
      "a false declaration reassigned to true",
      "const config = { future: { v4: false } }; config.future.v4 = true; export default config",
    ],
    [
      "an export expression",
      "export default { future: { v4: true } } && { future: { v4: false } }",
    ],
    ["a custom literal", "export default { future: { v4: true } }\n"],
    [
      "an explicit compatibility override",
      "export default { future: { v4: true }, markdown: { mdx1Compat: { headingIds: true } } }\n",
    ],
  ])(
    "prints the manual Docusaurus compatibility step for %s",
    async (_name, config) => {
      const root = site(
        { dependencies: { "@docusaurus/core": "3.10.2" } },
        { "docusaurus.config.js": config },
      )
      const plan = await planInit(root)
      expect(plan.files[0]!.content).toBe(DOCUSAURUS_CONFIG)
      expect(describePlan(plan, false)).toContain(
        "match markdownConfig.mdx1Compat in cudoc.config.mjs to what they make Docusaurus use",
      )
      applyInit(root, plan)
      expect(read(root, "docusaurus.config.js")).toBe(config)
    },
  )

  it.each([
    ["15.5.29", "next dev", "next build"],
    ["16.4.6", "next dev --webpack", "next build --webpack"],
    ["^15.5.29", "next dev", "next build"],
    ["~16.4.6", "next dev --webpack", "next build --webpack"],
  ])(
    "sets the bundler commands for Nextra on Next.js %s",
    async (next, dev, build) => {
      const root = site({
        scripts: { dev: "next --turbopack", build: "next build" },
        dependencies: { next, nextra: "4.6.0" },
      })
      const plan = await planInit(root)
      expect(plan.scripts.slice(2)).toEqual([
        {
          name: "dev",
          before: "next --turbopack",
          action: "change",
          value: `cudoc dev --config cudoc.config.mjs -- ${dev}`,
        },
        {
          name: "build",
          before: "next build",
          action: "change",
          value: `npm run collect && npm run check && ${build}`,
        },
      ])
      applyInit(root, plan)
      expect(changesSomething(await planInit(root))).toBe(false)
    },
  )

  it.each([
    {
      host: "nextra",
      next: "<16",
      dev: "next --turbopack",
      next16: "next dev --webpack and next build --webpack",
    },
    {
      host: "nextra",
      next: "^15.5.29 || ^16.4.6",
      dev: "next --turbopack",
      next16: "next dev --webpack and next build --webpack",
    },
    {
      host: "next",
      next: "latest",
      dev: "next dev",
      next16: "next dev and next build (Turbopack by default)",
    },
    {
      host: "next",
      next: ">=15.5.29 <17",
      dev: "next dev",
      next16: "next dev and next build (Turbopack by default)",
    },
  ])(
    "preserves $host scripts for the Next.js range $next",
    async ({ host, next, dev, next16 }) => {
      const scripts = { dev, build: "next build" }
      const root = site({
        scripts,
        dependencies: {
          next,
          ...(host === "nextra" ? { nextra: "4.6.0" } : {}),
        },
      })
      const plan = await planInit(root)
      expect(plan.scripts.slice(2)).toMatchObject([
        { name: "dev", before: dev, action: "manual" },
        { name: "build", before: scripts.build, action: "manual" },
      ])
      expect(plan.firstPage).toBeUndefined()
      const result = await run(root, ["--yes"])
      expect(result.code, result.errors).toBe(0)
      expect(result.out).toContain(
        "For Next.js 15, use next dev and next build",
      )
      expect(result.out).toContain(`For Next.js 16, use ${next16}`)
      expect(JSON.parse(read(root, "package.json")).scripts).toMatchObject(
        scripts,
      )
    },
  )

  it("checks the Next.js version again before writing the planned scripts", async () => {
    const root = site(STARTER)
    const plan = await planInit(root)
    fs.writeFileSync(
      path.join(root, "package.json"),
      read(root, "package.json").replace('"16.4.6"', '"<16"'),
    )
    const before = snapshot(root)
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(snapshot(root)).toEqual(before)
  })

  it("adds VitePress's dev and build beside the starter's own scripts, with the shared markdown.mjs", async () => {
    const root = site(VITEPRESS_STARTER, VITEPRESS_FILES)
    const result = await run(root, ["--yes"])
    expect(result.code).toBe(0)
    expect(read(root, "markdown.mjs")).toBe(VITEPRESS_MARKDOWN)
    expect(JSON.parse(read(root, "package.json")).scripts).toMatchObject({
      "docs:dev": "vitepress dev docs",
      "docs:build": "vitepress build docs",
      dev: "cudoc dev --config cudoc.config.mjs --restart -- vitepress dev docs",
      build: "npm run collect && npm run check && vitepress build docs",
    })
    expect(result.out).toContain('docs:dev: kept "vitepress dev docs"')
    expect(result.out).toContain(
      "--- docs/.vitepress/theme/index.js (a new file) ---",
    )
  })

  it("reads ./docs, typed after the ./ vitepress init prefills, as docs", async () => {
    const root = site(
      {
        ...VITEPRESS_STARTER,
        scripts: {
          "docs:dev": "vitepress dev ./docs",
          "docs:build": "vitepress build ./docs",
          "docs:preview": "vitepress preview ./docs",
        },
      },
      VITEPRESS_FILES,
    )
    const result = await run(root, ["--yes"])
    expect(result.code).toBe(0)
    expect(read(root, "markdown.mjs")).toBe(VITEPRESS_MARKDOWN)
    expect(JSON.parse(read(root, "package.json")).scripts).toEqual({
      "docs:dev": "vitepress dev ./docs",
      "docs:build": "vitepress build ./docs",
      "docs:preview": "vitepress preview ./docs",
      collect: "cudoc collect --config cudoc.config.mjs",
      check: "cudoc check --config cudoc.config.mjs",
      dev: "cudoc dev --config cudoc.config.mjs --restart -- vitepress dev docs",
      build: "npm run collect && npm run check && vitepress build docs",
    })
    expect(result.out).toContain('docs:dev: kept "vitepress dev ./docs"')
    expect(result.out).toContain("open http://localhost:5173/cudoc-example/")
  })

  it("names the VitePress scripts that differ from the starter's", async () => {
    const root = site(
      {
        ...VITEPRESS_STARTER,
        scripts: {
          "docs:dev": "vitepress dev docs --port 5174",
          "docs:build": "vitepress build docs",
        },
      },
      VITEPRESS_FILES,
    )
    const { out } = await run(root, ["--yes"])
    expect(out).toContain(
      'docs:dev is "vitepress dev docs --port 5174" instead of "vitepress dev docs", docs:preview is missing instead of "vitepress preview docs"',
    )
    expect(out).not.toContain("docs:build is")
  })

  it("recognizes the VitePress 1.6.4 default-theme config with a custom title and description", async () => {
    const config = VITEPRESS_STARTER_CONFIG.replace(
      '"My docs"',
      JSON.stringify('An "Example" with \\ in its title'),
    ).replace('"A VitePress Site"', JSON.stringify("Line 1\nLine 2"))
    const root = site(VITEPRESS_STARTER, {
      ...VITEPRESS_FILES,
      "docs/.vitepress/config.mjs": config,
    })
    const result = await run(root, ["--yes"])
    expect(result.code, result.errors).toBe(0)
    expect(read(root, "markdown.mjs")).toBe(VITEPRESS_MARKDOWN)
    expect(read(root, "docs/.vitepress/config.mjs")).toBe(config)
    expect(result.out).toContain("open http://localhost:5173/cudoc-example/")
  })

  it.each([
    {
      label: "a missing preview script",
      scripts: {
        "docs:dev": "vitepress dev docs",
        "docs:build": "vitepress build docs",
      },
      files: VITEPRESS_FILES,
    },
    {
      label: "a customized docs script",
      scripts: {
        ...VITEPRESS_STARTER.scripts,
        "docs:dev": "vitepress dev docs --port 5174",
      },
      files: VITEPRESS_FILES,
    },
    {
      label: "a different docs root",
      scripts: {
        "docs:dev": "vitepress dev website",
        "docs:build": "vitepress build website",
        "docs:preview": "vitepress preview website",
      },
      files: { "website/.vitepress/config.mjs": "export default {}\n" },
    },
    {
      label: "scripts for docs without a config there",
      scripts: VITEPRESS_STARTER.scripts,
      files: { ".vitepress/config.mjs": "export default {}\n" },
    },
    {
      label: "an empty config beside the starter scripts",
      scripts: VITEPRESS_STARTER.scripts,
      files: { "docs/.vitepress/config.mjs": "export default {}\n" },
    },
    {
      label: "a one-line config beside the starter scripts",
      scripts: VITEPRESS_STARTER.scripts,
      files: {
        "docs/.vitepress/config.mjs":
          'import { defineConfig } from "vitepress"\n\nexport default defineConfig({ title: "My docs" })\n',
      },
    },
    {
      label: "a title escape the generator never writes",
      scripts: VITEPRESS_STARTER.scripts,
      files: {
        "docs/.vitepress/config.mjs": VITEPRESS_STARTER_CONFIG.replace(
          '"My docs"',
          String.raw`"My \docs"`,
        ),
      },
    },
    {
      label: "a configured source directory",
      scripts: VITEPRESS_STARTER.scripts,
      files: {
        "docs/.vitepress/config.mjs": 'export default { srcDir: "pages" }\n',
      },
    },
    {
      label: "an imported configuration",
      scripts: VITEPRESS_STARTER.scripts,
      files: {
        "docs/.vitepress/config.mjs":
          'import common from "./common.mjs"\nexport default common\n',
      },
    },
  ])(
    "prints the path-dependent setup for $label",
    async ({ scripts, files }) => {
      const root = site(
        { ...VITEPRESS_STARTER, scripts },
        files as Record<string, string>,
      )
      const before = snapshot(root)
      const plan = await planInit(root)
      expect(plan.files).toHaveLength(4)
      expect(plan.files.every((file) => file.action === "print")).toBe(true)
      expect(plan.scripts).toHaveLength(4)
      expect(plan.scripts.every((script) => script.action === "manual")).toBe(
        true,
      )
      expect(plan.firstPage).toBeUndefined()
      expect(changesSomething(plan)).toBe(false)
      const result = await run(root, ["--yes"])
      expect(result.code).toBe(0)
      expect(result.out).toContain("Set up VitePress's paths by hand")
      expect(result.out).toContain(
        "add the reference-checking instructions by hand",
      )
      expect(result.out).not.toContain("cudoc init --agents writes")
      expect(result.out).toContain(guideUrl("vitepress"))
      expect(snapshot(root)).toEqual(before)
      const agents = await run(root, ["--agents", "--yes"])
      expect(agents.code, agents.errors).toBe(0)
      expect(agents.out).toContain("--- AGENTS.md ---")
      expect(snapshot(root)).toEqual(before)
    },
  )

  it("checks the VitePress starter scripts again before applying the plan", async () => {
    const root = site(VITEPRESS_STARTER, VITEPRESS_FILES)
    const plan = await planInit(root)
    const manifest = JSON.parse(read(root, "package.json"))
    delete manifest.scripts["docs:preview"]
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify(manifest))
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(fs.existsSync(path.join(root, "cudoc.config.mjs"))).toBe(false)
  })

  it("prints the shared Markdown import relative to the VitePress config", async () => {
    for (const [file, from] of [
      ["docs/.vitepress/config.mts", "../../markdown.mjs"],
      ["docs/.vitepress/config/index.ts", "../../../markdown.mjs"],
    ] as const) {
      const root = site(
        { devDependencies: { vitepress: "1.6.4" } },
        { [file]: "export default {}\n" },
      )
      const plan = await planInit(root)
      expect(plan.hostFiles[0]!.content).toContain(`from "${from}"`)
      expect(
        path.posix.normalize(path.posix.join(path.posix.dirname(file), from)),
      ).toBe(plan.files.find((f) => f.file.endsWith("markdown.mjs"))!.file)
    }
  })

  it("prints Eleventy code in the module format of the configuration it names", async () => {
    const eleventy = { devDependencies: { "@11ty/eleventy": "3.1.2" } }
    const cases: [object, string, "commonjs" | "module"][] = [
      [eleventy, "eleventy.config.cjs", "commonjs"],
      [eleventy, ".eleventy.js", "commonjs"],
      [{ ...eleventy, type: "module" }, "eleventy.config.js", "module"],
      [eleventy, "eleventy.config.mjs", "module"],
    ]
    for (const [manifest, file, format] of cases) {
      const root = site(manifest, { [file]: "" })
      const [host] = (await planInit(root)).hostFiles
      expect(host!.file).toBe(file)
      const parsed = spawnSync(
        process.execPath,
        [`--input-type=${format}`, "--check"],
        { input: host!.content, encoding: "utf8" },
      )
      expect(parsed.stderr).toBe("")
      expect(parsed.status).toBe(0)
    }
  })

  it("tells a CommonJS next.config.js to become a module before the merge", async () => {
    const cjs = await planInit(
      site(STARTER, { "next.config.js": "module.exports = {}\n" }),
    )
    expect(cjs.notes.join("\n")).toContain("rename it next.config.mjs")
    const esm = await planInit(
      site(
        { ...STARTER, type: "module" },
        { "next.config.js": "export default {}\n" },
      ),
    )
    expect(esm.notes.join("\n")).not.toContain("rename it next.config.mjs")
    // mdx-components.ts counts as the file Next.js needs.
    const typed = await planInit(site(STARTER, { "mdx-components.ts": "" }))
    expect(typed.notes.join("\n")).not.toContain("Add mdx-components.jsx")
  })

  it("preserves Eleventy's starter home and prints a merge that keeps content", async () => {
    const home = "<h1>Existing home</h1>\n"
    const root = site(
      {
        type: "module",
        scripts: {
          start: "npx @11ty/eleventy --serve --quiet",
          build: "npx @11ty/eleventy",
        },
        devDependencies: { "@11ty/eleventy": "3.1.2" },
      },
      {
        "eleventy.config.js": ELEVENTY_STARTER_CONFIG,
        "content/index.njk": home,
      },
    )
    const plan = await planInit(root)
    const merge = plan.hostFiles[0]!
    expect(merge.file).toBe("eleventy.config.js")
    expect(merge.content).toContain('input: "content"')
    expect(merge.content).toContain('includes: "../_includes"')
    expect(merge.content).toContain('htmlTemplateEngine: "njk"')
    expect(merge.content).toContain("markdownTemplateEngine: false")
    expect(merge.content).toContain("eleventyConfig.addPlugin(feedPlugin,")
    expect(merge.content).toContain(
      'createRenderer(loadLibrary(".cudoc/documents"))',
    )
    expect(plan.firstPage?.url).toBe("http://localhost:8080/cudoc-example/")
    expect(merge.content).toContain('styles.css": "cudoc.css"')
    expect(plan.notes.join("\n")).toContain(
      '<link rel="stylesheet" href="/cudoc.css">',
    )
    applyInit(root, plan)
    expect(read(root, "eleventy.config.js")).toBe(ELEVENTY_STARTER_CONFIG)
    expect(read(root, "content/index.njk")).toBe(home)
    expect(read(root, "cudoc.config.mjs")).toBe(
      ELEVENTY_CONFIG.replace(
        'sourceRoot: "docs",',
        'sourceRoot: "content",\n  exclude: ["./about.md", "blog/fifthpost.md"],',
      ),
    )
    expect(read(root, "markdown.mjs")).toBe(ELEVENTY_MARKDOWN)
    expect(read(root, "content/cudoc-example/reference.md")).toContain(
      EXAMPLE_SENTENCE,
    )
    expect(read(root, "content/cudoc-example/index.md")).toContain(
      "sources: [reference.md#limits]",
    )
    expect(JSON.parse(read(root, "package.json")).scripts).toMatchObject({
      start: "npx @11ty/eleventy --serve --quiet",
      dev: "cudoc dev --config cudoc.config.mjs --restart -- eleventy --serve",
      build: "npm run collect && npm run check && eleventy",
    })
    fs.writeFileSync(path.join(root, merge.file), merge.content)
    const again = await planInit(root)
    expect(again.firstPage).toEqual(plan.firstPage)
    expect(again.hostFiles[0]!.content).toBe(merge.content)
    expect(changesSomething(again)).toBe(false)
  })

  it.each(["index.njk", "reference/index.md"])(
    "leaves an Eleventy example manual when %s shares a destination",
    (alias) => {
      const own = {
        "content/cudoc-example/index.md": "# Example\n",
        "content/cudoc-example/reference.md": "# Reference\n",
        [`content/cudoc-example/${alias}`]: "# Other page\n",
      }
      const root = site(
        {
          type: "module",
          scripts: {
            start: "npx @11ty/eleventy --serve --quiet",
            build: "npx @11ty/eleventy",
          },
          devDependencies: { "@11ty/eleventy": "3.1.7" },
        },
        { "eleventy.config.js": ELEVENTY_STARTER_CONFIG, ...own },
      )
      const plan = planInit(root, undefined, { agents: "AGENTS.md" })
      expect(plan.automaticIssue).toBe(
        "content/cudoc-example already uses the example name",
      )
      expect(plan.firstPage).toBeUndefined()
      expect(plan.files.find((file) => file.agents)?.action).toBe("print")
      applyInit(root, plan)
      expect(snapshot(root)).toMatchObject(own)
      expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
    },
  )

  it("gives Starlight's examples a title in front matter and writes its table stylesheet", async () => {
    const root = site(
      {
        ...STARLIGHT_STARTER,
        scripts: { ...STARLIGHT_STARTER.scripts, start: "astro dev" },
      },
      {
        "astro.config.mjs": STARLIGHT_STARTER_CONFIG,
        "src/content.config.ts": STARLIGHT_STARTER_CONTENT_CONFIG,
      },
    )
    await run(root, ["--yes"])
    expect(read(root, "src/styles/tables.css")).toBe(STARLIGHT_TABLES)
    expect(read(root, "src/content/docs/cudoc-example/reference.md")).toMatch(
      /^---\ntitle: Reference\n---\n/,
    )
    expect(JSON.parse(read(root, "package.json")).scripts).toMatchObject({
      dev: "cudoc dev --config cudoc.config.mjs -- astro dev",
      start: "astro dev",
    })
  })
})

describe("cudoc init's file destinations", () => {
  const destinations = [
    { file: "cudoc.config.mjs", content: NEXT_CONFIG },
    { file: "markdown.mjs", content: VITEPRESS_MARKDOWN },
    { file: "src/styles/tables.css" },
    { file: "docs/cudoc-example/reference.md" },
    { file: "AGENTS.md", content: "# Own\n" },
    { file: "package.json", content: JSON.stringify(STARTER) },
  ]

  const prepare = (file: string, content: string | undefined) => {
    const root =
      file === "markdown.mjs"
        ? site(VITEPRESS_STARTER, VITEPRESS_FILES)
        : file === "src/styles/tables.css"
          ? site(STARLIGHT_STARTER)
          : site()
    const link = path.join(
      root,
      content === undefined ? path.dirname(file) : file,
    )
    fs.mkdirSync(path.dirname(link), { recursive: true })
    if (file === "package.json") fs.unlinkSync(link)
    const targetIn = (folder: string, name: string) => {
      // Both possible targets have identical contents or are empty directories.
      const target = path.join(
        folder,
        content === undefined ? name : `${name}-${path.basename(file)}`,
      )
      if (content === undefined) fs.mkdirSync(target)
      else fs.writeFileSync(target, content)
      return target
    }
    const expectedLocation = (target: string) =>
      content === undefined
        ? path.join(fs.realpathSync(target), path.basename(file))
        : fs.realpathSync(target)
    const options = file === "AGENTS.md" ? { agents: file } : undefined
    return { root, link, options, targetIn, expectedLocation }
  }

  it.each(destinations)(
    "does not accept an outside destination for $file when planning",
    async ({ file, content }) => {
      const { root, link, options, targetIn } = prepare(file, content)
      const outside = site()
      fs.symlinkSync(targetIn(outside, "outside"), link)
      const before = [snapshot(root), snapshot(outside)]
      if (file === "docs/cudoc-example/reference.md" || file === "AGENTS.md") {
        const plan = await planInit(root, undefined, options)
        expect(plan.locations.has(file)).toBe(false)
        expect(plan.firstPage).toBeUndefined()
        expect(plan.files.filter((example) => example.unplaced)).toHaveLength(
          options ? 3 : 2,
        )
      } else {
        expect(() => planInit(root, undefined, options)).toThrow(
          `${file} does not resolve to a file inside the site's folder`,
        )
      }
      expect([snapshot(root), snapshot(outside)]).toEqual(before)
    },
  )

  describe.each(["inside", "outside"])(
    "after a link moves %s the site",
    (where) => {
      it.each(destinations)(
        "stops all writes when $file resolves elsewhere",
        async ({ file, content }) => {
          const { root, link, options, targetIn, expectedLocation } = prepare(
            file,
            content,
          )
          const other = where === "outside" ? site() : root
          const first = targetIn(root, "first")
          const second = targetIn(other, "second")
          fs.symlinkSync(first, link)
          const plan = await planInit(root, undefined, options)
          fs.unlinkSync(link)
          fs.symlinkSync(second, link)
          const before = [snapshot(root), snapshot(other)]

          const protectedFile =
            file === "docs/cudoc-example/reference.md" || file === "AGENTS.md"
          if (protectedFile) {
            expect(plan.locations.has(file)).toBe(false)
            expect(plan.firstPage).toBeUndefined()
            applyInit(root, plan)
            expect(fs.readlinkSync(link)).toBe(second)
            expect(
              content === undefined
                ? fs.readdirSync(second)
                : fs.readFileSync(second, "utf8"),
            ).toEqual(content === undefined ? [] : content)
            return
          }
          expect(plan.locations.get(file)).toBe(expectedLocation(first))
          expect(() => applyInit(root, plan)).toThrow(RERUN)
          expect([snapshot(root), snapshot(other)]).toEqual(before)
        },
      )
    },
  )
})

describe("cudoc init's example documents", () => {
  it("keeps a VitePress example beside reference/index.md, which has its own URL", () => {
    const root = site(VITEPRESS_STARTER, {
      ...VITEPRESS_FILES,
      "docs/cudoc-example/index.md": "# Example\n",
      "docs/cudoc-example/reference.md": "# Reference\n",
      "docs/cudoc-example/reference/index.md": "# Other page\n",
    })
    const plan = planInit(root, undefined, { agents: "AGENTS.md" })
    expect(plan.firstPage?.url).toBe("http://localhost:5173/cudoc-example/")
    expect(plan.files.find((file) => file.agents)?.action).toBe("create")
  })

  it("leaves a differently cased fallback directory unassigned", async () => {
    const root = site(STARTER, { "docs/own.md": "# Own\n" })
    fs.mkdirSync(path.join(root, "docs/Cudoc-Example"))
    const plan = await planInit(root)
    expect(plan.firstPage).toBeUndefined()
    expect(plan.files.filter((file) => file.unplaced)).toHaveLength(2)
  })

  it("stops all writes when a differently cased fallback directory appears", async () => {
    const root = site(STARTER, { "docs/own.md": "# Own\n" })
    const plan = await planInit(root)
    fs.mkdirSync(path.join(root, "docs/Cudoc-Example"))
    const before = snapshot(root)
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(snapshot(root)).toEqual(before)
  })

  it.each(["missing", "custom"])(
    "leaves Starlight example locations undecided when the content config is %s",
    async (kind) => {
      const root = site(STARLIGHT_STARTER, {
        "astro.config.mjs": STARLIGHT_HOST_CONFIG,
        ...(kind === "custom"
          ? { "src/content.config.ts": "export const collections = {}\n" }
          : {}),
      })
      const plan = await planInit(root)
      expect(plan.firstPage).toBeUndefined()
      expect(plan.files.filter((file) => file.unplaced)).toHaveLength(2)
      applyInit(root, plan)
      expect(read(root, "src/styles/tables.css")).toBe(STARLIGHT_TABLES)
    },
  )

  it("prints examples without a destination when the example folder is a link inside the site", async () => {
    const root = site(STARTER, { "docs/own.md": "# Own\n" })
    fs.mkdirSync(path.join(root, "shared"))
    fs.symlinkSync("../shared", path.join(root, "docs/cudoc-example"))
    const plan = await planInit(root)
    expect(plan.firstPage).toBeUndefined()
    expect(describePlan(plan, false)).toContain(
      "symbolic link at docs/cudoc-example",
    )
    expect(plan.files.filter((file) => file.unplaced)).toHaveLength(2)
  })

  it.each(["index.mdx", "Reference.MDX"])(
    "does not place a fallback pair over %s with the same document ID",
    async (name) => {
      const root = site(STARTER, {
        "docs/own.md": "# Own\n",
        [`docs/cudoc-example/${name}`]: "# Existing\n",
      })
      const plan = await planInit(root)
      expect(plan.firstPage).toBeUndefined()
      expect(plan.files.filter((file) => file.unplaced)).toHaveLength(2)
    },
  )

  it("rechecks a fallback document ID that another Markdown format can occupy after planning", async () => {
    const root = site(STARTER, { "docs/own.md": "# Own\n" })
    const plan = await planInit(root)
    fs.mkdirSync(path.join(root, "docs/cudoc-example"))
    fs.writeFileSync(
      path.join(root, "docs/cudoc-example/index.mdx"),
      "# Existing\n",
    )
    const before = snapshot(root)
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(snapshot(root)).toEqual(before)
  })

  it.each([
    { index: false, reference: true },
    { index: true, reference: false },
  ])(
    "leaves the example folder unassigned when its index exists: $index, reference exists: $reference",
    async ({ index, reference }) => {
      const root = site(STARTER, {
        "docs/own.md": "# Own\n",
        ...(index
          ? { "docs/cudoc-example/index.md": "# Existing index\n" }
          : {}),
        ...(reference
          ? { "docs/cudoc-example/reference.md": "# Existing reference\n" }
          : {}),
      })
      const before = snapshot(root)
      const plan = await planInit(root)
      expect(plan.firstPage).toBeUndefined()
      const out = describePlan(plan, false)
      expect(out).toContain("already uses the example name")
      expect(
        plan.files.filter((file) => file.unplaced).map((file) => file.file),
      ).toEqual(["reference.md", "index.md"])
      applyInit(root, plan)
      expect(snapshot(root)).toMatchObject(
        Object.fromEntries(
          Object.entries(before).filter(([file]) => file.startsWith("docs/")),
        ),
      )
    },
  )

  it("takes both files in the example folder as the examples, whatever they say", async () => {
    const own = {
      "docs/cudoc-example/index.md": "# Existing index\n",
      "docs/cudoc-example/reference.md": "# Existing reference\n",
    }
    const root = site(STARTER, { "docs/own.md": "# Own\n", ...own })
    const plan = await planInit(root, undefined, { agents: "AGENTS.md" })
    expect(plan.automaticIssue).toBeUndefined()
    expect(plan.firstPage).toEqual({
      script: "dev",
      url: "http://localhost:3000/cudoc-example",
      refresh: true,
      source: "docs/cudoc-example/reference.md",
    })
    expect(
      plan.files
        .filter((file) => file.file.startsWith("docs/"))
        .map(({ file, action }) => [file, action]),
    ).toEqual([
      ["docs/cudoc-example/reference.md", "keep"],
      ["docs/cudoc-example/index.md", "keep"],
    ])
    const out = describePlan(plan, false)
    expect(out).toContain("open http://localhost:3000/cudoc-example.")
    expect(out).not.toContain(EXAMPLE_SENTENCE)
    applyInit(root, plan)
    expect(snapshot(root)).toMatchObject(own)
    expect(read(root, "AGENTS.md")).toBe(agentInstructions("npm"))
  })

  it("recognizes the example pair in the example folder after its text changes", async () => {
    const root = site(STARTER, { "docs/own.md": "# Own\n" })
    const initial = await planInit(root)
    const folder = path.join(root, "docs/cudoc-example")
    expect(initial.firstPage?.source).toBe("docs/cudoc-example/reference.md")
    applyInit(root, initial)

    const placed = await planInit(root)
    expect(placed.firstPage).toMatchObject({
      source: "docs/cudoc-example/reference.md",
      sentence: EXAMPLE_SENTENCE,
    })
    expect(
      placed.files
        .filter((file) => file.file.endsWith(".md"))
        .map((file) => file.action),
    ).toEqual(["keep", "keep"])

    fs.appendFileSync(path.join(folder, "reference.md"), "\nAdditional text\n")
    const edited = await planInit(root)
    expect(edited.firstPage).toEqual({
      ...placed.firstPage,
      sentence: undefined,
    })
    expect(edited.files.map(({ file, action }) => [file, action])).toEqual(
      placed.files.map(({ file, action }) => [file, action]),
    )
    const out = describePlan(edited, false)
    expect(out).toContain("open http://localhost:3000/cudoc-example.")
    expect(out).toContain(
      "Example files: docs/cudoc-example/index.md and docs/cudoc-example/reference.md.",
    )
    expect(out).not.toContain(EXAMPLE_SENTENCE)
  })

  it("stops before writing when an example destination becomes occupied", async () => {
    const root = site(STARTER, { "docs/own.md": "# Own\n" })
    const plan = await planInit(root)
    fs.mkdirSync(path.join(root, "docs/cudoc-example"))
    fs.writeFileSync(
      path.join(root, "docs/cudoc-example/index.md"),
      "# Existing index\n",
    )
    const before = snapshot(root)
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(snapshot(root)).toEqual(before)
  })

  it.each([
    "docs",
    "docs/cudoc-example",
    "docs/cudoc-example/index.md",
    "docs/cudoc-example/reference.md",
  ])(
    "prints both examples without placement when %s points outside",
    async (linked) => {
      const outside = site()
      const target = path.join(outside, "shared")
      const isPage = linked.endsWith(".md")
      if (isPage) fs.writeFileSync(target, "# Elsewhere\n")
      else fs.mkdirSync(target)
      const root = site(
        STARTER,
        linked === "docs" ? {} : { "docs/own.md": "# Own\n" },
      )
      if (isPage)
        fs.mkdirSync(path.dirname(path.join(root, linked)), { recursive: true })
      fs.symlinkSync(target, path.join(root, linked))
      const before = snapshot(outside)

      const result = await run(root, ["--yes"])
      expect(result.code, result.errors).toBe(0)
      expect(result.out).toContain(
        "Init cannot place the examples: symbolic link at",
      )
      expect(result.out).toContain("--- reference.md ---")
      expect(result.out).toContain("--- index.md ---")
      expect(result.out).not.toContain("Check the first embed")
      expect(snapshot(outside)).toEqual(before)
    },
  )

  it("does not assign a destination to the examples when the document folder is a file", async () => {
    const root = site(STARTER, { docs: "file instead of a folder\n" })
    const result = await run(root, ["--yes"])
    expect(result.code, result.errors).toBe(0)
    expect(result.out).toContain("--- reference.md ---")
    expect(result.out).toContain("--- index.md ---")
    expect(result.out).not.toContain("Check the first embed")
    expect(read(root, "docs")).toBe("file instead of a folder\n")
  })

  it("stops all writes when an example destination moves outside the site", async () => {
    const root = site(STARTER, { "docs/own.md": "# Own\n" })
    const outside = site()
    const plan = await planInit(root)
    expect(plan.firstPage?.source).toBe("docs/cudoc-example/reference.md")
    fs.symlinkSync(outside, path.join(root, "docs/cudoc-example"))
    const before = snapshot(root)

    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(snapshot(root)).toEqual(before)
  })

  it.each([false, true])(
    "writes the pair in its own folder and reuses it when the root existed: %s",
    async (existing) => {
      const root = site()
      if (existing) fs.mkdirSync(path.join(root, "docs"))
      await run(root, ["--yes"])
      expect(fs.readdirSync(path.join(root, "docs"))).toEqual(["cudoc-example"])
      expect(read(root, "docs/cudoc-example/reference.md")).toContain(
        EXAMPLE_SENTENCE,
      )
      const before = snapshot(root)
      const again = await run(root, ["--yes"])
      expect(again.code).toBe(0)
      expect(snapshot(root)).toEqual(before)
      expect(again.out).toContain(
        "change that sentence in docs/cudoc-example/reference.md",
      )
      const plan = await planInit(root)
      expect(plan.files.filter((f) => f.file.endsWith(".md"))).toMatchObject([
        { file: "docs/cudoc-example/reference.md", action: "keep" },
        { file: "docs/cudoc-example/index.md", action: "keep" },
      ])
    },
  )

  it("preserves a site homepage and reference while creating the example pair", async () => {
    const own = {
      "docs/index.md": "# Team homepage\n",
      "docs/reference.md": "# Glossary\n",
    }
    const root = site(STARTER, own)
    const plan = planInit(root, undefined, { agents: "AGENTS.md" })
    expect(
      plan.files
        .filter((file) => file.file.startsWith("docs/"))
        .map(({ file, action }) => [file, action]),
    ).toEqual([
      ["docs/cudoc-example/reference.md", "create"],
      ["docs/cudoc-example/index.md", "create"],
    ])
    expect(plan.firstPage).toMatchObject({
      source: "docs/cudoc-example/reference.md",
      sentence: EXAMPLE_SENTENCE,
    })
    expect(
      plan.hostFiles.find((file) => file.placement === "new")?.content,
    ).toContain('from "../../docs/cudoc-example/index.md"')
    applyInit(root, plan)
    expect(snapshot(root)).toMatchObject(own)
    expect(read(root, "docs/cudoc-example/index.md")).toContain(
      "sources: [reference.md#limits]",
    )
    expect(read(root, "AGENTS.md")).toBe(agentInstructions("npm"))
  })

  it.each([
    [
      "a comment on the generated configuration",
      `// Site notes\n${NEXT_CONFIG}`,
    ],
    ["a different static root", 'export default { sourceRoot: "pages" }\n'],
    [
      "dynamic roots",
      'const roots = [{ dir: "docs" }]\nexport default { roots }\n',
    ],
    [
      "dynamic output",
      'const outDir = ".cudoc/" + "documents"\nexport default { sourceRoot: "docs", outDir }\n',
    ],
  ])("prints examples and agent instructions for %s", async (_name, config) => {
    const root = site(STARTER, { "cudoc.config.mjs": config })
    const before = snapshot(root)
    for (const args of [["--dry-run"], ["--yes"]]) {
      const result = await run(root, ["--agents", ...args])
      expect(result.code, result.errors).toBe(0)
      expect(result.out).toContain("cudoc.config.mjs differs from the template")
      expect(result.out).toContain("check.html#for-coding-agents")
      expect(result.out).toContain("--- AGENTS.md ---")
      expect(result.out).not.toContain("Check the first embed")
    }
    expect(snapshot(root)["cudoc.config.mjs"]).toBe(before["cudoc.config.mjs"])
    expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
    const plan = await planInit(root)
    expect(plan.files).toMatchObject([
      { file: "cudoc.config.mjs", action: "keep", current: config },
      { file: "reference.md", action: "print", unplaced: true },
      { file: "index.md", action: "print", unplaced: true },
    ])
    expect(plan.firstPage).toBeUndefined()
    applyInit(root, plan)
    expect(read(root, "cudoc.config.mjs")).toBe(config)
    expect(fs.existsSync(path.join(root, "docs"))).toBe(false)
  })

  it("prints the examples for a changed configuration even if init wrote them before", async () => {
    const root = site()
    applyInit(root, await planInit(root))
    fs.appendFileSync(path.join(root, "cudoc.config.mjs"), "// Site notes\n")
    const before = snapshot(root)
    const plan = await planInit(root)
    expect(plan.files.slice(1).map((file) => file.action)).toEqual([
      "print",
      "print",
    ])
    expect(plan.firstPage).toBeUndefined()
    expect(changesSomething(plan)).toBe(false)
    applyInit(root, plan)
    expect(snapshot(root)).toEqual(before)
  })

  it("prints only example names and bodies when existing pages take the guessed paths", async () => {
    const files = {
      "cudoc.config.mjs": 'export default { sourceRoot: "handbook" }\n',
      "docs/index.md": "# Existing home\n",
      "handbook/index.md": "# Existing handbook\n",
    }
    const root = site(STARTER, files)
    const result = await run(root, ["--yes"])
    expect(result.code, result.errors).toBe(0)
    expect(result.out).toContain(
      "Put the two example documents shown below together under the actual collection source",
    )
    expect(result.out).toContain(
      `--- reference.md ---\n# Reference\n\n## Limits\n\n${EXAMPLE_SENTENCE}`,
    )
    expect(result.out).toContain("--- index.md ---\n# Welcome")
    expect(result.out).toContain("sources: [reference.md#limits]")
    expect(result.out).toContain(
      "Add a page at an unused App Router route and import the example index.md there",
    )
    expect(result.out).not.toMatch(
      /Add (?:reference|index)\.md yourself|--- .*index\.md \(a new file\) ---/,
    )
    expect(result.out).not.toContain("docs/index.md yourself")
    expect(result.out).not.toContain("Check the first embed")
    for (const [file, text] of Object.entries(files))
      expect(read(root, file)).toBe(text)
    expect(fs.existsSync(path.join(root, "docs/reference.md"))).toBe(false)
    expect(fs.existsSync(path.join(root, "handbook/reference.md"))).toBe(false)
  })

  it("plans without importing configuration files, before the adapters are installed", async () => {
    const root = site(STARTER, {
      "cudoc.config.mjs":
        'import "cudoc-remark-not-installed"\nthrow new Error("ran the configuration")\n',
      "next.config.mjs": 'throw new Error("ran the host configuration")\n',
    })
    const before = snapshot(root)
    const result = await run(root, ["--dry-run"])
    expect(result.code).toBe(0)
    expect(result.out).toContain("--- index.md ---")
    expect(result.out).toContain(
      "add the reference-checking instructions by hand",
    )
    expect(result.out).not.toContain("cudoc init --agents writes")
    expect(snapshot(root)).toEqual(before)
  })

  it.each([
    {
      change: "the reference sentence changes",
      files: ["reference.md"],
      edit: (content: string) =>
        content.replace(
          EXAMPLE_SENTENCE,
          "Requests are limited to five per second.",
        ),
    },
    {
      change: "the Limits heading is inside an HTML comment",
      files: ["reference.md"],
      edit: (content: string) =>
        content.replace("## Limits\n", "<!--\n## Limits\n-->\n"),
    },
    {
      change: "the Limits heading is gone",
      files: ["reference.md"],
      edit: () => "# Different reference\n",
    },
    {
      change: "the index changes",
      files: ["index.md"],
      edit: (content: string) => `${content}\nAdditional text\n`,
    },
    {
      change: "both example files change",
      files: ["index.md", "reference.md"],
      edit: (content: string) => `${content}\nEdited example.\n`,
    },
  ])(
    "keeps the examples in place when $change, so --agents still writes AGENTS.md",
    async ({ files, edit }) => {
      // The first run says to change the sentence and to run --agents; doing
      // both in that order must not turn the second into manual setup.
      const root = site()
      const first = await run(root, ["--yes"])
      expect(first.code, first.errors).toBe(0)
      expect(first.out).toContain(
        "To update it, change that sentence in docs/cudoc-example/reference.md.",
      )
      expect(first.out).toContain(
        "cudoc init --agents writes them into AGENTS.md.",
      )
      for (const file of files) {
        const example = `docs/cudoc-example/${file}`
        fs.writeFileSync(path.join(root, example), edit(read(root, example)))
      }

      const examples = () =>
        Object.fromEntries(
          Object.entries(snapshot(root)).filter(([file]) =>
            file.startsWith("docs/"),
          ),
        )
      const edited = examples()
      const rerun = await run(root, ["--agents", "--yes"])
      expect(rerun.code, rerun.errors).toBe(0)
      expect(rerun.out).toContain(
        "Wrote AGENTS.md, the coding agent instructions",
      )
      expect(read(root, "AGENTS.md")).toBe(agentInstructions("npm"))
      expect(rerun.out).not.toContain("Init cannot place the examples")
      expect(rerun.out).toContain(
        'run "npm run dev" and open http://localhost:3000/cudoc-example.',
      )
      expect(rerun.out).toContain(
        "Example files: docs/cudoc-example/index.md and docs/cudoc-example/reference.md.",
      )
      expect(rerun.out).not.toContain(EXAMPLE_SENTENCE)
      expect(rerun.out).not.toContain("To update it")
      expect(rerun.out).not.toContain("The same page shows the change")
      expect(examples()).toEqual(edited)

      // A third run finds everything in place and writes nothing.
      const before = snapshot(root)
      const again = await run(root, ["--agents", "--yes"])
      expect(again.code, again.errors).toBe(0)
      expect(again.out).toContain(
        "Kept AGENTS.md, which has the coding agent instructions",
      )
      expect(snapshot(root)).toEqual(before)
    },
  )

  it("says how the first embed shows on the running server or after a restart", async () => {
    const restart = site(VITEPRESS_STARTER, VITEPRESS_FILES)
    const out = describePlan(await planInit(restart), false)
    expect(out).toContain(
      'With the host files shown below in place, run "npm run dev" and open http://localhost:5173/cudoc-example/.',
    )
    expect(out).toContain(
      "change that sentence in docs/cudoc-example/reference.md. The server restarts after each collection; reload the page to see the change.",
    )
    const refresh = describePlan(await planInit(site()), false)
    expect(refresh).toContain(
      'With the host files shown below in place, run "npm run dev" and open http://localhost:3000/cudoc-example.',
    )
    expect(refresh).toContain(
      "change that sentence in docs/cudoc-example/reference.md. The same page shows the change.",
    )
  })
})

describe("cudoc init's script table", () => {
  // The inputs are the starter values from dev-consumers.mjs, held independently
  // of the production table. The expected strings are complete init outputs.
  it.each([
    {
      host: "next",
      manifest: STARTER,
      devName: "dev",
      dev: "cudoc dev --config cudoc.config.mjs -- next dev",
      build: "npm run collect && npm run check && next build",
    },
    {
      host: "nextra",
      files: {
        "next.config.mjs": NEXTRA_STARTER_CONFIG,
        "src/content/home.mdx": "# Home\n",
        "src/app/docs/[[...mdxPath]]/page.jsx": "",
      } as Record<string, string>,
      manifest: {
        dependencies: { next: "15.5.29", nextra: "4.6.0" },
        scripts: {
          dev: "next --turbopack",
          build: "next build",
          start: "next start",
        },
      },
      devName: "dev",
      dev: "cudoc dev --config cudoc.config.mjs -- next dev",
      build: "npm run collect && npm run check && next build",
    },
    {
      host: "docusaurus",
      files: {
        "docusaurus.config.js": DOCUSAURUS_STARTER_CONFIG,
      } as Record<string, string>,
      manifest: {
        dependencies: { "@docusaurus/core": "3.10.2" },
        scripts: {
          start: "docusaurus start",
          build: "docusaurus build",
          serve: "docusaurus serve",
        },
      },
      devName: "start",
      dev: "cudoc dev --config cudoc.config.mjs -- docusaurus start",
      build: "npm run collect && npm run check && docusaurus build",
    },
    {
      host: "vitepress",
      manifest: VITEPRESS_STARTER,
      files: VITEPRESS_FILES,
      devName: "dev",
      dev: "cudoc dev --config cudoc.config.mjs --restart -- vitepress dev docs",
      build: "npm run collect && npm run check && vitepress build docs",
    },
    {
      host: "eleventy",
      files: { "eleventy.config.js": ELEVENTY_STARTER_CONFIG } as Record<
        string,
        string
      >,
      manifest: {
        type: "module",
        devDependencies: { "@11ty/eleventy": "3.1.7" },
        scripts: {
          start: "npx @11ty/eleventy --serve --quiet",
          build: "npx @11ty/eleventy",
        },
      },
      devName: "dev",
      dev: "cudoc dev --config cudoc.config.mjs --restart -- eleventy --serve",
      build: "npm run collect && npm run check && eleventy",
    },
    {
      host: "starlight",
      files: {
        "src/content.config.ts": STARLIGHT_STARTER_CONTENT_CONFIG,
        "astro.config.mjs": STARLIGHT_STARTER_CONFIG,
      } as Record<string, string>,
      manifest: {
        dependencies: { "@astrojs/starlight": "0.43.2", astro: "7.5.0" },
        scripts: {
          dev: "astro dev",
          start: "astro dev",
          build: "astro build",
          preview: "astro preview",
        },
      },
      devName: "dev",
      dev: "cudoc dev --config cudoc.config.mjs -- astro dev",
      build: "npm run collect && npm run check && astro build",
    },
  ])(
    "sets up the $host starter and keeps its own output on rerun",
    async ({ host, manifest, files, devName, dev, build }) => {
      const root = site(manifest, files)
      const plan = await planInit(root)
      expect(plan.host).toBe(host)
      for (const [name, value] of [
        [devName, dev],
        ["build", build],
      ] as const)
        expect(
          plan.scripts.find((script) => script.name === name),
        ).toMatchObject({
          value,
          action: name in manifest.scripts ? "change" : "add",
        })
      const flags = ["--yes", "--agents"]
      const first = await run(root, flags)
      expect(first.code, first.errors).toBe(0)
      expect(JSON.parse(read(root, "package.json")).scripts).toEqual({
        ...manifest.scripts,
        [devName]: dev,
        build,
        collect: "cudoc collect --config cudoc.config.mjs",
        check: "cudoc check --config cudoc.config.mjs",
      })
      expect(plan.firstPage).toBeDefined()
      expect(read(root, "AGENTS.md")).toBe(agentInstructions("npm"))
      expect(read(root, plan.firstPage!.source)).toContain(EXAMPLE_SENTENCE)
      const before = snapshot(root)
      const again = await planInit(root, undefined, { agents: "AGENTS.md" })
      expect(again.scripts.every((script) => script.action === "keep")).toBe(
        true,
      )
      expect(changesSomething(again)).toBe(false)
      expect((await run(root, flags)).code).toBe(0)
      expect(snapshot(root)).toEqual(before)
    },
  )

  it.each([
    ["dev", "next  dev", STARTER.dependencies],
    ["dev", "npx next dev", STARTER.dependencies],
    ["dev", "next dev --port 4040", STARTER.dependencies],
    ["dev", "next dev --turbopack", STARTER.dependencies],
    ["dev", "npm run collect && next dev", STARTER.dependencies],
    [
      "dev",
      "cudoc dev --config ./cudoc.config.mjs -- next dev",
      STARTER.dependencies,
    ],
    [
      "build",
      "npm run sync && npm run collect && npm run check && next build",
      STARTER.dependencies,
    ],
    ["build", "npm run collect && next build", STARTER.dependencies],
    [
      "build",
      "pnpm run collect && pnpm run check && next build",
      STARTER.dependencies,
    ],
    ["build", "cd web && next build", STARTER.dependencies],
    ["build", "npx @other/eleventy", { "@11ty/eleventy": "3.1.7" }],
    ["build", "npx @11ty/eleventy --input=src", { "@11ty/eleventy": "3.1.7" }],
  ] as const)(
    "preserves an unlisted %s value %s",
    async (name, before, dependencies) => {
      const root = site({
        dependencies,
        scripts: { ...STARTER.scripts, [name]: before },
      })
      const plan = await planInit(root)
      expect(plan.scripts.find((script) => script.name === name)).toMatchObject(
        {
          action: "manual",
          before,
        },
      )
      expect(plan.firstPage).toBeUndefined()
      const result = await run(root, ["--yes"])
      expect(result.code, result.errors).toBe(0)
      expect(result.out).toContain(
        `${name}: left as "${before}"; set it up as the guide shows`,
      )
      expect(JSON.parse(read(root, "package.json")).scripts[name]).toBe(before)
    },
  )

  it("prints missing scripts that a starter would already have", async () => {
    const root = site({ dependencies: STARTER.dependencies })
    const result = await run(root, ["--yes"])
    expect(result.code).toBe(0)
    expect(result.out).toContain(
      'dev: missing; set it up as the guide shows, for example "cudoc dev --config cudoc.config.mjs -- next dev"',
    )
    expect(Object.keys(JSON.parse(read(root, "package.json")).scripts)).toEqual(
      ["collect", "check"],
    )
  })
})

describe("cudoc init elsewhere", () => {
  it("reads bun from its lock file or the packageManager field", async () => {
    const locked = site(STARTER, { "bun.lock": "" })
    const plan = await planInit(locked)
    expect(plan.packageManager).toBe("bun")
    expect(plan.installCommand).toMatch(/^bun add /)
    expect(plan.scripts.find((s) => s.name === "build")!.value).toBe(
      "bun run collect && bun run check && next build",
    )
    expect(
      (await planInit(site(STARTER, { "bun.lockb": "" }))).packageManager,
    ).toBe("bun")
    expect(
      (await planInit(site({ ...STARTER, packageManager: "bun@1.3.0" })))
        .packageManager,
    ).toBe("bun")
  })

  it("takes --host over the dependencies, and names an unknown one", async () => {
    const root = site({ dependencies: {} })
    const none = await run(root, ["--dry-run"])
    expect(none.code).toBe(1)
    expect(none.errors).toMatch(
      /no supported host in package\.json; give --host/,
    )
    expect(none.errors).toContain(EXPORT_QUICKSTART_URL)
    expect((await run(root, ["--dry-run", "--host", "next"])).code).toBe(0)
    expect((await run(root, ["--host", "gatsby"])).errors).toMatch(
      /unknown host gatsby/,
    )
  })

  it.each([
    ["scripts", "custom", "scripts"],
    ["scripts", [], "scripts"],
    ["scripts", null, "scripts"],
    ["scripts", { build: 1 }, "scripts.build"],
    ["dependencies", [], "dependencies"],
    ["dependencies", { next: false }, "dependencies.next"],
    ["devDependencies", null, "devDependencies"],
    ["packageManager", {}, "packageManager"],
    ["type", 1, "type"],
  ])(
    "rejects invalid package.json %s (%j) before writing",
    async (field, value, reported) => {
      const root = site({ ...STARTER, [field]: value })
      const before = snapshot(root)
      const result = await run(root, ["--host", "next", "--agents", "--yes"])
      expect(result.code).toBe(1)
      expect(result.errors).toContain(`package.json field "${reported}"`)
      expect(snapshot(root)).toEqual(before)
    },
  )

  it("rejects a non-object package.json before writing", async () => {
    const root = site()
    fs.writeFileSync(path.join(root, "package.json"), "[]\n")
    const before = snapshot(root)
    const result = await run(root, ["--host", "next", "--yes"])
    expect(result.code).toBe(1)
    expect(result.errors).toContain("package.json must contain a JSON object")
    expect(snapshot(root)).toEqual(before)
  })

  it("needs a package.json, and rejects arguments it does not take", async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-init-"))
    temporary.push(empty)
    expect((await run(empty, ["--yes"])).errors).toMatch(/no package\.json/)
    const root = site()
    for (const argv of [
      ["--config", "x.mjs"],
      ["--host"],
      ["--yes", "--", "x"],
    ])
      expect((await run(root, argv)).errors).toContain(USAGE)
  })

  it("describes a written plan in the past tense", async () => {
    const root = site()
    const plan = await planInit(root)
    expect(describePlan(plan, true)).toContain("Wrote cudoc.config.mjs")
    expect(describePlan(plan, false)).toContain("Will write cudoc.config.mjs")
  })
})

describe("cudoc init's automatic setup gate", () => {
  const agents = { agents: "AGENTS.md" }
  const expectManual = (
    plan: Awaited<ReturnType<typeof planInit>>,
    issue: string,
  ) => {
    expect(plan.firstPage).toBeUndefined()
    expect(plan.automaticIssue).toContain(issue)
    expect(
      plan.files
        .filter((file) => file.unplaced)
        .map(({ action, file }) => [action, file]),
    ).toEqual([
      ["print", "AGENTS.md"],
      ["print", "reference.md"],
      ["print", "index.md"],
    ])
  }

  it.each([
    {
      manifest: VITEPRESS_STARTER,
      files: VITEPRESS_FILES,
      file: "markdown.mjs",
      content: VITEPRESS_MARKDOWN,
    },
    {
      manifest: STARLIGHT_STARTER,
      files: {
        "astro.config.mjs": STARLIGHT_STARTER_CONFIG,
        "src/content.config.ts": STARLIGHT_STARTER_CONTENT_CONFIG,
      },
      file: "src/styles/tables.css",
      content: STARLIGHT_TABLES,
    },
  ])(
    "keeps $file and requires an exact match for automatic setup",
    async ({ manifest, files, file, content }) => {
      const different = content.trimEnd()
      const root = site(manifest, { ...files, [file]: different })
      const plan = planInit(root, undefined, agents)
      expect(plan.files.find((entry) => entry.file === file)).toMatchObject({
        action: "keep",
        current: different,
      })
      expectManual(plan, `${file} differs from the template`)
      const result = await run(root, ["--agents", "--yes"])
      expect(result.code, result.errors).toBe(0)
      expect(result.out).toContain("--- AGENTS.md ---")
      expect(result.out).not.toContain("Check the first embed")
      expect(read(root, file)).toBe(different)
      expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
      expect(
        Object.keys(snapshot(root)).filter(
          (file) => path.basename(file) === "reference.md",
        ),
      ).toEqual([])

      fs.writeFileSync(path.join(root, file), content)
      const matching = planInit(root, undefined, agents)
      expect(matching.firstPage).toBeDefined()
      applyInit(root, matching)
      expect(read(root, "AGENTS.md")).toBe(agentInstructions("npm"))
      expect(read(root, matching.firstPage!.source)).toContain(EXAMPLE_SENTENCE)
    },
  )

  it.each<{
    manifest: object
    file: string
    content: string
    files?: Record<string, string>
  }>([
    {
      manifest: STARTER,
      file: "next.config.mts",
      content: templates.NEXT_STARTER_CONFIGS["next.config.ts"]!,
      files: { "app/layout.jsx": "" },
    },
    {
      manifest: {
        dependencies: { nextra: "4.6.0", next: "16.4.6" },
        scripts: { dev: "next --turbopack", build: "next build" },
      },
      file: "next.config.ts",
      content: NEXTRA_STARTER_CONFIG,
      files: {
        "src/app/docs/[[...mdxPath]]/page.jsx": "",
        "src/content/index.mdx": "# Own\n",
      },
    },
    {
      manifest: DOCUSAURUS_STARTER,
      file: "docusaurus.config.mts",
      content: DOCUSAURUS_STARTER_CONFIG,
    },
    {
      manifest: VITEPRESS_STARTER,
      file: "docs/.vitepress/config/index.mjs",
      content: VITEPRESS_STARTER_CONFIG,
    },
    {
      manifest: {
        scripts: { build: "npx @11ty/eleventy" },
        dependencies: { "@11ty/eleventy": "3.1.7" },
      },
      file: "eleventy.config.mjs",
      content: ELEVENTY_HOST_CONFIG,
    },
    {
      manifest: STARLIGHT_STARTER,
      file: "astro.config.mts",
      content: STARLIGHT_STARTER_CONFIG,
      files: { "src/content.config.ts": STARLIGHT_STARTER_CONTENT_CONFIG },
    },
    {
      manifest: STARLIGHT_STARTER,
      file: "src/content.config.mts",
      content: STARLIGHT_STARTER_CONTENT_CONFIG,
      files: { "astro.config.mjs": STARLIGHT_STARTER_CONFIG },
    },
  ])(
    "prints manual setup for a known configuration under $file",
    ({ manifest, file, content, files }) => {
      const root = site(manifest, { ...files, [file]: content })
      const plan = planInit(root, undefined, agents)
      expectManual(plan, `${file} is not a recorded starter filename`)
      applyInit(root, plan)
      expect(read(root, file)).toBe(content)
      expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
    },
  )

  it("requires manual setup with more than one host config candidate", () => {
    const root = site(STARTER, {
      "next.config.ts": NEXT_STARTER_CONFIG,
      "next.config.mts": "export default {}\n",
    })
    expectManual(
      planInit(root, undefined, agents),
      "multiple configuration files",
    )
  })

  it("requires manual setup when a kept configuration runs from another folder", () => {
    const root = site(VITEPRESS_STARTER, {
      ...VITEPRESS_FILES,
      "settings/cudoc.config.mjs": templates.VITEPRESS_CONFIG,
    })
    fs.symlinkSync(
      "settings/cudoc.config.mjs",
      path.join(root, "cudoc.config.mjs"),
    )
    const plan = planInit(root, undefined, agents)
    expectManual(plan, "symbolic link at cudoc.config.mjs")
    applyInit(root, plan)
    expect(read(root, "settings/cudoc.config.mjs")).toBe(
      templates.VITEPRESS_CONFIG,
    )
    expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
  })

  it("requires manual setup when an auxiliary init file cannot be read", () => {
    const root = site(VITEPRESS_STARTER, {
      ...VITEPRESS_FILES,
      "markdown.mjs/own.txt": "Own\n",
    })
    const plan = planInit(root, undefined, agents)
    expectManual(plan, "init cannot read markdown.mjs")
    applyInit(root, plan)
    expect(read(root, "markdown.mjs/own.txt")).toBe("Own\n")
    expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
  })

  it.each([
    {
      manifest: STARTER,
      file: "next.config.mjs",
      content: templates.NEXT_STARTER_CONFIGS["next.config.ts"]!,
      files: { "app/layout.jsx": "" },
    },
    {
      manifest: DOCUSAURUS_STARTER,
      file: "docusaurus.config.ts",
      content: DOCUSAURUS_STARTER_CONFIG,
      files: {},
    },
    {
      manifest: DOCUSAURUS_STARTER,
      file: "docusaurus.config.js",
      content: DOCUSAURUS_TS_STARTER_CONFIG,
      files: {},
    },
  ])(
    "requires manual setup when a starter body belongs to a different official filename than $file",
    ({ manifest, file, content, files }) => {
      const root = site(manifest, {
        ...(files as Record<string, string>),
        [file]: content,
      })
      expectManual(
        planInit(root, undefined, agents),
        `init cannot confirm the publishing paths from ${file}`,
      )
    },
  )

  it("prints examples and instructions when VitePress has a separate build command", async () => {
    const build = "vitepress build ."
    const root = site(
      {
        ...VITEPRESS_STARTER,
        scripts: { ...VITEPRESS_STARTER.scripts, build },
      },
      VITEPRESS_FILES,
    )
    const plan = await planInit(root, undefined, agents)
    expectManual(plan, "the build script needs manual setup")
    expect(
      plan.scripts.find((script) => script.name === "build"),
    ).toMatchObject({ action: "manual", before: build })
    applyInit(root, plan)
    expect(fs.existsSync(path.join(root, "docs/cudoc-example"))).toBe(false)
    expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
    expect(read(root, "cudoc.config.mjs")).toBe(templates.VITEPRESS_CONFIG)
    expect(JSON.parse(read(root, "package.json")).scripts).toMatchObject({
      build,
      collect: "cudoc collect --config cudoc.config.mjs",
    })
  })

  it("aborts before any writes when a starter build becomes manual", async () => {
    const root = site(VITEPRESS_STARTER, VITEPRESS_FILES)
    const plan = await planInit(root, undefined, agents)
    const manifest = JSON.parse(read(root, "package.json"))
    manifest.scripts.build = "vitepress build ."
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify(manifest))
    const before = snapshot(root)
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(snapshot(root)).toEqual(before)
  })

  it.each([
    ["docs", ".cudoc/documents", { ".cudoc/documents/.keep": "" }],
    [".cudoc", "shared", { "shared/documents/.keep": "" }],
    [
      ".cudoc/documents",
      "../shared",
      { "shared/.keep": "", ".cudoc/.keep": "" },
    ],
    [
      "docs/cudoc-example/index.md",
      "../../shared.md",
      { "docs/cudoc-example/.keep": "", "shared.md": "# Own\n" },
    ],
  ] as const)(
    "prints both kinds of files for a link at %s",
    async (link, target, files) => {
      const root = site(STARTER, files)
      fs.symlinkSync(target, path.join(root, link))
      const plan = await planInit(root, undefined, agents)
      expectManual(plan, `symbolic link at ${link}`)
      applyInit(root, plan)
      expect(fs.readlinkSync(path.join(root, link))).toBe(target)
      expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
      expect(read(root, "cudoc.config.mjs")).toBe(NEXT_CONFIG)
    },
  )

  it("rejects a linked Nextra source parent", async () => {
    const root = site(
      {
        dependencies: { next: "15.5.29", nextra: "4.6.0" },
        scripts: { dev: "next --turbopack", build: "next build" },
      },
      {
        "next.config.mjs": NEXTRA_STARTER_CONFIG,
        "shared/content/intro.mdx": "# Own\n",
      },
    )
    fs.symlinkSync("shared", path.join(root, "src"))
    expectManual(
      await planInit(root, undefined, agents),
      "symbolic link at src",
    )
  })

  it("finds a new output parent link before any writes", async () => {
    const root = site(STARTER, { "shared/.keep": "" })
    const plan = await planInit(root, undefined, agents)
    fs.symlinkSync("shared", path.join(root, ".cudoc"))
    const before = snapshot(root)
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(snapshot(root)).toEqual(before)
  })

  it.each(["docs", "docs/output", "src"])(
    "rejects template outDir %s when it overlaps collection",
    async (outDir) => {
      const nested = outDir === "src"
      const root = nested
        ? site(STARLIGHT_STARTER, {
            "astro.config.mjs": STARLIGHT_STARTER_CONFIG,
            "src/content.config.ts": STARLIGHT_STARTER_CONTENT_CONFIG,
          })
        : site()
      const stub = vi.spyOn(templates, "OUT_DIR", "get").mockReturnValue(outDir)
      try {
        expectManual(await planInit(root, undefined, agents), "overlap")
      } finally {
        stub.mockRestore()
      }
    },
  )

  it.each([
    "docs/01-cudoc-example/index.md",
    "docs/nested/01.cudoc-example/index.md",
    "assets/1_[CUDOC__EXAMPLE].MD",
    "public/(cudoc  . example).html",
  ])("reserves a normalized site-wide example name at %s", async (file) => {
    const root = site(
      {
        dependencies: { "@docusaurus/core": "3.10.2" },
        scripts: { start: "docusaurus start", build: "docusaurus build" },
      },
      {
        "docusaurus.config.js": DOCUSAURUS_STARTER_CONFIG,
        [file]: "# Existing\n",
      },
    )
    const plan = await planInit(root, undefined, agents)
    expectManual(plan, "already uses the example name")
    applyInit(root, plan)
    expect(read(root, file)).toBe("# Existing\n")
    expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
  })

  it("finds a fixed Nextra example name outside the collection root", async () => {
    const root = site(
      {
        dependencies: { next: "15.5.29", nextra: "4.6.0" },
        scripts: { dev: "next --turbopack", build: "next build" },
      },
      {
        "next.config.mjs": NEXTRA_STARTER_CONFIG,
        "src/content/index.mdx": "# Own\n",
        "src/app/docs/[[...mdxPath]]/page.jsx": "",
        "src/app/docs/cudoc-example/page.jsx": "",
      },
    )
    expectManual(
      await planInit(root, undefined, agents),
      "src/app/docs/cudoc-example",
    )
  })

  it("ignores only the listed output and dependency directories", async () => {
    const paths = [
      "node_modules",
      "vendor/node_modules",
      ".git",
      ".cudoc/documents",
      ".next",
      "build",
      "dist",
      "_site",
      ".docusaurus",
      "docs/.vitepress/dist",
      "docs/.vitepress/cache",
      ".astro",
    ]
    const root = site(
      STARTER,
      Object.fromEntries(
        paths.map((dir) => [`${dir}/cudoc-example/own.md`, ""]),
      ),
    )
    expect((await planInit(root)).firstPage?.url).toBe(
      "http://localhost:3000/cudoc-example",
    )
    fs.mkdirSync(path.join(root, "public/dist/cudoc-example"), {
      recursive: true,
    })
    expectManual(
      await planInit(root, undefined, agents),
      "public/dist/cudoc-example",
    )
  })

  it("compares only the final extension in a name with multiple suffixes", async () => {
    const root = site(STARTER, { "docs/cudoc-example.page.md": "# Own\n" })
    expect((await planInit(root, undefined, agents)).firstPage?.source).toBe(
      "docs/cudoc-example/reference.md",
    )
  })

  it("does not write agent instructions under a name that reserves the example", async () => {
    const root = site()
    const plan = await planInit(root, undefined, {
      agents: "01-[cudoc_example].md",
    })
    expect(plan.automaticIssue).toContain("would use the example name")
    expect(plan.firstPage).toBeUndefined()
    applyInit(root, plan)
    expect(fs.existsSync(path.join(root, "01-[cudoc_example].md"))).toBe(false)
  })

  it("uses manual placement if the site-wide inspection exceeds its entry budget", async () => {
    const root = site()
    const original = fs.opendirSync
    const open = vi
      .spyOn(fs, "opendirSync")
      .mockImplementation((dir, options) => {
        const directory = original(dir, options)
        if (dir === path.join(root, "assets")) {
          let remaining = 10_001
          vi.spyOn(directory, "readSync").mockImplementation(() =>
            remaining-- > 0
              ? ({
                  name: `asset-${remaining}.txt`,
                  isDirectory: () => false,
                } as fs.Dirent)
              : null,
          )
        }
        return directory
      })
    fs.mkdirSync(path.join(root, "assets"))
    try {
      expectManual(
        await planInit(root, undefined, agents),
        "10000 site entries",
      )
    } finally {
      open.mockRestore()
    }
  })

  it("checks for a colliding source name that appears after planning", async () => {
    const root = site(STARTER, { "docs/own.md": "# Own\n" })
    const plan = await planInit(root, undefined, agents)
    fs.writeFileSync(path.join(root, "docs/CUDOC-EXAMPLE.mdx"), "# Own\n")
    const before = snapshot(root)
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(snapshot(root)).toEqual(before)
  })

  it.each([
    "cudoc example.md",
    "cudoc.example.md",
    "CUDOC__ .EXAMPLE.MDX",
    "cudoc_example/index.md",
  ])("reserves %s at Starlight's collection root", (name) => {
    const root = site(STARLIGHT_STARTER, {
      "astro.config.mjs": STARLIGHT_STARTER_CONFIG,
      "src/content.config.ts": STARLIGHT_STARTER_CONTENT_CONFIG,
      [`src/content/docs/${name}`]: "---\ntitle: Existing\n---\n",
    })
    const plan = planInit(root, undefined, agents)
    expectManual(plan, "already uses the example name")
    applyInit(root, plan)
    expect(
      fs.existsSync(path.join(root, "src/content/docs/cudoc-example")),
    ).toBe(false)
    expect(read(root, `src/content/docs/${name}`)).toBe(
      "---\ntitle: Existing\n---\n",
    )
  })

  it("reserves case and extension variants of the Next.js example route", async () => {
    const root = site(STARTER, {
      "app/layout.jsx": "",
      "pages/Cudoc-Example.jsx": "# Own\n",
    })
    const plan = await planInit(root, undefined, agents)
    expectManual(plan, "pages/Cudoc-Example.jsx")
    expect(plan.hostFiles.map((file) => file.file)).toEqual(["next.config.ts"])
  })

  it("requires a root layout before assigning a Next.js example page", async () => {
    const root = site(STARTER, {
      "src/pages/index.jsx": "export default function Home() {}\n",
    })
    expectManual(
      await planInit(root, undefined, agents),
      "cannot confirm the example page route",
    )
  })

  it.each(["route.js", "(other)/page.jsx"])(
    "leaves a previously installed Next.js example route manual when %s shares it",
    async (entry) => {
      const root = site(STARTER, { "docs/own.md": "# Own\n" })
      const before = await planInit(root, undefined, agents)
      applyInit(root, before)
      const page = before.hostFiles.find(
        (file) => file.file === "app/cudoc-example/page.jsx",
      )!
      fs.mkdirSync(path.join(root, "app/cudoc-example", path.dirname(entry)), {
        recursive: true,
      })
      fs.writeFileSync(path.join(root, page.file), page.content)
      fs.writeFileSync(
        path.join(root, "app/cudoc-example", entry),
        "/* Another entry at /cudoc-example */\n",
      )
      const plan = await planInit(root, undefined, agents)
      expectManual(plan, "already uses the example name")
      expect(plan.hostFiles.map((file) => file.file)).toEqual([
        "next.config.ts",
      ])
    },
  )

  it.each(["content only", "two roots", "missing /docs prefix"])(
    "keeps Nextra example placement manual with %s",
    async (kind) => {
      const root = site(
        {
          dependencies: { next: "15.5.29", nextra: "4.6.0" },
          scripts: { dev: "next --turbopack", build: "next build" },
        },
        {
          "src/app/docs/[[...mdxPath]]/page.jsx": "",
          "src/app/[[...mdxPath]]/page.jsx": "",
          "next.config.mjs":
            kind === "missing /docs prefix"
              ? templates.NEXTRA_HOST_CONFIG.replace(
                  'sourceRoot: "content"',
                  'sourceRoot: "src/content"',
                )
              : NEXTRA_STARTER_CONFIG,
          ...(kind === "missing /docs prefix"
            ? {}
            : { "content/index.mdx": "# Root\n" }),
          ...(kind === "content only"
            ? {}
            : { "src/content/index.mdx": "# Own\n" }),
        },
      )
      expectManual(
        await planInit(root, undefined, agents),
        "init cannot confirm the publishing paths",
      )
    },
  )

  it("requires the expected Nextra page route before placing an example", async () => {
    const root = site(
      {
        dependencies: { next: "15.5.29", nextra: "4.6.0" },
        scripts: { dev: "next --turbopack", build: "next build" },
      },
      {
        "next.config.mjs": NEXTRA_STARTER_CONFIG,
        "src/content/index.mdx": "# Own\n",
      },
    )
    expectManual(
      await planInit(root, undefined, agents),
      "init cannot confirm the example page route",
    )
  })

  it("recognizes the App Router page after the reader points it at the example subfolder", async () => {
    const root = site(STARTER, { "docs/own.md": "# Own\n" })
    const plan = await planInit(root, undefined, agents)
    const page = plan.hostFiles.find(
      (file) => file.file === "app/cudoc-example/page.jsx",
    )!
    expect(page.content).toContain('from "../../docs/cudoc-example/index.md"')
    applyInit(root, plan)
    fs.mkdirSync(path.join(root, "app/cudoc-example"), { recursive: true })
    fs.writeFileSync(path.join(root, page.file), page.content)
    const again = await planInit(root, undefined, agents)
    expect(again.firstPage).toMatchObject({
      url: "http://localhost:3000/cudoc-example",
      source: "docs/cudoc-example/reference.md",
    })
    expect(again.hostFiles.map((file) => file.file)).toEqual(["next.config.ts"])
    expect(changesSomething(again)).toBe(false)
  })

  it.each<{ host: string; manifest: object; files: Record<string, string> }>([
    {
      host: "Nextra",
      manifest: {
        dependencies: { next: "15.5.29", nextra: "4.6.0" },
        scripts: { dev: "next --turbopack", build: "next build" },
      },
      files: {
        "next.config.mjs":
          'import nextra from "nextra"\n\nconst withNextra = nextra({ contentDirBasePath: "/docs" })\n\nexport default withNextra({})\n',
        "src/content/index.mdx": "# Own\n",
        "src/app/docs/[[...mdxPath]]/page.jsx": "",
      },
    },
    {
      host: "Starlight",
      manifest: STARLIGHT_STARTER,
      files: {
        "astro.config.mjs":
          'import { defineConfig } from "astro/config"\nimport starlight from "@astrojs/starlight"\n\nexport default defineConfig({\n  integrations: [starlight({ title: "My Docs" })],\n})\n',
        "src/content.config.ts": STARLIGHT_STARTER_CONTENT_CONFIG,
      },
    },
  ])(
    "prints the examples and instructions for the old shortened $host fixture",
    async ({ manifest, files }) => {
      expectManual(
        await planInit(site(manifest, files), undefined, agents),
        "init cannot confirm the publishing paths",
      )
    },
  )

  it.each<{ host: string; manifest: object; files: Record<string, string> }>([
    {
      host: "Nextra",
      manifest: {
        dependencies: { next: "15.5.29", nextra: "4.6.0" },
        scripts: { dev: "next --turbopack", build: "next build" },
      },
      files: {
        "next.config.mjs": templates.NEXTRA_DOCS_STARTER_MERGE,
        "src/content/index.mdx": "# Own\n",
        "src/app/docs/[[...mdxPath]]/page.jsx": "",
      },
    },
    {
      host: "Starlight",
      manifest: STARLIGHT_STARTER,
      files: {
        "astro.config.mjs": templates.STARLIGHT_STARTER_MERGE,
        "src/content.config.ts": STARLIGHT_STARTER_CONTENT_CONFIG,
      },
    },
  ])(
    "places the examples and instructions for the guide merge that retains $host starter options",
    async ({ manifest, files }) => {
      const root = site(manifest, files)
      const plan = await planInit(root, undefined, agents)
      expect(plan.firstPage).toBeDefined()
      applyInit(root, plan)
      expect(read(root, "AGENTS.md")).toBe(agentInstructions("npm"))
      expect(read(root, plan.firstPage!.source)).toContain(EXAMPLE_SENTENCE)
    },
  )

  it.each(["declaration", "new lock", "removed lock"])(
    "aborts before writing when the manager changes by %s",
    async (how) => {
      const root = site(
        STARTER,
        how === "removed lock" ? { "yarn.lock": "" } : {},
      )
      const plan = await planInit(root, undefined, agents)
      expect(plan.firstPage).toBeDefined()
      if (how === "declaration")
        fs.writeFileSync(
          path.join(root, "package.json"),
          JSON.stringify({ ...STARTER, packageManager: "pnpm@10.0.0" }),
        )
      else if (how === "new lock")
        fs.writeFileSync(path.join(root, "pnpm-lock.yaml"), "")
      else fs.unlinkSync(path.join(root, "yarn.lock"))
      const before = snapshot(root)
      expect(() => applyInit(root, plan)).toThrow(RERUN)
      expect(snapshot(root)).toEqual(before)
    },
  )
})

describe("cudoc init --agents", () => {
  it("does not follow directory symlinks when checking example names", async () => {
    const root = site(STARTER, { "public/nested/own.txt": "" })
    fs.symlinkSync("..", path.join(root, "public/nested/cycle"))
    const plan = await planInit(root, undefined, { agents: "AGENTS.md" })
    expect(plan.firstPage).toBeDefined()
    applyInit(root, plan)
    expect(read(root, "AGENTS.md")).toBe(agentInstructions("npm"))
  })

  it("requires manual instructions when cudoc.config.mjs cannot be read as a file", async () => {
    const root = site(STARTER, { "cudoc.config.mjs/own.txt": "Own\n" })
    const before = snapshot(root)
    const result = await run(root, ["--agents", "--yes"])
    expect(result.code, result.out).toBe(0)
    expect(result.out).toContain("init cannot read cudoc.config.mjs")
    expect(result.out).toContain("check.html#for-coding-agents")
    expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
    expect(snapshot(root)).toMatchObject(
      Object.fromEntries(
        Object.entries(before).filter(([file]) => file !== "package.json"),
      ),
    )
  })

  it("checks Starlight's document loader even with a recognized Astro config", async () => {
    const customLoader = `import { defineCollection } from "astro:content"
import { glob } from "astro/loaders"
import { docsSchema } from "@astrojs/starlight/schema"

export const collections = {
  docs: defineCollection({ loader: glob({ base: ".", pattern: "*.md" }), schema: docsSchema() }),
}
`
    const root = site(STARLIGHT_STARTER, {
      "astro.config.mjs": STARLIGHT_HOST_CONFIG,
      "src/content.config.ts": customLoader,
      "AGENTS.md": "---\ntitle: Project notes\n---\n\n# Own\n",
    })
    const before = snapshot(root)
    const result = await run(root, ["--agents", "--yes"])
    expect(result.code, result.out).toBe(0)
    expect(result.out).toContain(
      "init cannot confirm the publishing paths from src/content.config.ts",
    )
    expect(read(root, "AGENTS.md")).toBe(before["AGENTS.md"])
    expect(snapshot(root)).toMatchObject(
      Object.fromEntries(
        Object.entries(before).filter(([file]) => file !== "package.json"),
      ),
    )
  })

  it("prints manual Starlight setup when the starter loader is only in the legacy location", async () => {
    const root = site(STARLIGHT_STARTER, {
      "astro.config.mjs": STARLIGHT_STARTER_CONFIG,
      "src/content/config.ts": STARLIGHT_STARTER_CONTENT_CONFIG,
    })
    const printed = await run(root, ["--agents", "--yes"])
    expect(printed.code, printed.errors).toBe(0)
    expect(printed.out).toContain(
      "init cannot confirm the publishing paths from src/content.config.ts",
    )
    for (const name of ["AGENTS.md", "index.md", "reference.md"])
      expect(printed.out).toContain(`--- ${name} ---`)
    expect(printed.out).not.toContain("Check the first embed:")
    expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
    expect(fs.existsSync(path.join(root, "src/content/docs"))).toBe(false)
  })

  it("allows Starlight's starter loader and rechecks which content config Astro reads", async () => {
    const root = site(STARLIGHT_STARTER, {
      "astro.config.mjs": STARLIGHT_HOST_CONFIG,
      "src/content.config.ts": STARLIGHT_STARTER_CONTENT_CONFIG,
    })
    const plan = await planInit(root, undefined, { agents: "AGENTS.md" })
    expect(plan.files.find((file) => file.agents)?.action).toBe("create")
    fs.writeFileSync(
      path.join(root, "src/content.config.mjs"),
      "export const collections = {}\n",
    )
    const before = snapshot(root)
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(snapshot(root)).toEqual(before)
  })

  it.each([
    {
      host: "Next.js",
      manifest: STARTER,
      file: "next.config.mjs",
      content: 'export default { distDir: ".." }\n',
    },
    {
      host: "Nextra",
      manifest: { dependencies: { nextra: "4.6.0", next: "16.4.6" } },
      file: "next.config.mjs",
      content: 'import config from "./custom.mjs"\nexport default config\n',
    },
    {
      host: "VitePress",
      manifest: VITEPRESS_STARTER,
      file: "docs/.vitepress/config.mjs",
      content: 'export default { srcDir: ".." }\n',
    },
    {
      host: "Eleventy",
      manifest: { dependencies: { "@11ty/eleventy": "3.1.7" } },
      file: "eleventy.config.mjs",
      content: 'export default () => ({ dir: { input: "." } })\n',
    },
    {
      host: "Starlight",
      manifest: STARLIGHT_STARTER,
      file: "astro.config.mjs",
      content: 'export default { publicDir: "." }\n',
    },
  ])(
    "sends an unconfirmed $host config to the manual instructions",
    async ({ manifest, file, content }) => {
      const root = site(manifest, { [file]: content })
      const result = await run(root, ["--agents", "--yes"])
      expect(result.code, result.errors).toBe(0)
      expect(result.out).toContain("--- AGENTS.md ---")
      expect(result.out).toContain("--- index.md ---")
      expect(result.out).not.toContain("Check the first embed")
      expect(read(root, file)).toBe(content)
      expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
    },
  )

  it("stops after confirmation if the agent file becomes a link", async () => {
    const root = site(STARTER, {
      "original.md": "# Own\n",
      "AGENTS.md": "# Own\n",
    })
    const link = path.join(root, "AGENTS.md")
    const errors: unknown[] = []
    const code = await runCommand(
      ["init", "--agents"],
      {
        out: () => {},
        error: (error) => errors.push(error),
        confirm: async () => {
          fs.unlinkSync(link)
          fs.symlinkSync("original.md", link)
          return true
        },
      },
      root,
    )
    expect(code).toBe(1)
    expect(errors.map(String).join("\n")).toContain("the site changed")
    expect(read(root, "original.md")).toBe("# Own\n")
    expect(fs.existsSync(path.join(root, "cudoc.config.mjs"))).toBe(false)
  })

  it("prints instructions when a Docusaurus docs preset reads the site root", async () => {
    const root = site(DOCUSAURUS_STARTER, {
      "docusaurus.config.js": DOCUSAURUS_STARTER_CONFIG.replace(
        "docs: {\n",
        'docs: {\n          path: ".",\n          include: ["*.md"],\n',
      ),
    })
    const result = await run(root, ["--agents", "--yes"])
    expect(result.code, result.errors).toBe(0)
    expect(result.out).toContain(
      "init cannot confirm the publishing paths from docusaurus.config.js",
    )
    expect(result.out).toContain("--- AGENTS.md ---")
    expect(result.out).toContain("check.html#for-coding-agents")
    expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
    expect(fs.existsSync(path.join(root, "cudoc.config.mjs"))).toBe(true)
  })

  const [vitepressImports, vitepressConfig] =
    VITEPRESS_HOST_CONFIG.trimEnd().split("\n\n") as [string, string]
  const vitepressMerge = VITEPRESS_STARTER_CONFIG.replace(
    "import { defineConfig } from 'vitepress'",
    vitepressImports,
  ).replace(
    "export default defineConfig({",
    vitepressConfig.slice(0, -"\n})".length),
  )

  it.each([
    {
      host: "Docusaurus",
      manifest: DOCUSAURUS_STARTER,
      file: "docusaurus.config.js",
      content: DOCUSAURUS_HOST_CONFIG,
    },
    {
      host: "VitePress",
      manifest: VITEPRESS_STARTER,
      file: "docs/.vitepress/config.mjs",
      content: VITEPRESS_HOST_CONFIG,
    },
    {
      host: "VitePress merged into the starter",
      manifest: VITEPRESS_STARTER,
      file: "docs/.vitepress/config.mjs",
      content: vitepressMerge,
    },
    {
      host: "Eleventy",
      manifest: {
        dependencies: { "@11ty/eleventy": "3.1.7" },
        type: "module",
        scripts: { build: "npx @11ty/eleventy" },
      },
      file: "eleventy.config.js",
      content: ELEVENTY_STARTER_CONFIG,
    },
  ])(
    "allows a verified $host merge and rechecks its host config before writing",
    async ({ manifest, file, content }) => {
      const root = site(manifest, { [file]: content })
      const result = await run(root, ["--agents", "--yes"])
      expect(result.code, result.errors).toBe(0)
      expect(read(root, "AGENTS.md")).toBe(agentInstructions("npm"))
      const plan = await planInit(root, undefined, { agents: "CLAUDE.md" })
      fs.appendFileSync(path.join(root, file), "\n// Unknown settings\n")
      const before = snapshot(root)
      expect(() => applyInit(root, plan)).toThrow(RERUN)
      expect(snapshot(root)).toEqual(before)
    },
  )

  it("writes the instructions into a new AGENTS.md, with the site's package manager", async () => {
    const root = site({ ...STARTER, packageManager: "pnpm@10.0.0" })
    const result = await run(root, ["--agents", "--yes"])
    expect(result.code).toBe(0)
    expect(result.out).toContain(
      "Wrote AGENTS.md, the coding agent instructions",
    )
    const written = read(root, "AGENTS.md")
    expect(written).toBe(agentInstructions("pnpm"))
    expect(written).toContain(
      "run `pnpm run collect`, then `pnpm --silent run check --format json`",
    )
    // A second run finds the heading and keeps the file as it is.
    const again = await planInit(root, undefined, { agents: "AGENTS.md" })
    expect(again.files.find((file) => file.agents)?.action).toBe("keep")
    expect(describePlan(again, false)).toContain(
      "Kept AGENTS.md, which has the coding agent instructions",
    )
  })

  it("adds them after the project's own instructions, in its line endings", async () => {
    const own = "# Project\r\n\r\nUse tabs.\r\n"
    const root = site(STARTER, { "AGENTS.md": own })
    const plan = await planInit(root, undefined, { agents: "AGENTS.md" })
    expect(describePlan(plan, false)).toContain(
      "Will add the coding agent instructions at the end of AGENTS.md",
    )
    applyInit(root, plan)
    const written = read(root, "AGENTS.md")
    expect(written.startsWith(`${own}\r\n${AGENT_HEADING}\r\n`)).toBe(true)
    expect(written.replace(/\r\n/g, "\n")).toBe(
      `${own.replace(/\r\n/g, "\n")}\n${agentInstructions("npm")}`,
    )
    // A file with no line ending at its end gets one before the blank line.
    const bare = site(STARTER, { "CLAUDE.md": "@AGENTS.md" })
    applyInit(bare, await planInit(bare, undefined, { agents: "CLAUDE.md" }))
    expect(read(bare, "CLAUDE.md")).toBe(
      `@AGENTS.md\n\n${agentInstructions("npm")}`,
    )
  })

  it("accepts a named site-root Markdown file", async () => {
    const root = site()
    const named = await run(root, ["--agents", "CLAUDE.md", "--yes"])
    expect(named.code).toBe(0)
    expect(read(root, "CLAUDE.md")).toBe(agentInstructions("npm"))
    expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
    expect((await run(root, ["--agents", "../AGENTS.md"])).errors).toMatch(
      /directly in the site's top-level folder/,
    )
    fs.mkdirSync(path.join(root, "notes.md"))
    expect((await run(root, ["--agents", "notes.md", "--yes"])).out).toMatch(
      /expected a file at notes\.md/,
    )
    for (const argv of [
      ["--agents", "A.md", "--agents", "B.md"],
      ["--agents", "A.md", "B.md"],
    ])
      expect((await run(root, argv)).errors).toContain(USAGE)
  })

  it.each(["package.json", "cudoc.config.mjs", "next.config.mjs"])(
    "rejects the non-Markdown file %s before writing",
    async (name) => {
      const root = site()
      const before = snapshot(root)
      expect((await run(root, ["--agents", name, "--yes"])).errors).toMatch(
        /not a Markdown file/,
      )
      expect(snapshot(root)).toEqual(before)
    },
  )

  it.each([
    ["notes/AGENTS.md", STARTER, {}],
    ["docs/AGENTS.md", STARTER, {}],
    [
      "src/pages/AGENTS.md",
      { dependencies: { "@docusaurus/core": "3.10.2" } },
      {
        "docusaurus.config.js": DOCUSAURUS_STARTER_CONFIG,
      },
    ],
    [
      "dist/AGENTS.md",
      {
        dependencies: { "@astrojs/starlight": "0.43.2", astro: "7.5.0" },
      },
      {},
    ],
  ] as const)(
    "rejects the nested path %s before writing",
    async (name, manifest, files) => {
      const root = site(manifest, files)
      const before = snapshot(root)
      const result = await run(root, ["--agents", name, "--yes"])
      expect(result.code).toBe(1)
      expect(result.errors).toContain(`${name} is not there`)
      expect(snapshot(root)).toEqual(before)
    },
  )

  it("rejects a nested link name even when its target is top-level", async () => {
    const root = site(STARTER, {
      "notes/own.md": "# Notes\n",
      "CLAUDE.md": "# Own\n",
    })
    fs.symlinkSync("../CLAUDE.md", path.join(root, "notes/AGENTS.md"))
    const before = snapshot(root)
    expect(() =>
      planInit(root, undefined, { agents: "notes/AGENTS.md" }),
    ).toThrow(/directly in the site's top-level folder/)
    expect(snapshot(root)).toEqual(before)
  })

  it.each(["CLAUDE.md", "notes/guide.md", "package.json", "missing.md"])(
    "prints instructions and examples for an agent link to %s",
    async (target) => {
      const root = site(STARTER, {
        "CLAUDE.md": "# Own\n",
        "notes/guide.md": "# Notes\n",
      })
      const link = path.join(root, "AGENTS.md")
      fs.symlinkSync(target, link)
      const result = await run(root, ["--agents", "--yes"])
      expect(result.code, result.errors).toBe(0)
      expect(result.out).toContain("symbolic link at AGENTS.md")
      expect(result.out).toContain("--- AGENTS.md ---")
      expect(result.out).toContain("--- reference.md ---")
      expect(result.out).not.toContain("Check the first embed")
      expect(fs.readlinkSync(link)).toBe(target)
      expect(read(root, "CLAUDE.md")).toBe("# Own\n")
      expect(read(root, "notes/guide.md")).toBe("# Notes\n")
      expect(fs.existsSync(path.join(root, "docs"))).toBe(false)
    },
  )

  it("places the examples without --agents when AGENTS.md is a link, and says why the flag cannot write there", async () => {
    const root = site(STARTER, { "CLAUDE.md": "# Own\n" })
    const link = path.join(root, "AGENTS.md")
    fs.symlinkSync("CLAUDE.md", link)
    const plan = await planInit(root)
    expect(plan.automaticIssue).toBeUndefined()
    expect(plan.firstPage?.sentence).toBe(EXAMPLE_SENTENCE)
    const result = await run(root, ["--yes"])
    expect(result.code, result.errors).toBe(0)
    expect(read(root, "docs/cudoc-example/reference.md")).toContain(
      EXAMPLE_SENTENCE,
    )
    expect(result.out).toContain("Check the first embed")
    expect(result.out).toContain(
      "Init cannot write them into AGENTS.md (symbolic link at AGENTS.md); add them by hand, or name another top-level Markdown file with cudoc init --agents <file>.",
    )
    expect(result.out).not.toContain("cudoc init --agents writes them")
    expect(result.out).not.toContain("--- AGENTS.md ---")
    expect(fs.readlinkSync(link)).toBe("CLAUDE.md")
    expect(read(root, "CLAUDE.md")).toBe("# Own\n")
  })

  it("checks a new agent link before writing, even with an unchanged target", async () => {
    const own = "# Own\n"
    const root = site(STARTER, { "CLAUDE.md": own, "AGENTS.md": own })
    const link = path.join(root, "AGENTS.md")
    const plan = await planInit(root, undefined, { agents: "AGENTS.md" })
    expect(plan.files.find((file) => file.agents)?.action).toBe("append")
    fs.unlinkSync(link)
    fs.symlinkSync("CLAUDE.md", link)
    const before = snapshot(root)
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(snapshot(root)).toEqual(before)
  })

  it("accepts a top-level Markdown name starting with two dots", async () => {
    const root = site()
    const named = "..instructions.md"
    applyInit(root, await planInit(root, undefined, { agents: named }))
    expect(read(root, named)).toBe(agentInstructions("npm"))
  })

  it("prints manual instructions when Eleventy has no confirmed configuration", async () => {
    const root = site({
      dependencies: { "@11ty/eleventy": "3.1.7" },
      scripts: { build: "npx @11ty/eleventy" },
    })
    const result = await run(root, ["--agents", "--yes"])
    expect(result.code, result.errors).toBe(0)
    expect(result.out).toContain(
      "Eleventy can publish Markdown from the site's top-level folder",
    )
    expect(result.out).toContain("--- AGENTS.md ---")
    expect(result.out).toContain("check.html#for-coding-agents")
    expect(fs.existsSync(path.join(root, "AGENTS.md"))).toBe(false)
    expect(fs.existsSync(path.join(root, "cudoc.config.mjs"))).toBe(true)
  })

  it("prints both examples and instructions when the document folder points to the site root", async () => {
    const root = site()
    const link = path.join(root, "docs")
    fs.symlinkSync(".", link)
    const result = await run(root, ["--agents", "--dry-run"])
    expect(result.code, result.errors).toBe(0)
    expect(result.out).toContain("symbolic link at docs")
    expect(result.out).toContain("--- AGENTS.md ---")
    expect(result.out).toContain("--- reference.md ---")
    expect(result.out).not.toContain("Check the first embed")
    expect(fs.readlinkSync(link)).toBe(".")
  })

  it("checks the document folder again before writing agent instructions", async () => {
    const root = site()
    const before = snapshot(root)
    const link = path.join(root, "docs")
    const plan = await planInit(root, undefined, { agents: "AGENTS.md" })
    fs.symlinkSync(".", link)
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(fs.readlinkSync(link)).toBe(".")
    fs.unlinkSync(link)
    expect(snapshot(root)).toEqual(before)
  })

  it("names the example's reference page as the first embed's source, not an --agents file like it", async () => {
    const plan = await planInit(site(), undefined, {
      agents: "agent-reference.md",
    })
    expect(plan.files.some((file) => file.file === "agent-reference.md")).toBe(
      true,
    )
    expect(plan.firstPage?.source).toBe("docs/cudoc-example/reference.md")
  })

  it("counts the heading only outside a code fence", async () => {
    const quoted = `# Notes\n\n\`\`\`md\n${AGENT_HEADING}\n\`\`\`\n`
    const fenced = site(STARTER, { "AGENTS.md": quoted })
    expect(
      (await planInit(fenced, undefined, { agents: "AGENTS.md" })).files.find(
        (file) => file.agents,
      )?.action,
    ).toBe("append")
    const real = site(STARTER, { "AGENTS.md": `# Notes\n\n${AGENT_HEADING}\n` })
    expect(
      (await planInit(real, undefined, { agents: "AGENTS.md" })).files.find(
        (file) => file.agents,
      )?.action,
    ).toBe("keep")
  })

  it("writes nothing when the file changes after planning", async () => {
    const root = site(STARTER, { "AGENTS.md": "# Project\n" })
    const plan = await planInit(root, undefined, { agents: "AGENTS.md" })
    fs.writeFileSync(path.join(root, "AGENTS.md"), "# Project, edited\n")
    expect(() => applyInit(root, plan)).toThrow(RERUN)
    expect(read(root, "AGENTS.md")).toBe("# Project, edited\n")
    expect(fs.existsSync(path.join(root, "cudoc.config.mjs"))).toBe(false)
  })

  it("leaves the site as it was when a write is cut short", async () => {
    // Each write in turn stops after a few bytes, as a full disk stops it:
    // a new example, the agent file it appends to, and package.json last.
    const cases: [string, (data: string) => boolean][] = [
      ["a new example", (data) => data.includes("cudoc-embed")],
      ["the appended agent file", (data) => data.startsWith("# Project")],
      ["package.json", (data) => data.includes('"scripts"')],
    ]
    const real = fs.writeFileSync.bind(fs)
    for (const [name, cut] of cases) {
      const root = site(STARTER, { "AGENTS.md": "# Project\n" })
      const before = snapshot(root)
      const plan = await planInit(root, undefined, { agents: "AGENTS.md" })
      const spy = vi
        .spyOn(fs, "writeFileSync")
        .mockImplementation((file, data, options) => {
          if (typeof data === "string" && cut(data)) {
            real(file, data.slice(0, 3), options)
            throw Object.assign(new Error("no space left"), { code: "ENOSPC" })
          }
          real(file, data, options)
        })
      try {
        expect(() => applyInit(root, plan), name).toThrow("no space left")
      } finally {
        spy.mockRestore()
      }
      expect(snapshot(root), name).toEqual(before)
      expect(fs.existsSync(path.join(root, "docs")), name).toBe(false)
    }
  })

  it("puts the agent file back when every later write fails, and leaves no copies", async () => {
    const root = site(STARTER, { "AGENTS.md": "# Project\n" })
    const before = snapshot(root)
    const plan = await planInit(root, undefined, { agents: "AGENTS.md" })
    // A full disk: every write from package.json's on fails.
    const real = fs.writeFileSync.bind(fs)
    let full = false
    const spy = vi
      .spyOn(fs, "writeFileSync")
      .mockImplementation((file, data, options) => {
        if (typeof file === "string" && file.includes(".package.json."))
          full = true
        if (full)
          throw Object.assign(new Error("no space left"), { code: "ENOSPC" })
        real(file, data, options)
      })
    try {
      expect(() => applyInit(root, plan)).toThrow("no space left")
    } finally {
      spy.mockRestore()
    }
    expect(snapshot(root)).toEqual(before)
    // A finished run keeps no originals or copies beside the files.
    const done = site(STARTER, { "AGENTS.md": "# Project\n" })
    applyInit(done, await planInit(done, undefined, { agents: "AGENTS.md" }))
    expect(
      fs.readdirSync(done).filter((name) => name.includes(".cudoc-")),
    ).toEqual([])
  })

  it("keeps a finished run when an original cannot be removed after it", async () => {
    const root = site(STARTER, { "AGENTS.md": "# Project\n" })
    const plan = await planInit(root, undefined, { agents: "AGENTS.md" })
    const real = fs.rmSync.bind(fs)
    const spy = vi.spyOn(fs, "rmSync").mockImplementation((file, options) => {
      if (String(file).includes(".cudoc-old-"))
        throw Object.assign(new Error("denied"), { code: "EACCES" })
      real(file, options)
    })
    try {
      applyInit(root, plan)
    } finally {
      spy.mockRestore()
    }
    expect(read(root, "AGENTS.md")).toContain(
      "## Checking documentation references",
    )
    expect(JSON.parse(read(root, "package.json")).scripts.collect).toBe(
      "cudoc collect --config cudoc.config.mjs",
    )
    expect(fs.existsSync(path.join(root, "cudoc.config.mjs"))).toBe(true)
  })

  it("keeps the mode of a file it replaces, group write included", async () => {
    const root = site(STARTER, { "AGENTS.md": "# Project\n" })
    fs.chmodSync(path.join(root, "AGENTS.md"), 0o664)
    fs.chmodSync(path.join(root, "package.json"), 0o664)
    applyInit(root, await planInit(root, undefined, { agents: "AGENTS.md" }))
    for (const file of ["AGENTS.md", "package.json"])
      expect(fs.statSync(path.join(root, file)).mode & 0o777, file).toBe(0o664)
  })

  it("rolls back when a script destination link moves before rename", () => {
    const root = site()
    const manifest = path.join(root, "package.json")
    const first = path.join(root, "first.json")
    const second = path.join(root, "second.json")
    fs.renameSync(manifest, first)
    fs.copyFileSync(first, second)
    fs.symlinkSync(first, manifest)
    const plan = planInit(root)
    const before = snapshot(root)
    const link = fs.linkSync
    const spy = vi
      .spyOn(fs, "linkSync")
      .mockImplementation((existing, backup) => {
        link(existing, backup)
        if (existing === first) {
          fs.unlinkSync(manifest)
          fs.symlinkSync(second, manifest)
        }
      })
    try {
      expect(() => applyInit(root, plan)).toThrow(RERUN)
    } finally {
      spy.mockRestore()
    }
    expect(fs.readlinkSync(manifest)).toBe(second)
    expect(snapshot(root)).toEqual(before)
  })

  it("keeps a copy of the original where the file system has no hard links", async () => {
    const root = site(STARTER, { "AGENTS.md": "# Project\n" })
    const plan = await planInit(root, undefined, { agents: "AGENTS.md" })
    const spy = vi.spyOn(fs, "linkSync").mockImplementation(() => {
      throw Object.assign(new Error("not supported"), { code: "ENOTSUP" })
    })
    try {
      applyInit(root, plan)
    } finally {
      spy.mockRestore()
    }
    expect(read(root, "AGENTS.md")).toContain(
      "## Checking documentation references",
    )
    expect(
      fs.readdirSync(root).filter((name) => name.includes(".cudoc-")),
    ).toEqual([])
  })

  it("refuses a file ending in an open fence", async () => {
    const fenced = site(STARTER, {
      "AGENTS.md": "# Project\n\n~~~text\nnotes\n",
    })
    expect(() => planInit(fenced, undefined, { agents: "AGENTS.md" })).toThrow(
      "ends inside a code fence that is never closed",
    )
  })

  it("asks for nothing more when the agent file is the only change", async () => {
    const root = site()
    await run(root, ["--yes"])
    const plan = await planInit(root, undefined, { agents: "AGENTS.md" })
    expect(
      plan.files.filter((file) => file.action === "create").map((f) => f.file),
    ).toEqual(["AGENTS.md"])
    // Without --agents, the last notes say how to get them.
    expect(describePlan(await planInit(root), false)).toContain(
      "cudoc init --agents writes them into AGENTS.md",
    )
  })

  it("runs the JSON alone in every package manager's form", () => {
    for (const [manager, check] of [
      ["npm", "npm run --silent check -- --format json"],
      ["pnpm", "pnpm --silent run check --format json"],
      ["yarn", "yarn --silent run check --format json"],
      ["bun", "bun run --silent check --format json"],
    ] as const)
      expect(agentInstructions(manager)).toContain(
        `run \`${manager} run collect\`, then \`${check}\``,
      )
  })
})
