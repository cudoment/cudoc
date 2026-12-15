# cudoc starter for Next.js

Clone this Next.js site to run an embedding example with the collection and Markdown settings that `cudoc init` prints.

`npm run dev` collects the documents under `docs/` and starts Next.js. Open `/guide`: it embeds the `Limits` section of `docs/cudoc-example/reference.md`. Change the sentence in that section and the guide shows the new one on the same server, with no restart.

The starter serves the example at `/guide` and runs `next dev --webpack` for environments where Turbopack's native bindings cannot load. The webpack rule uses a CommonJS entry point so WebContainers can load the collection watcher. On a local Next.js starter, init prints an example page at `/cudoc-example` and uses `next dev`. Run `npm install` and then `npm run dev` from the starter directory.

| File                                                             | What it holds                                             |
| ---------------------------------------------------------------- | --------------------------------------------------------- |
| `cudoc.config.mjs`, `next.config.mjs`, `package.json`            | The init settings with the webpack rule for WebContainers |
| `docs/cudoc-example/reference.md`, `docs/cudoc-example/index.md` | The section, and the page that embeds it                  |
| `loader.cjs`                                                     | The webpack entry point for the collection watcher        |
| `app/guide/page.jsx`                                             | The route that renders `docs/cudoc-example/index.md`      |

The [Next.js guide](https://cudoment.github.io/cudoc/docs/next.html) explains each step.
