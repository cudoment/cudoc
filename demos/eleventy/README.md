# cudoc on Eleventy

The official `eleventy-base-blog` starter with cudoc set up as the [Eleventy guide](../../docs/eleventy.md) says. It shows the Northlight handbook and the cudoc feature tour from [`demos/content/`](../content/).

The documentation site publishes it at [cudoment.github.io/cudoc/demos/eleventy/](https://cudoment.github.io/cudoc/demos/eleventy/). [`demos/README.md`](../README.md) explains how the demos are put together.

## Run it

Build the packages at the repository root first, since the demo links them from `packages/`:

```sh
npm ci && npm run build
cd demos/eleventy
npm ci
npm run dev      # sync, collect, then the development server
npm run build    # sync, collect, check, then _site/
```

## Where it comes from

The starter is [`11ty/eleventy-base-blog`](https://github.com/11ty/eleventy-base-blog) at commit `abe400c749ac50bb9cb982e9eaa8bf1bd660934d` of `main` (2026-12-01), with Eleventy pinned at 3.1.7. The starter is MIT licensed, © 2017–2024 Zach Leatherman, and its `LICENSE` stays here.

The Prism plugin does not mark the lines a code fence's `{…}` names, so the tour's highlighted line shows no mark here; the tour says so in its last section. The starter follows the system's light or dark setting, with no control of its own, and its menu stays in the header at every width.

These files differ from the starter:

| File                                                                                                                                                       | Change                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`                                                                                                                                             | The demo's name; the guide's packages and scripts, `sync` and `check` in place of the starter's scripts; no RSS plugin, `cross-env` or `@zachleat/heading-anchors`               |
| `markdown.mjs`                                                                                                                                             | Added from the guide. The options come from `demos/content/options.mjs`, and `syntax` adds their table notes to the guide's                                                      |
| `limits.md`                                                                                                                                                | Added: what the tour's last section says this host does differently                                                                                                              |
| `cudoc.config.mjs`, `collect.mjs`                                                                                                                          | Added from the guide, with `content` as the folder and the demo's options                                                                                                        |
| `eleventy.config.js`                                                                                                                                       | The guide's renderer, stylesheet copy and `setUseGitIgnore(false)`; a `handbook` collection; no feed; in `export const config`, `markdownTemplateEngine: false` and `pathPrefix` |
| `_data/metadata.js`                                                                                                                                        | The demo's title, description and address                                                                                                                                        |
| `_data/demo.js`                                                                                                                                            | Added: the notice's text and links, and the feature cards from `demos/content/features.json`                                                                                     |
| `_includes/layouts/base.njk`                                                                                                                               | Links `/cudoc.css`, declares `color-scheme`, includes the Prism theme on every page, shows the notice under the header, and drops `<heading-anchors>`                            |
| `_includes/layouts/home.njk`                                                                                                                               | The message box introduces cudoc, its three features and the tour                                                                                                                |
| `content/index.njk`                                                                                                                                        | The starter's post list becomes the handbook's contents                                                                                                                          |
| `content/about.md`                                                                                                                                         | YAML front matter instead of `---js`, and a line about the demo                                                                                                                  |
| `content/handbook/handbook.11tydata.js`                                                                                                                    | Added: the handbook's layout, order and menu entries. The rest of `content/handbook/` is copied in by `npm run sync` and ignored by Git                                          |
| `css/index.css`                                                                                                                                            | Table borders from the guide, and the notice's style                                                                                                                             |
| `content/blog/`, `content/blog.njk`, `content/tags.njk`, `content/tag-pages.njk`, `content/feed/`, `_includes/layouts/post.njk`, `_includes/postslist.njk` | Removed with the blog posts                                                                                                                                                      |
| `.github/`, `netlify.toml`, `vercel.json`                                                                                                                  | Removed: the documentation site deploys the demo                                                                                                                                 |
| `README.md`                                                                                                                                                | This file                                                                                                                                                                        |
| `.gitignore`                                                                                                                                               | Also ignores `.cudoc/` and the copied documents                                                                                                                                  |
