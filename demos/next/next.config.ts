import type { NextConfig } from "next";
import createMDX from "@next/mdx";
import { libraryLoader } from "cudoc-remark/loader";
import { documentOptions } from "./cudoc.config.mjs";
import { about, demoBase, installedVersion } from "../content/site.mjs";

// Plugins are named by package, with plain JSON options, so Turbopack can
// hand them to its worker; webpack reads the same form.
const withMDX = createMDX({
  extension: /\.mdx?$/,
  options: {
    format: "detect",
    remarkPlugins: [
      ["remark-gfm"],
      ["cudoc-remark", { host: "next", ...documentOptions }],
      [
        "cudoc-remark/embed",
        { sourceRoot: "docs", outDir: ".cudoc/documents", localLinks: true },
      ],
    ],
    // The highlighter: syntax colours in both themes, and the lines a
    // fence's `{…}` marks, which cudoc leaves in the meta.
    rehypePlugins: [
      [
        "rehype-pretty-code",
        { theme: { light: "github-light", dark: "github-dark" } },
      ],
    ],
  },
});

const library = libraryLoader(".cudoc/documents", { localLinks: true });

// What the notice bar says: the release that built these pages and where
// the tour, the guide, the source and the other demos are.
const version = installedVersion(import.meta.dirname, "next");
const demo = about({
  host: "Next.js",
  version,
  starter: "create-next-app defaults",
  name: "next",
  guide: "next",
  tour: "docs/tour/",
});

const nextConfig: NextConfig = {
  // Static files, as GitHub Pages serves them, one directory per page: the
  // documentation site publishes this demo under a path of its own
  // (`docs-site/demos.mjs` sets `CUDOC_DEMO_BASE`). A static export holds
  // no Cache Components, so the starter's `cacheComponents` is gone, and
  // `partialPrefetching`, which needs them, with it.
  output: "export",
  basePath: demoBase.replace(/\/$/, ""),
  trailingSlash: true,
  images: { unoptimized: true },
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  env: {
    CUDOC_DEMO: JSON.stringify({ ...demo, version }),
  },
  webpack(config) {
    config.module.rules.push({ test: /\.mdx?$/, use: [library] });
    // Tailwind under webpack, as the Turbopack rule below gives it: its
    // loader goes last in each of Next.js's own CSS rules, so it reads a
    // stylesheet first.
    for (const rule of config.module.rules)
      for (const one of rule?.oneOf ?? [])
        if (
          one.test instanceof RegExp &&
          one.test.test("globals.css") &&
          Array.isArray(one.use)
        )
          one.use.push("@tailwindcss/webpack");
    return config;
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
      "*.{md,mdx}": { loaders: [library] },
    },
  },
  // Keeps the demo directory to the starter's files and the demo's own.
  agentRules: false,
};

export default withMDX(nextConfig);
