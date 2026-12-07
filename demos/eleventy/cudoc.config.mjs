import { createDocumentCompiler } from "cudoc-eleventy"
import { createRenderer, documentOptions, syntax } from "./markdown.mjs"

// The renderer the site builds with. It needs no library: collection
// resolves embeds from the documents it collects.
export default {
	sourceRoot: "content",
	outDir: ".cudoc/documents",
	host: "eleventy",
	// Eleventy writes directory URLs, so `reference.md` is served at `/reference/`.
	// The path prefix a published demo is served under needs no `routeBase`:
	// the starter's HtmlBasePlugin puts it in front of every root-relative
	// address, the ones an embed draws included.
	routeSuffix: "/",
	...documentOptions,
	syntax,
	compiler: createDocumentCompiler(createRenderer()),
	// Change it whenever markdown.mjs or the Eleventy version changes.
	compilerId: "eleventy-v1",
	// The starter copies `public/` to the site's root.
	check: { assetDirs: ["public"] },
}
