// Builds the Playground into .cudoc/playground/: index.html, the bundle and
// its stylesheet. The bundle is the workspace packages' source, compiled for
// the browser with the Node modules collection reaches replaced by the shims
// in ./shims. Any other Node import fails the build rather than the page.
import fs from "node:fs"
import { builtinModules } from "node:module"
import path from "node:path"
import { pathToFileURL } from "node:url"
import * as esbuild from "esbuild"

export const ROOT = path.resolve(import.meta.dirname, "../..")
const HERE = import.meta.dirname
const SHIMS = path.join(HERE, "shims")

/** The Node modules the shims stand in for, by the name imported. */
export const SHIMMED = {
  fs: "fs.ts",
  path: "path.ts",
  "path/posix": "path.ts",
  crypto: "crypto.ts",
  module: "module.ts",
  process: "process.ts",
}

const VERSION = JSON.parse(
  fs.readFileSync(path.join(ROOT, "packages/cudoc/package.json"), "utf8"),
).version

const BUILTINS = new Set(builtinModules.filter((name) => !name.startsWith("_")))

/**
 * Sends each Node import to its shim. For the browser, one it has none for
 * fails the build; in Node it stays the real module.
 */
const nodeShims = (platform) => ({
  name: "cudoc-playground-node-shims",
  setup(build) {
    build.onResolve({ filter: /^[a-z_/:]+$/ }, (args) => {
      const name = args.path.replace(/^node:/, "")
      if (!args.path.startsWith("node:") && !BUILTINS.has(name)) return
      const shim = SHIMMED[name]
      if (shim) return { path: path.join(SHIMS, shim) }
      if (platform === "node") return { path: args.path, external: true }
      return {
        errors: [
          {
            text: `${args.path} has no Playground shim (imported from ${path.relative(ROOT, args.importer)})`,
          },
        ],
      }
    })
  },
})

/**
 * Bundles `entry` with the shims, as the page loads it. The parity test
 * bundles the computation alone the same way and runs it in Node, with
 * `platform: "node"` so the few dependencies that ship a browser variant
 * (one decodes character references through the DOM) take their Node one,
 * and the Node modules only those variants import stay Node's own.
 */
export async function bundle({
  entry,
  outfile,
  format = "iife",
  platform = "browser",
}) {
  await esbuild.build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format,
    platform,
    target: "es2022",
    minify: format === "iife",
    sourcemap: false,
    legalComments: "none",
    logLevel: "silent",
    loader: { ".css": "text" },
    inject: [path.join(SHIMS, "global-process.ts")],
    define: {
      __CUDOC_VERSION__: JSON.stringify(VERSION),
      "process.env.NODE_ENV": '"production"',
    },
    plugins: [nodeShims(platform)],
    // A CommonJS dependency's require() of a Node module left external.
    ...(platform === "node" && format === "esm"
      ? {
          banner: {
            js: 'import { createRequire as __playgroundRequire } from "node:module"; const require = __playgroundRequire(import.meta.url);',
          },
        }
      : {}),
  })
}

/**
 * Builds the page into `.cudoc/playground`, which it owns and replaces; it
 * takes no other place, so a mistyped argument cannot empty a folder.
 */
export async function buildPlayground() {
  const outDir = path.join(ROOT, ".cudoc/playground")
  fs.rmSync(outDir, { recursive: true, force: true })
  fs.mkdirSync(outDir, { recursive: true })
  await bundle({
    entry: path.join(HERE, "page.ts"),
    outfile: path.join(outDir, "playground.js"),
  })
  fs.copyFileSync(
    path.join(HERE, "playground.css"),
    path.join(outDir, "playground.css"),
  )
  fs.writeFileSync(
    path.join(outDir, "index.html"),
    fs
      .readFileSync(path.join(HERE, "index.html"), "utf8")
      .replaceAll("{{version}}", VERSION),
  )
  return outDir
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const outDir = await buildPlayground()
  console.log(`playground: built into ${path.relative(ROOT, outDir)}`)
}
