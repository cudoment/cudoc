# cudoc on Nextra

The official Nextra docs starter with cudoc set up as the [Nextra guide](../../docs/nextra.md) says. It shows the Northlight handbook and the cudoc feature tour from [`demos/content/`](../content/).

The documentation site publishes it at [cudoment.github.io/cudoc/demos/nextra/](https://cudoment.github.io/cudoc/demos/nextra/). [`demos/README.md`](../README.md) explains how the demos are put together.

## Run it

Build the packages at the repository root first, since the demo links them from `packages/`:

```sh
npm ci && npm run build
cd demos/nextra
npm ci
npm run dev      # sync, collect, then the development server
npm run build    # sync, collect, check, then the static site in out/ and its search index
```

The search finds pages only in a build, since Pagefind indexes the built pages; serve `out/` to try it.

## Where it comes from

The starter is `examples/docs` from [shuding/nextra](https://github.com/shuding/nextra/tree/nextra%404.6.0/examples/docs) at the tag `nextra@4.6.0` (commit `7b2e2223fc3b1c94cb6845ea38d4e1af26d6b5d5`), with its `workspace:*` dependencies set to the release, 4.6.0, and Next.js to the release the Nextra example locks. Nextra and its starter are MIT licensed, © Shu Ding.

These files differ from the starter:

| File                                      | Change                                                                                                                                                                                                               |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`                            | The guide's packages, scripts and `overrides`, `sync`, which copies the shared documents in, `next dev` without `--turbopack`, and the Pagefind index written into the static export                                 |
| `next.config.mjs`                         | The guide's remark plugins, embed plugin and library loader beside the starter's options; a static export under `basePath`, one directory per page, with images left unoptimized; the notice bar text, through `env` |
| `cudoc.config.mjs`, `collect.mjs`         | Added from the guide. The options come from `demos/content/options.mjs`, the content folder is `src/content` and `routeBase` is `/docs`, where the starter serves it                                                 |
| `src/app/layout.jsx`                      | Imports `@cudoment/cudoc/styles.css` and `demo.css`; the demo's title, notice bar, logo, project link and footer; no edit or feedback links                                                                          |
| `src/app/demo.css`                        | Added: an underline for the notice bar links                                                                                                                                                                         |
| `src/app/page.jsx`, `page.module.css`     | The home page: the title, a button to the feature tour and one to the handbook, the three cards from `demos/content/features.json`, and where the skip link leads                                                    |
| `src/app/docs/[[...mdxPath]]/page.jsx`    | Each relative link is spelled from the page's file, so the handbook's home at `/docs` opens the pages it links                                                                                                       |
| `src/app/_meta.js`                        | The header's Handbook and Feature tour; the home page has no sidebar, so its footer shows the theme switch                                                                                                           |
| `src/app/blog/`, `showcase/`, `_ignored/` | Removed                                                                                                                                                                                                              |
| `src/content/`                            | The starter's pages are gone but `advanced/code-highlighting.mdx`, kept as the host syntax page; `_meta.js` orders the handbook. The rest is copied in by `npm run sync` and ignored by Git                          |
| `tour-limits.md`                          | Added: what the tour says Nextra does differently                                                                                                                                                                    |
| `public/demo.png`                         | Removed with the page that showed it                                                                                                                                                                                 |
| `README.md`, `.gitignore`                 | Added                                                                                                                                                                                                                |
