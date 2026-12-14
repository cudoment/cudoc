# Host demos

Each folder here is one host's official starter with cudoc set up as its guide says, showing the same Northlight handbook and feature tour. The documentation site publishes each under `demos/<host>/`.

The demos are for readers, and the examples under [`examples/`](../examples/README.md) are for tests. An example is the smallest site the tests can read; a demo is what a reader of a guide ends up with, on the host release the example locks.

## Layout

The shared content lives in `content/`, and every other folder is one demo:

| Path                    | What it is                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `content/options.mjs`   | `demoOptions({ builder })`: the variables, shared link labels, table notes, `SUCCESS` callout and column split every demo adds to its guide |
| `content/site.mjs`      | `demoBase`, the path the site serves a demo under, and `about()`, the text and links of the notice bar                                      |
| `content/tour/`         | One fragment per feature: front matter with a title, a one-sentence description and what the result must contain, then the Markdown         |
| `content/tour.mjs`      | Builds the feature tour from the fragments: each feature's Markdown as a code block, then the same Markdown as itself                       |
| `content/sync.mjs`      | Copies the handbook from `examples/export/showcase/` (English, no drafts) and writes the tour into a demo's content folder                  |
| `content/features.json` | The three feature cards on every demo's home page                                                                                           |
| `docusaurus/`           | The Docusaurus demo, from `create-docusaurus` 3.10.2 classic                                                                                |
| `starlight/`            | The Starlight demo, from `create-astro` 5.3.3 `starlight`, on Astro 7.5.0                                                                   |
| `vitepress/`            | The VitePress demo, from `vitepress init` 1.6.4 with the default theme                                                                      |
| `eleventy/`             | The Eleventy demo, from `11ty/eleventy-base-blog` at a pinned commit of `main`                                                              |
| `nextra/`               | The Nextra demo, from `shuding/nextra` `examples/docs` at the `nextra@4.6.0` tag                                                            |
| `next/`                 | The Next.js demo, from `create-next-app` 16.4.6 with its defaults                                                                           |

The handbook stays in `examples/export/showcase/`, so the export showcase and every demo read one copy, and the PDF and Word files the demos link are that handbook. `sync.mjs` replaces only the files it writes, so a page the demo keeps beside them, such as its host syntax page, stays. The copies are ignored by Git.

The tour's Markdown panel shows `(=sdk.version)` as written while the result shows 2.8.3. cudoc replaces a variable inside a code block too and has no escape, so `tour.mjs` spells each `(=` in the panel as `(=tour.open)`, a variable whose value is `(=`; cudoc replaces once, which leaves the marker readable.

## Run a demo

Build the packages at the repository root first, since every demo links them from `packages/` with `file:`:

```sh
npm ci && npm run build
cd demos/docusaurus
npm ci
npm run build    # sync, collect, check, then the host's build
npm start        # sync, collect, then the development server
```

`npm run sync` alone copies the shared documents in again. A demo's `build` runs `cudoc check`, so a broken link, anchor, image or embed in the handbook or the tour stops it.

## Check the demos

Four commands cover them, from the repository root:

