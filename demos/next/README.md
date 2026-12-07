# cudoc on Next.js

The `create-next-app` starter with cudoc set up as the [Next.js guide](../../docs/next.md) says. It shows the Northlight handbook and the cudoc feature tour from [`demos/content/`](../content/).

The documentation site publishes it at [cudoment.github.io/cudoc/demos/next/](https://cudoment.github.io/cudoc/demos/next/). [`demos/README.md`](../README.md) explains how the demos are put together.

## Run it

Build the packages at the repository root first, since the demo links them from `packages/`:

```sh
npm ci && npm run build
cd demos/next
npm ci
npm run dev            # sync, collect, then the development server
npm run build          # sync, collect, check, then the static site in out/
npm run build:webpack  # the same with webpack instead of Turbopack
```

## Where it comes from

The starter is `create-next-app` 16.4.6 with its defaults (TypeScript, ESLint, Tailwind CSS, `src/`, the App Router, Turbopack), made with `npx create-next-app@16.4.6 next --yes`. Next.js and its starter are MIT licensed, © Vercel, Inc.

These files differ from the starter:

| File                     | Change                                                                                                                                                                                                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `package.json`           | The guide's packages and scripts with `sync`, which copies the shared documents in, and `dev:webpack` and `build:webpack`; `rehype-pretty-code` and `shiki` for code, `@tailwindcss/typography` for Markdown with `postcss-selector-parser` 6.1.6 pinned under `overrides`, and `@tailwindcss/webpack` for webpack |
| `next.config.ts`         | The guide's MDX setup with `localLinks`, `rehype-pretty-code`, its loader rules merged with the starter's Tailwind rule, Tailwind under webpack, a static export under `basePath`, the notice bar text, and no `cacheComponents` or `partialPrefetching`                                                           |
| `cudoc.config.mjs`       | Added from the guide. The options come from `demos/content/options.mjs`, and `routeBase` is `/docs`, where the pages are served                                                                                                                                                                                    |
| `src/mdx-components.tsx` | Added from the guide: a link to a page goes through `next/link`, which adds `basePath`                                                                                                                                                                                                                             |
| `src/app/layout.tsx`     | Imports `@cudoment/cudoc/styles.css`; the demo's title and description                                                                                                                                                                                                                                             |
| `src/app/page.tsx`       | The starter's home with the demo's title and text, a header with the tour, the handbook and the guide, a button to the tour and one to the guide, and the three cards from `demos/content/features.json`; the logo imported so its address carries `basePath`                                                      |
| `src/app/notice.tsx`     | Added: the notice bar                                                                                                                                                                                                                                                                                              |
| `src/app/docs/`          | Added: the layout of the handbook and the tour, in `prose`, and the route that serves each document under `docs/`                                                                                                                                                                                                  |
| `src/app/globals.css`    | The typography plugin, the code colours of both themes, the marked lines, and where `prose` and cudoc's output disagree: merged cells' lines and padding, backticks around inline code, the code title joined to its block                                                                                         |
| `docs/`                  | Copied in by `npm run sync` and ignored by Git                                                                                                                                                                                                                                                                     |
| `README.md`, `AGENTS.md` | This file replaces the starter's README; `AGENTS.md` is gone and `agentRules: false` keeps Next.js from writing it again                                                                                                                                                                                           |
| `.gitignore`             | Also ignores `.cudoc/` and the copied documents                                                                                                                                                                                                                                                                    |
