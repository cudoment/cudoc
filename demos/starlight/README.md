# cudoc on Starlight

The official Starlight starter with cudoc set up as the [Starlight guide](../../docs/starlight.md) says. It shows the Northlight handbook and the cudoc feature tour from [`demos/content/`](../content/).

The documentation site publishes it at [cudoment.github.io/cudoc/demos/starlight/](https://cudoment.github.io/cudoc/demos/starlight/). [`demos/README.md`](../README.md) explains how the demos are put together.

## Run it

Build the packages at the repository root first, since the demo links them from `packages/`:

```sh
npm ci && npm run build
cd demos/starlight
npm ci
npm run dev      # sync, collect, then the development server
npm run build    # sync, collect, check, then dist/
```

## Where it comes from

The starter is the `starlight` template of `create-astro` 5.3.3, made with `npm create astro@5.3.3 -- starlight --template starlight --no-git --yes`, on Astro 7.4.14 and Starlight 0.43.2, and moved to Astro 7.5.0 since. Astro and Starlight are MIT licensed, © 2021 Fred K. Schott and © 2023 Astro contributors.

These files differ from the starter:

| File                                 | Change                                                                                                                                                                                                               |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`                       | The guide's scripts and packages, Astro and Starlight at the releases `examples/starlight` locks, and `sync`, which copies the shared documents in                                                                   |
| `astro.config.mjs`                   | The guide's `unified()` processor, integration and stylesheets; the demo's title, `base`, GitHub link, sidebar and route middleware                                                                                  |
| `cudoc.config.mjs`                   | Added from the guide. The options add `demos/content/options.mjs` to the guide's syntax settings, and `routeBase` follows `base`                                                                                     |
| `src/styles/tables.css`              | Added from the guide: side lines for a cell merged across rows                                                                                                                                                       |
| `sync.mjs`                           | Runs `demos/content/sync.mjs` into `src/content/docs/handbook/`, beside the starter's home page, and gives a copied page without a `title` one from its `#` heading                                                  |
| `src/routeData.ts`                   | Route middleware: the notice every demo shows, which `astro.config.mjs` builds, in Starlight's banner on every page, and the site's `base` in front of the home page's hero links, which Starlight prints as written |
| `src/content/docs/index.mdx`         | The splash page keeps its hero and `CardGrid`; the hero's first action leads to the feature tour and the cards come from `demos/content/features.json`, each with a link                                             |
| `src/content/docs/guides/example.md` | The host syntax page: the starter's example guide with a Starlight aside and a titled code frame added                                                                                                               |
| `src/content/docs/reference/`        | Removed                                                                                                                                                                                                              |
| `src/content/docs/handbook/`         | Copied in by `npm run sync` and ignored by Git                                                                                                                                                                       |
| `AGENTS.md`                          | Removed: it guides coding agents in a project of its own, and this repository has its own instructions                                                                                                               |
| `README.md`                          | This file                                                                                                                                                                                                            |
| `.gitignore`                         | Also ignores `.cudoc/` and the copied documents                                                                                                                                                                      |
