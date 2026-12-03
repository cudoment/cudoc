/**
 * The document options every host demo gives its site and its collector,
 * beyond what its guide sets: the values `(=name)` stands for, the link
 * labels the handbook shares, table notes, the `SUCCESS` callout and the
 * column split under "Requirements". A demo's `cudoc.config.mjs` exports
 * `documentOptions = demoOptions({ builder })`, and both the site and the
 * collector read that one export, as the guides have them do.
 *
 * Plain JSON only: Docusaurus loads its config through jiti, and Next.js
 * hands options to a bundler worker that has to serialize them.
 */

/**
 * @param {{ builder: string }} demo `builder` names the host release that
 *   builds the demo, such as `Docusaurus 3.10.2`, which the handbook's
 *   overview prints where the export prints `cudoc-export`.
 */
export function demoOptions({ builder }) {
  return {
    syntax: { tableNote: "cudoc" },
    calloutTypes: ["success"],
    variables: {
      "api.host": "api.northlight.example",
      "site.builder": builder,
      "sdk.version": "2.8.3",
      // The feature tour shows its Markdown with `(=` spelled through this
      // variable: cudoc replaces a marker inside a code block too and has
      // no escape, and it replaces once, so `(=tour.open)sdk.version)`
      // reads `(=sdk.version)` on the page. See `tour.mjs`.
      "tour.open": "(=",
    },
    // Read from the document that uses it: the overview, the guide and the
    // tour all sit at the top of the content folder.
    linkReferences: { "rate limits": "reference/limits.md#windows" },
    tableColumnLayout: [
      {
        section: { depth: 5, titles: ["Requirements"] },
        columnHeaders: ["Prerequisites"],
        split: { minItems: 4, columns: 2 },
      },
    ],
  }
}
