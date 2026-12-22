/**
 * Sets a new site up on each host with `cudoc init` and runs its development
 * loop, the way a reader would.
 *
 * `guide-consumers.mjs` follows each host guide's files and builds the site,
 * but a build is a single collection, and the guide's files are written by
 * the check, not by `cudoc init`. This check starts each host from the shape
 * its official starter has (its scripts, its configuration file's name, its
 * own pages where the starter has some), at the releases the host's example
 * locks. It runs `cudoc init --yes` from the packed core, changes the
 * example's sentence as init says, and runs the `cudoc init --agents --yes`
 * init suggests, which has to write `AGENTS.md` and keep the edited examples
 * where they are. Then it does only what init printed: the install line with
 * cudoc's packages replaced by packed tarballs, the pins, the configuration
 * code merged into the starter's file, and the stylesheet import. Then:
 *
 * - `npm run build` has to finish with the edited sentence in the page
 *   init named;
 * - `cudoc dev`'s first collection after the build has to reuse every
 *   document the build collected;
 * - the script init wrote to start the development server has to show the
 *   page; after only the example's source sentence changes, a host whose
 *   script runs `cudoc dev` shows the new sentence on the same server, one
 *   whose script runs `cudoc dev --restart` shows it once the server has
 *   restarted itself, and one whose script collects first shows it after a
 *   restart by hand; on the same
 *   server, a collection that fails leaves the page as it was until a fix
 *   reaches it, and each host is declared as one kind or the other;
 * - SIGINT has to end the script and the host together.
 *
 * A browser reads every page, since some hosts draw a development page on
 * the client. Pass host names to run only those:
 * `node tests/scripts/dev-consumers.mjs docusaurus starlight`. Set
 * `CUDOC_KEEP_DEV_SITE=1` to keep the sites for a look afterwards. A
 * starter made by each host's own generator today is checked by hand after
 * a release, as tests/scripts/README.md describes; this check holds the
 * starters still.
 */

import { execFileSync, spawn } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  DOCUSAURUS_STARTER_CONFIG,
  ELEVENTY_STARTER_CONFIG,
  ELEVENTY_STARTER_CONTENT_FILES,
  INIT_EXAMPLE_DIRS,
  NEXT_STARTER_BUILD_FILES,
  NEXT_STARTER_DEPENDENCIES,
  NEXTRA_STARTER_CONFIG,
  STARLIGHT_STARTER_CONFIG,
  STARLIGHT_STARTER_CONTENT_CONFIG,
  VITEPRESS_STARTER_CONFIG,
} from "../fixtures/init-starters.mjs"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const PACKAGES_DIR = path.join(ROOT, "packages")
const ENV = {
  ...process.env,
  CUDOC_SKIP_BROWSER_DOWNLOAD: "1",
  NEXT_TELEMETRY_DISABLED: "1",
  ASTRO_TELEMETRY_DISABLED: "1",
  // Astro 7 runs its development server in the background when it detects a
  // coding agent, which a run of this check from one would be; Astro's own
  // background child sets this to skip the detection, and so does this
  // check, which plays a reader at a terminal.
  ASTRO_DEV_BACKGROUND: "1",
}

/**
 * The sentence `cudoc init`'s example section holds, the reader's change
 * before `--agents`, and the changes the running site has to show.
 */
const BEFORE = "Requests are limited to ten per second."
const EDITED = "Requests are limited to five per second."
const AFTER = "Requests are limited to twenty per second."
const THIRD = "Requests are limited to thirty per second."

const NEXTRA_LAYOUT = `import { Footer, Layout, Navbar } from "nextra-theme-docs"
import { Head } from "nextra/components"
import { getPageMap } from "nextra/page-map"
import "nextra-theme-docs/style.css"

export default async function RootLayout({ children }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <Head />
      <body>
        <Layout
          footer={<Footer>My docs</Footer>}
          navbar={<Navbar logo={<b>My docs</b>} />}
          pageMap={await getPageMap("/docs")}
        >
          {children}
        </Layout>
      </body>
    </html>
  )
}
`

/**
 * Each host's starter, held still: what its official generator leaves that
 * `cudoc init` reads, with the releases the host's example locks. `merge`
 * puts init's printed configuration into the starter's own file, as a
 * reader does: where the starter's file holds nothing the printed one lacks,
 * the printed one replaces it. `served` maps the address init names to the
 * file the build writes it to. `port` gives the arguments that move the
 * development server to a free port.
 */
