/**
 * Bundles the extension and its language client into `dist/extension.js`,
 * the one script the VSIX carries. `vscode` is the editor's own module.
 */

import { build } from "esbuild"

await build({
  entryPoints: ["src/extension.ts"],
  outfile: "dist/extension.js",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  external: ["vscode"],
  minify: true,
  sourcemap: false,
  legalComments: "eof",
  logLevel: "warning",
})
