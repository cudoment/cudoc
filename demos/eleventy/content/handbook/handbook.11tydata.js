// The handbook and the feature tour, which ../content/sync.mjs copies into
// this folder: the base layout, a place in the home page's contents and,
// for the handbook's first page and the tour, one in the menu.
const ORDER = [
	"index",
	"getting-started",
	"reference/endpoints",
	"reference/limits",
	"reference/errors",
	"release-notes",
];
const MENU = {
	index: { key: "Handbook", order: 2 },
	tour: { key: "Feature tour", order: 3 },
};
const name = (data) => data.page.filePathStem.replace(/^\/handbook\//, "");

export default {
	layout: "layouts/base.njk",
	eleventyComputed: {
		order: (data) => ORDER.indexOf(name(data)),
		eleventyNavigation: (data) => MENU[name(data)],
	},
};
