import fs from "node:fs";
import path from "node:path";
import { about, demoBase, installedVersion } from "../../content/site.mjs";

// What the notice under the header says: the release that built these pages
// and where the tour, the guide, the source and the other demos are.
const demo = about({
	host: "Eleventy",
	version: installedVersion(path.resolve(), "@11ty/eleventy"),
	starter: "eleventy-base-blog starter",
	name: "eleventy",
	guide: "eleventy",
	tour: "handbook/tour/",
});

export default {
	...demo,
	// HtmlBasePlugin puts the path prefix in front of every root-relative
	// address, so the tour's is given from the site's root.
	links: demo.links.map((link) => ({
		...link,
		url: link.url.startsWith(demoBase)
			? `/${link.url.slice(demoBase.length)}`
			: link.url,
	})),
	// The three cudoc features every host demo puts on its home page.
	features: JSON.parse(
		fs.readFileSync(path.resolve("../content/features.json"), "utf8"),
	),
};