const STARTERS = {
  next: {
    firstPath: "/cudoc-example",
    refresh: true,
    example: "next-mdx",
    dependencies: NEXT_STARTER_DEPENDENCIES,
    scripts: {
      dev: "next dev",
      build: "next build",
      start: "next start",
      lint: "eslint",
    },
    files: {
      ...NEXT_STARTER_BUILD_FILES,
      "src/app/page.tsx":
        "export default function Home() {\n  return <h1>Home</h1>\n}\n",
    },
    served: (url) => `.next/server/app${url}.html`,
    port: (port) => ["-p", port],
  },
  docusaurus: {
    firstPath: "/docs/cudoc-example/",
    refresh: true,
    example: "docusaurus",
    dependencies: [
      "@docusaurus/core",
      "@docusaurus/faster",
      "@docusaurus/preset-classic",
      "@mdx-js/react",
      "prism-react-renderer",
      "react",
      "react-dom",
    ],
    scripts: {
      start: "docusaurus start",
      build: "docusaurus build",
      serve: "docusaurus serve",
    },
    files: {
      "docusaurus.config.js": DOCUSAURUS_STARTER_CONFIG,
      "src/css/custom.css": "/* The site's own styles. */\n",
      "src/pages/index.js": `import Layout from "@theme/Layout"

export default function Home() {
  return <Layout title="Home">Home</Layout>
}
`,
      "docs/intro.md": "# Introduction\n\nThe starter's own page.\n",
    },
    // Keep the starter's v4 defaults, including its Faster bundler.
    merge: (file, printed) =>
      file === "docusaurus.config.js"
        ? printed.replace(
            "export default {\n",
            "export default {\n  future: { v4: true },\n",
          )
        : printed,
    served: (url) => `build${url}index.html`,
    port: (port) => ["--port", port, "--no-open"],
  },
  // Nextra's official docs starter: pages in src/content, served at /docs.
  nextra: {
    firstPath: "/docs/cudoc-example",
    refresh: true,
    example: "nextra",
    dependencies: [
      "next",
      "nextra",
      "nextra-theme-docs",
      "react",
      "react-dom",
      "pagefind",
    ],
    scripts: {
      dev: "next --turbopack",
      postbuild:
        "pagefind --site .next/server/app --output-path public/_pagefind",
      build: "next build",
      start: "next start",
    },
    files: {
      "next.config.mjs": NEXTRA_STARTER_CONFIG,
      "src/app/layout.jsx": NEXTRA_LAYOUT,
      "src/app/docs/[[...mdxPath]]/page.jsx": `import { generateStaticParamsFor, importPage } from "nextra/pages"
import { useMDXComponents as getMDXComponents } from "../../../../mdx-components.js"

export const generateStaticParams = generateStaticParamsFor("mdxPath")

export async function generateMetadata(props) {
  const params = await props.params
  const { metadata } = await importPage(params.mdxPath)
  return metadata
}

const Wrapper = getMDXComponents().wrapper

export default async function Page(props) {
  const params = await props.params
  const { default: MDXContent, toc, metadata } = await importPage(
    params.mdxPath,
  )
  return (
    <Wrapper toc={toc} metadata={metadata}>
      <MDXContent {...props} params={params} />
    </Wrapper>
  )
}
`,
      "mdx-components.js": `import { useMDXComponents as getThemeComponents } from "nextra-theme-docs"

const themeComponents = getThemeComponents()

export function useMDXComponents(components) {
  return { ...themeComponents, ...components }
}
`,
      "src/content/index.mdx": "# Introduction\n\nThe starter's own page.\n",
    },
    // Keep the official docs starter's options alongside the printed plugins.
    merge: (file, printed) =>
      file === "next.config.mjs"
        ? printed
            .replace(
              '  contentDirBasePath: "/docs",',
              '  latex: true,\n  search: { codeblocks: false },\n  contentDirBasePath: "/docs",',
            )
            .replace(
              "export default withNextra({\n",
              "export default withNextra({\n  reactStrictMode: true,\n",
            )
        : printed,
    served: (url) => `.next/server/app${url}.html`,
    port: (port) => ["-p", port],
  },
  vitepress: {
    firstPath: "/cudoc-example/",
    refresh: false,
    restart: true,
    example: "vitepress",
    dependencies: ["vitepress"],
    scripts: {
      "docs:dev": "vitepress dev docs",
      "docs:build": "vitepress build docs",
      "docs:preview": "vitepress preview docs",
    },
    files: {
      "docs/.vitepress/config.mjs": VITEPRESS_STARTER_CONFIG,
      "docs/index.md": "# Home\n\nThe starter's own page.\n",
    },
    // Merge the printed imports and markdown option into the starter's config.
    merge: (file, printed) => {
      if (file !== "docs/.vitepress/config.mjs") return printed
      const [imports, config] = printed.trimEnd().split("\n\n")
      return VITEPRESS_STARTER_CONFIG.replace(
        "import { defineConfig } from 'vitepress'",
        imports,
      ).replace(
        "export default defineConfig({",
        config.slice(0, -"\n})".length),
      )
    },
    served: (url) => `docs/.vitepress/dist${url}index.html`,
    port: (port) => ["--port", port],
  },
  eleventy: {
    firstPath: "/cudoc-example/",
    refresh: false,
    restart: true,
    example: "eleventy",
    dependencies: [
      "@11ty/eleventy",
      "@11ty/eleventy-img",
      "@11ty/eleventy-navigation",
      "@11ty/eleventy-plugin-rss",
      "@11ty/eleventy-plugin-syntaxhighlight",
      "luxon",
    ],
    type: "module",
    scripts: {
      build: "npx @11ty/eleventy",
      start: "npx @11ty/eleventy --serve --quiet",
    },
    files: {
      ...ELEVENTY_STARTER_CONTENT_FILES,
      "eleventy.config.js": ELEVENTY_STARTER_CONFIG,
      "content/blog/post.md":
        "---\ntitle: First post\ndate: 2025-01-01\ntags: [posts]\n---\n\nAn existing blog post.\n",
      "content/feed/pretty-atom-feed.js": "",
      "public/.keep": "",
    },
    merge: (file, printed) => {
      if (file !== "eleventy.config.js") return printed
      for (const setting of [
        'input: "content"',
        'includes: "../_includes"',
        'data: "../_data"',
        "eleventyConfig.addPlugin(feedPlugin,",
        "eleventyConfig.addPlugin(pluginFilters);",
      ])
        if (!printed.includes(setting))
          throw new Error(`eleventy: printed merge dropped ${setting}`)
      return printed
    },
    served: (url) => `_site${url}index.html`,
    port: (port) => ["--port", port],
  },
  starlight: {
    firstPath: "/cudoc-example/",
    refresh: true,
    example: "starlight",
    dependencies: ["astro", "@astrojs/starlight", "sharp"],
    type: "module",
    scripts: {
      dev: "astro dev",
      start: "astro dev",
      build: "astro build",
      preview: "astro preview",
    },
    files: {
      "astro.config.mjs": STARLIGHT_STARTER_CONFIG,
      "src/content.config.ts": STARLIGHT_STARTER_CONTENT_CONFIG,
      "src/content/docs/index.mdx":
        "---\ntitle: Welcome\n---\n\nThe starter's own page.\n",
      "src/content/docs/guides/example.md":
        "---\ntitle: Example Guide\n---\n\nThe starter's guide.\n",
      "src/content/docs/reference/example.md":
        "---\ntitle: Example Reference\n---\n\nThe starter's reference.\n",
    },
    merge: (file, printed) => {
      if (file !== "astro.config.mjs") return printed
      const start = STARLIGHT_STARTER_CONFIG.indexOf("\n\t\t\tsocial:")
      const end = STARLIGHT_STARTER_CONFIG.indexOf("\n\t\t}),", start)
      const options = STARLIGHT_STARTER_CONFIG.slice(start, end).replace(
        /^\t+/gm,
        (tabs) => "  ".repeat(tabs.length),
      )
      return printed.replace(
        '      title: "My Docs",',
        `      title: "My Docs",${options}`,
      )
    },
    served: (url) => `dist${url}index.html`,
    port: (port) => ["--port", port],
  },
}