| Command                                                     | What it checks                                                                                                                                                                                                                                       |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run test:demos`                                        | `tests/demos/`: each demo's own build has the starter's mark and the feature cards on its home page, the tour shows every fragment's Markdown, as written in its code block, and its result, and no page links a `.md` file; then the browser checks |
| `npm run docs:demos`                                        | Builds every demo for the path the documentation site serves it under, into `.cudoc/docs-demos/`, and writes the pages that move readers from old addresses                                                                                          |
| `CUDOC_SITE_DEMOS=$PWD/.cudoc/docs-demos npm run docs:site` | Builds the documentation site with the demos mounted under `demos/`                                                                                                                                                                                  |
| `node docs-site/verify.mjs .cudoc/docs-site`                | Every link and image in the site and its demos opens, no demo links a Markdown file, each old address moves the reader to its tour                                                                                                                   |

The browser checks open the tour at 1280px and 390px, in the light and the dark theme. They measure merged-cell borders, the code title against its block, sideways overflow of the page and of each tab group, and a 4.5:1 contrast for body text, callout text, links and code titles. They also switch tabs from the keyboard with a visible focus ring, switch the theme from its control, and open the phone menu. A demo that is not built skips with the command that builds it, and `CUDOC_STRICT=1` turns that skip into a failure. `npm run lock:examples` refreshes the demo lockfiles with the examples', and `tests/integration/example-locks.test.ts` holds each demo to the host release its example locks.

## Add a host demo

A new demo follows the Docusaurus one, step by step:

1. Generate the starter at the release `examples/<host>/package-lock.json` locks, into `demos/<host>/`, and build it once as it is.
2. Add the guide's packages, with `@cudoment/cudoc` and the adapters as `file:../../packages/<name>`, the guide's `overrides`, and the guide's scripts with `npm run sync &&` in front of the script that collects, `npm run collect` or `cudoc dev`.
3. Copy the guide's `cudoc.config.mjs`. Only these may differ from the guide: file names and paths, the content folder, the deployment prefix (`base`, `routeBase`, from `demoBase`), and the document options, which are `demoOptions({ builder: "<Host> <version>" })`.
4. Merge the guide's registration into the starter's own configuration, and give the host's base path `demoBase`. Leave the starter's layout, header, footer, theme control, search and code highlighting as they are.
5. Point the content folder's sync at the handbook with `node ../content/sync.mjs <folder>`. Add `--limits <file>` when the host cannot show a feature as the others do; its text closes the tour.
6. Put the three cards of `content/features.json` where the starter shows its own features, and make the first call to action the feature tour. Keep one of the starter's Markdown example pages as the host syntax page, and drop its tutorials and blog posts.
7. Ignore the build output, `.cudoc/` and the copied documents in the demo's `.gitignore`, and list the starter's own source files, its build output and the copies in the root `.prettierignore`.
8. Write the demo's `README.md`: the starter, its release and license, and every file that differs from it.
9. Wire it in:
   - In `docs-site/demos.mjs`, replace the host's example entry with one for `demos/<host>`: `page` is the home page, `tour` the tour's address from the demo's root, and `moved` the example's old page, which then leads to the tour.
   - Add the host's row to `HOSTS` in `tests/demos/hosts.ts` and to `DEMO_HOSTS` in `tests/integration/example-locks.test.ts`.
   - Run `npm run lock:examples`.
   - Point the host's demo links in `README.md`, `README.ko.md`, `docs/README.md`, `docs/README.ko.md`, both guides' "See it first" lines and the adapter's package README at `https://cudoment.github.io/cudoc/demos/<host>/`.
10. Run the demo's `npm run build`, `npm run test:demos`, `npm run docs:demos`, `npm run docs:site` with `CUDOC_SITE_DEMOS`, and `verify.mjs`.

Each host has its own work beyond these steps, recorded in the plan the demos follow:

| Host                            | Starter                                            | Work found when the starters were tried                                                                                                                                                                    |
| ------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VitePress 1.6.4                 | `vitepress init`, default theme                    | Replace the starter's `docs:*` scripts with the guide's; create the theme folder; how containers look under `callout: "both"` follows the fix for that defect                                              |
| Nextra 4.6.0                    | `shuding/nextra` `examples/docs` at `nextra@4.6.0` | Content under `src/content` served at `/docs`, so `routeBase: "/docs"`; drop `--turbopack` from the development script; keep the pagefind search                                                           |
| Next.js 16.4.6                  | `create-next-app` defaults (TypeScript, Tailwind)  | Markdown styles from `@tailwindcss/typography`; turn `cacheComponents` off for a static export; merge the guide's `turbopack.rules` with Tailwind's; Tailwind under webpack; `rehype-pretty-code` for code |
| Eleventy 3.1.7                  | `11ty/eleventy-base-blog`, a pinned commit         | Turn `markdownTemplateEngine` off in `export const config`; YAML instead of `---js` front matter; one heading anchor; the Prism theme and table borders                                                    |
| Starlight 0.43.2 on Astro 7.5.0 | `create-astro` starlight template                  | The `unified()` Markdown processor, as the guide sets it; the old address `demos/starlight/portable/` moves to the tour like the others                                                                    |
