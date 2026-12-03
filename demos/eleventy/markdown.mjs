import path from "node:path"
import attrs from "markdown-it-attrs"
import anchor from "markdown-it-anchor"
import container from "markdown-it-container"
import { createMarkdownRenderer } from "cudoc-eleventy"
import { demoOptions } from "../content/options.mjs"
import { installedVersion } from "../content/site.mjs"

/** The document options every demo adds to its guide's. */
export const documentOptions = demoOptions({
	builder: `Eleventy ${installedVersion(path.resolve(), "@11ty/eleventy")}`,
})

export const syntax = {
	...documentOptions.syntax,
	headingAnchor: "both",
	callout: "both",
}

export const createRenderer = (library) =>
	createMarkdownRenderer({ ...documentOptions, syntax, library }, (md) => {
		md.use(attrs, { allowedAttributes: ["id"] })
		md.use(anchor, { permalink: anchor.permalink.linkInsideHeader() })
		for (const type of ["warning", "tip", "info", "danger", "details"])
			md.use(container, type)
	})