/** Runs one command, printing its output only when it fails. */
function run(command, args, cwd) {
  try {
    return execFileSync(command, args, {
      cwd,
      encoding: "utf8",
      env: ENV,
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 256 * 1024 * 1024,
    })
  } catch (error) {
    throw new Error(
      `${[command, ...args].join(" ")} failed in ${cwd}:\n${`${error.stdout ?? ""}${error.stderr ?? ""}`.slice(-6000)}`,
    )
  }
}

function pack(destination) {
  const tarballs = {}
  for (const entry of fs.readdirSync(PACKAGES_DIR)) {
    const dir = path.join(PACKAGES_DIR, entry)
    const manifestFile = path.join(dir, "package.json")
    if (!fs.existsSync(manifestFile)) continue
    const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"))
    if (manifest.private) continue
    const printed = JSON.parse(
      run(
        "npm",
        ["pack", "--json", "--pack-destination", destination, dir],
        ROOT,
      ),
    )
    const [packed] = Array.isArray(printed) ? printed : Object.values(printed)
    tarballs[manifest.name] = path.join(destination, packed.filename)
  }
  return tarballs
}

/** The version each package resolved to in an example or demo lockfile. */
const lockedIn = (folder) => {
  const lock = JSON.parse(
    fs.readFileSync(path.join(ROOT, folder, "package-lock.json"), "utf8"),
  )
  return (name) => {
    const version = lock.packages[`node_modules/${name}`]?.version
    if (!version) throw new Error(`${folder} does not lock ${name}`)
    return version
  }
}

