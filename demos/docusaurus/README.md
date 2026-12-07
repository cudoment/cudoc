# cudoc on Docusaurus

The official Docusaurus classic starter with cudoc set up as the [Docusaurus guide](../../docs/docusaurus.md) says. It shows the Northlight handbook and the cudoc feature tour from [`demos/content/`](../content/).

The documentation site publishes it at [cudoment.github.io/cudoc/demos/docusaurus/](https://cudoment.github.io/cudoc/demos/docusaurus/). [`demos/README.md`](../README.md) explains how the demos are put together.

## Run it

Build the packages at the repository root first, since the demo links them from `packages/`:

```sh
npm ci && npm run build
cd demos/docusaurus
npm ci
npm start        # sync, collect, then the development server
npm run build    # sync, collect, check, then build/
```

## Where it comes from

The starter is `create-docusaurus` 3.10.2, template `classic` in JavaScript, made with `npx create-docusaurus@3.10.2 docusaurus classic --javascript`. Docusaurus and its starter are MIT licensed, © Facebook, Inc. and its affiliates.

These files differ from the starter:

| File                                       | Change                                                                                                                                                                                                        |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`                             | The guide's scripts and packages, the `overrides` the guide pins, and `sync`, which copies the shared documents in                                                                                            |
| `docusaurus.config.js`                     | The guide's remark plugins, embed plugin and library loader; `markdown.format: "detect"`; the demo's title, `baseUrl`, notice bar, menu and footer; no blog and no edit links                                 |
| `cudoc.config.mjs`, `collect.mjs`          | Added from the guide. The options come from `demos/content/options.mjs`, `routeBase` follows `baseUrl`, and `mdx1Compat` is off as the starter's `future: { v4: true }` sets it                               |
| `sidebars.js`                              | One sidebar: the handbook, the tour and the host syntax page                                                                                                                                                  |
| `src/pages/index.js`                       | The hero's button leads to the feature tour                                                                                                                                                                   |
| `src/components/HomepageFeatures/index.js` | The three cards come from `demos/content/features.json`, each with a link                                                                                                                                     |
| `src/css/custom.css`                       | Imports `@cudoment/cudoc/styles.css` at the top                                                                                                                                                               |
| `docs/`                                    | The tutorial is gone; `markdown-features.mdx` stays as the host syntax page, its "Create a page" link pointing at a page this site has. The rest of `docs/` is copied in by `npm run sync` and ignored by Git |
| `blog/`                                    | Removed                                                                                                                                                                                                       |
| `README.md`                                | This file                                                                                                                                                                                                     |
| `.gitignore`                               | Also ignores `.cudoc/` and the copied documents                                                                                                                                                               |
