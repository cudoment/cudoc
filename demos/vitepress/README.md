# cudoc on VitePress

The default theme `vitepress init` writes, with cudoc set up as the [VitePress guide](../../docs/vitepress.md) says. It shows the Northlight handbook and the cudoc feature tour from [`demos/content/`](../content/).

The documentation site publishes it at [cudoment.github.io/cudoc/demos/vitepress/](https://cudoment.github.io/cudoc/demos/vitepress/). [`demos/README.md`](../README.md) explains how the demos are put together.

## Run it

Build the packages at the repository root first, since the demo links them from `packages/`:

```sh
npm ci && npm run build
cd demos/vitepress
npm ci
npm run dev      # sync, collect, then the development server
npm run build    # sync, collect, check, then docs/.vitepress/dist/
```

## Where it comes from

The starter is what `vitepress init` writes in VitePress 1.6.4, given `./docs` as the folder and the default theme in JavaScript. VitePress and its starter are MIT licensed, © 2019-present Yuxi (Evan) You.

These files differ from the starter:

| File                              | Change                                                                                                                                                                        |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`                    | The guide's packages and scripts in place of the starter's `docs:dev`, `docs:build` and `docs:preview`, and `sync`, which copies the shared documents in                      |
| `markdown.mjs`                    | Added from the guide. The options come from `demos/content/options.mjs`, and `syntax` adds their table notes to the guide's                                                   |
| `cudoc.config.mjs`, `collect.mjs` | Added from the guide, with the demo's options and `routeBase` following `base`                                                                                                |
| `docs/.vitepress/config.mjs`      | The guide's `markdown`; the demo's title, `base`, menu and sidebar; the notice's text in `themeConfig.demo`; the home page's feature cards from `demos/content/features.json` |
| `docs/.vitepress/theme/index.js`  | Added: the default theme, the cudoc stylesheet the guide imports, and the notice above the hero and every page                                                                |
| `docs/index.md`                   | The hero's text, its first button leading to the feature tour                                                                                                                 |
| `docs/`                           | `api-examples.md` is gone; `markdown-examples.md` stays as the host syntax page. `docs/handbook/` is copied in by `npm run sync` and ignored by Git                           |
| `README.md`                       | This file                                                                                                                                                                     |
| `.gitignore`                      | Added: the dependencies, VitePress's cache and build output, `.cudoc/` and the copied documents                                                                               |