/** A port nothing listens on. */
const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer()
    server.on("error", reject)
    server.listen(0, () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })

const until = async (what, check, seconds = 180) => {
  const deadline = Date.now() + seconds * 1000
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}

/**
 * What `cudoc init` printed: the install line, the pins, the notes, the
 * first page to open and each file it shows, by path and placement.
 */
function readPrinted(printed) {
  const install = /^ {2}(npm install .+)$/m.exec(printed)?.[1]
  const pins = /Merge these into the overrides[^\n]*\n((?: {2}.*\n)+)/.exec(
    printed,
  )?.[1]
  const open = /open (http:\/\/localhost:\d+(\S*?))\.?$/m.exec(printed)
  // Each file block starts at its `--- path (placement) ---` line and runs
  // to the next one or to the end.
  const blocks = printed
    .split(/\n\n(?=--- \S+ \()/)
    .slice(1)
    .map((part) => {
      const [, file, placement] = /^--- (\S+) \((.+?)\) ---\n/.exec(part)
      return {
        file,
        placement: placement.startsWith("merge")
          ? "merge"
          : placement.startsWith("add")
            ? "top"
            : "new",
        content: `${part.slice(part.indexOf("\n") + 1).trimEnd()}\n`,
      }
    })
  const notes = [...printed.matchAll(/^ {2}- (.+)$/gm)].map(([, note]) => note)
  return {
    install,
    overrides: pins ? JSON.parse(pins).overrides : undefined,
    path: open?.[2] || "/",
    blocks,
    notes,
  }
}

/** Stops a server started in its own process group, and waits for it. */
async function stop(server, exited, output) {
  process.kill(-server.pid, "SIGINT")
  await Promise.race([
    exited,
    new Promise((_, reject) =>
      setTimeout(
        () =>
          reject(new Error(`the script did not end on SIGINT:\n${output()}`)),
        30_000,
      ),
    ),
  ])
}

async function check(name, host, tarballs, workspace, browser) {
  const site = path.join(workspace, name)
  const exampleVersion = lockedIn(`examples/${host.example}`)
  // These starter dependencies are pinned in the demos.
  const demoDependencies = ["@docusaurus/faster", "pagefind", "sharp"]
  if (name === "next") demoDependencies.push(...NEXT_STARTER_DEPENDENCIES)
  if (name === "eleventy")
    demoDependencies.push(
      "@11ty/eleventy-img",
      "@11ty/eleventy-navigation",
      "@11ty/eleventy-plugin-syntaxhighlight",
      "luxon",
    )
  const locked = (dependency) => {
    // The pinned base-blog starter uses RSS, which the demo leaves out.
    if (dependency === "@11ty/eleventy-plugin-rss") return "3.1.0"
    return demoDependencies.includes(dependency)
      ? lockedIn(`demos/${name}`)(dependency)
      : exampleVersion(dependency)
  }
  const write = (file, content) => {
    fs.mkdirSync(path.dirname(path.join(site, file)), { recursive: true })
    fs.writeFileSync(path.join(site, file), content)
  }
  const read = (file) => fs.readFileSync(path.join(site, file), "utf8")
  write(
    "package.json",
    `${JSON.stringify(
      {
        name: `dev-${name}`,
        private: true,
        ...(host.type ? { type: host.type } : {}),
        scripts: host.scripts,
        dependencies: Object.fromEntries(
          host.dependencies.map((dependency) => [
            dependency,
            locked(dependency),
          ]),
        ),
      },
      null,
      2,
    )}\n`,
  )
  for (const [file, content] of Object.entries(host.files)) write(file, content)
  run("npm", ["install", "--no-audit", "--no-fund"], site)

  let eleventyHome
  if (name === "eleventy") {
    run("npm", ["run", "build"], site)
    eleventyHome = read("_site/index.html")
    if (
      !eleventyHome.includes(">Latest 1 Post</h1>") ||
      !eleventyHome.includes("First post")
    )
      throw new Error("eleventy: the starter homepage did not render")
    fs.rmSync(path.join(site, "_site"), { recursive: true })
  }

  // init from the packed core, as `npx @cudoment/cudoc init` runs it.
  const init = (...flags) =>
    run(
      "npm",
      [
        "exec",
        "--yes",
        `--package=${tarballs["@cudoment/cudoc"]}`,
        "--",
        "cudoc",
        "init",
        ...flags,
      ],
      site,
    )
  const printed = init("--yes")
  const plan = readPrinted(printed)
  if (!plan.install)
    throw new Error(`${name}: cudoc init printed no install line:\n${printed}`)
  const source = /change that sentence in (\S+)\./.exec(printed)?.[1]
  const folder = INIT_EXAMPLE_DIRS[name]
  const exampleFiles = `Example files: ${folder}/index.md and ${folder}/reference.md.`
  if (
    source !== `${folder}/reference.md` ||
    plan.path !== host.firstPath ||
    !fs.existsSync(path.join(site, source)) ||
    !fs.existsSync(path.join(site, path.dirname(source), "index.md"))
  )
    throw new Error(`${name}: init did not write both examples:\n${printed}`)
  if (
    fs.existsSync(path.join(site, "AGENTS.md")) ||
    !printed.includes("cudoc init --agents writes them into AGENTS.md.")
  )
    throw new Error(`${name}: init did not suggest --agents:\n${printed}`)
  console.log(`${name}: init wrote both example documents`)

  // The reader changes the sentence, as init says, and then runs the
  // --agents init suggests: the edited examples stay where they are.
  write(source, read(source).replace(BEFORE, EDITED))
  const agents = init("--agents", "--yes")
  if (
    !fs.existsSync(path.join(site, "AGENTS.md")) ||
    !read("AGENTS.md").includes("npm run --silent check -- --format json") ||
    readPrinted(agents).path !== plan.path ||
    !agents.includes(exampleFiles) ||
    agents.includes("To update it") ||
    agents.includes(BEFORE)
  )
    throw new Error(
      `${name}: init --agents did not keep the edited examples and write AGENTS.md:\n${agents}`,
    )
  console.log(`${name}: init --agents after the edit wrote AGENTS.md`)

  const packages = plan.install
    .split(/\s+/)
    .slice(2)
    .map((spec) => {
      const package_ = spec.replace(/(.)@.*$/, "$1")
      return tarballs[package_] ?? `${package_}@${locked(package_)}`
    })
  // Every cudoc package the install pulls in indirectly is the packed one,
  // and the pins init printed go where it said.
  const manifest = JSON.parse(read("package.json"))
  manifest.overrides = {
    ...plan.overrides,
    ...Object.fromEntries(
      Object.entries(tarballs)
        .filter(([package_]) => !packages.includes(tarballs[package_]))
        .map(([package_, file]) => [package_, `file:${file}`]),
    ),
  }
  write("package.json", `${JSON.stringify(manifest, null, 2)}\n`)
  run("npm", ["install", "--no-audit", "--no-fund", ...packages], site)
  // A note init printed that names a dev dependency to install, as the
  // Nextra one names TypeScript 6, at the version the example locks.
  for (const [, package_] of printed.matchAll(
    /npm install --save-dev (\S+?)@\d+/g,
  ))
    run(
      "npm",
      [
        "install",
        "--no-audit",
        "--no-fund",
        "--save-dev",
        `${package_}@${exampleVersion(package_)}`,
      ],
      site,
    )

  for (const block of plan.blocks) {
    const target = path.join(site, block.file)
    if (block.placement === "top")
      write(
        block.file,
        `${block.content}${fs.existsSync(target) ? read(block.file) : ""}`,
      )
    else if (block.placement === "new") {
      if (fs.existsSync(target))
        throw new Error(
          `${name}: init printed ${block.file} as new, and it exists`,
        )
      write(block.file, block.content)
    } else
      write(
        block.file,
        (host.merge ?? ((_, printed) => printed))(block.file, block.content),
      )
  }
  // Next.js also prints the required MDX components when the starter has none.
  for (const note of plan.notes) {
    const components =
      /^Add mdx-components\.jsx, which Next\.js requires for MDX: (.*)$/.exec(
        note,
      )?.[1]
    if (components) write("mdx-components.jsx", `${components}\n`)
  }
  // The stylesheet import init asks for in a note rather than a block.
  for (const note of plan.notes) {
    const layout =
      /^Import "@cudoment\/cudoc\/styles\.css" once, from (\S+)\.$/.exec(
        note,
      )?.[1]
    if (layout)
      write(layout, `import "@cudoment/cudoc/styles.css"\n${read(layout)}`)
  }
  if (name === "docusaurus") {
    // Check what Docusaurus will actually use, including defaults filled in
    // by config validation, before testing the build and the dev server.
    run(
      process.execPath,
      [
        "-e",
        `
        const { loadSiteConfig } = require("@docusaurus/core/lib/server/config");
        loadSiteConfig({ siteDir: process.cwd() }).then(({ siteConfig }) => {
          if (!siteConfig.future.v4.fasterByDefault ||
              !siteConfig.future.faster.rspackBundler)
            throw new Error("The merged starter must use Docusaurus v4 defaults and Rspack");
        });
      `,
      ],
      site,
    )
    if (
      !read("cudoc.config.mjs").includes(
        "mdx1Compat: { comments: false, admonitions: false, headingIds: false }",
      )
    )
      throw new Error(`${name}: cudoc.config.mjs keeps MDX 1 compatibility on`)
  }
  const rerun = run("npx", ["cudoc", "init", "--agents", "--dry-run"], site)
  if (
    !rerun.includes("Kept AGENTS.md") ||
    readPrinted(rerun).path !== plan.path ||
    !rerun.includes(exampleFiles) ||
    rerun.includes("To update it")
  )
    throw new Error(
      `${name}: init did not recognize its examples after the host merge:\n${rerun}`,
    )

  run("npm", ["run", "build"], site)
  if (name === "eleventy") {
    if (
      read("content/index.njk") !== host.files["content/index.njk"] ||
      read("_site/index.html") !== eleventyHome ||
      !read("_site/about/index.html").includes(
        "I am a person that writes stuff.",
      )
    )
      throw new Error(
        "eleventy: init did not preserve the starter homepage beside the embed",
      )
    console.log("eleventy: the build also preserves the starter homepage")
  }
  const page = host.served(plan.path)
  if (!fs.existsSync(path.join(site, page)) || !read(page).includes(EDITED))
    throw new Error(
      `${name}: ${page} lacks the embedded sentence after the build`,
    )
  console.log(`${name}: init set up a site whose build embeds (${page})`)

  // `cudoc dev` starts from what the build collected, since both read the
  // same configuration without `check`.
  const first = run(
    "npx",
    ["cudoc", "dev", "--config", "cudoc.config.mjs", "--", "node", "-e", ""],
    site,
  )
  const pass = /cudoc dev: (\d+) documents, (\d+) compiled, (\d+) reused/.exec(
    first,
  )
  if (!pass || pass[2] !== "0" || pass[3] !== pass[1])
    throw new Error(
      `${name}: cudoc dev did not reuse the build's collection:\n${first}`,
    )
  console.log(
    `${name}: cudoc dev reused all ${pass[1]} documents the build collected`,
  )

  // The development server, through the script init wrote.
  // Docusaurus starts with `start`; init leaves every other host a `dev`.
  const scripts = JSON.parse(read("package.json")).scripts
  const devScript = scripts.dev ? "dev" : "start"
  const script = scripts[devScript]
  // Whether the server shows a change is the host's, declared above; the
  // script init wrote has to be the one that gives it.
  const refresh = host.refresh
  // A host that reads the library only when it starts is run by
  // `cudoc dev --restart`, which starts it again after each collection.
  const restart = host.restart === true
  if (
    script.startsWith("cudoc dev") !== (refresh || restart) ||
    script.includes(" --restart ") !== restart
  )
    throw new Error(
      `${name}: init's ${devScript} script is "${script}", but the host ${refresh ? "shows a collection while it runs" : restart ? "needs cudoc dev --restart" : "needs a restart"}`,
    )
  const port = String(await freePort())
  const url = `http://localhost:${port}${plan.path}`
  const pageText = async () => {
    const tab = await browser.newPage()
    try {
      const response = await tab.goto(url, {
        waitUntil: "load",
        timeout: 60_000,
      })
      if (!response?.ok()) return ""
      await tab.waitForTimeout(500)
      return await tab.locator("body").innerText()
    } catch {
      return ""
    } finally {
      await tab.close()
    }
  }
  const start = () => {
    let output = ""
    const server = spawn("npm", ["run", devScript, "--", ...host.port(port)], {
      cwd: site,
      env: ENV,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    })
    server.stdout.on("data", (chunk) => (output += chunk))
    server.stderr.on("data", (chunk) => (output += chunk))
    const exited = new Promise((resolve) => server.on("exit", resolve))
    return { server, exited, output: () => output }
  }
  let dev = start()
  try {
    await until(`${name}: the first page`, async () =>
      (await pageText()).includes(EDITED),
    )
    console.log(`${name}: ${plan.path} showed the embed in the browser`)
    write(source, read(source).replace(EDITED, AFTER))
    if (refresh || restart) {
      await until(
        `${name}: the changed section ${restart ? "after the restart" : "on the same server"}`,
        async () => (await pageText()).includes(AFTER),
      )
      console.log(
        `${name}: a changed source reached the ${restart ? "restarted" : "running"} server`,
      )
      // A collection that fails keeps the last good library: the source
      // loses the section the page embeds, so nothing is published and the
      // page stays as it was, and putting it back reaches the same server.
      const withSection = read(source).replace(AFTER, THIRD)
      write(source, withSection.replace("## Limits", "## Quotas"))
      await until(`${name}: the failed collection`, async () =>
        /embed 1:/.test(dev.output()),
      )
      const kept = await pageText()
      if (!kept.includes(AFTER) || kept.includes(THIRD))
        throw new Error(`${name}: a failed collection changed the page`)
      write(source, withSection)
      await until(`${name}: the page after the fix`, async () =>
        (await pageText()).includes(THIRD),
      )
      console.log(
        `${name}: a failed collection kept the page, and the fix reached it`,
      )
    } else {
      await stop(dev.server, dev.exited, dev.output)
      dev = start()
      await until(`${name}: the changed section after a restart`, async () =>
        (await pageText()).includes(AFTER),
      )
      console.log(`${name}: a changed source showed after a restart`)
    }
    await stop(dev.server, dev.exited, dev.output)
    dev = undefined
    await until(
      `${name}: the port to close`,
      async () =>
        !(await new Promise((resolve) => {
          const socket = net.connect(Number(port), "localhost")
          socket.on("connect", () => {
            socket.destroy()
            resolve(true)
          })
          socket.on("error", () => resolve(false))
        })),
      30,
    )
    console.log(`${name}: SIGINT ended the script and the host together`)
  } catch (error) {
    // What the script and the host printed is the only record of why a
    // step never came; a CI run keeps nothing else.
    if (dev)
      error.message += `\n--- ${name}: npm run ${devScript} printed ---\n${dev.output().slice(-12_000)}`
    throw error
  } finally {
    if (dev)
      try {
        process.kill(-dev.server.pid, "SIGKILL")
      } catch {}
  }
}

const names = process.argv.slice(2)
for (const name of names)
  if (!STARTERS[name])
    throw new Error(
      `unknown host ${name}; use ${Object.keys(STARTERS).join(", ")}`,
    )
const workspace = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "cudoc-dev-")),
)
console.log(`running cudoc init and the development loop in ${workspace}`)
const { launchBrowser } = await import("cudoc-export/pdf")
const browser = await launchBrowser()
try {
  const tarballs = pack(workspace)
  for (const name of names.length ? names : Object.keys(STARTERS))
    await check(name, STARTERS[name], tarballs, workspace, browser)
} finally {
  await browser.close()
  if (process.env.CUDOC_KEEP_DEV_SITE) console.log(`kept ${workspace}`)
  else fs.rmSync(workspace, { recursive: true, force: true })
}
