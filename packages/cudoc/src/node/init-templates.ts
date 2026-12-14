/**
 * The files each host guide ends with, as `cudoc init` writes or prints
 * them. `tests/integration/guides.test.ts` holds every one to the guide's
 * code block of the same file, so a guide change has to change this module
 * too. Not a package entry point.
 */

/** The output folder shared by the templates and the init plan. */
export const OUT_DIR: string = ".cudoc/documents"

/** App Router output from create-next-app 16.4.6 with --no-tailwind --no-cache-components. */
export const NEXT_STARTER_CONFIGS: Record<string, string> = {
  "next.config.mjs":
    "/** @type {import('next').NextConfig} */\nconst nextConfig = {\n  /* config options here */\n};\n\nexport default nextConfig;\n",
  "next.config.ts":
    'import type { NextConfig } from "next";\n\nconst nextConfig: NextConfig = {\n  /* config options here */\n};\n\nexport default nextConfig;\n',
}

/** The Next.js guide's `next.config.mjs` after step 5, the file it merges. */
export const NEXT_HOST_CONFIG = `import createMDX from "@next/mdx"
import { libraryLoader } from "cudoc-remark/loader"

const withMDX = createMDX({
  extension: /\\.mdx?$/,
  options: {
    format: "detect",
    remarkPlugins: [
      ["remark-gfm"],
      ["cudoc-remark", { host: "next", syntax: {} }],
      [
        "cudoc-remark/embed",
        { sourceRoot: "docs", outDir: "${OUT_DIR}" },
      ],
    ],
  },
})

const library = libraryLoader("${OUT_DIR}")

export default withMDX({
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  webpack(config) {
    config.module.rules.push({ test: /\\.mdx?$/, use: [library] })
    return config
  },
  turbopack: { rules: { "*.{md,mdx}": { loaders: [library] } } },
})
`

/** The default TypeScript, Tailwind and App Router output of create-next-app 16.4.6. */
export const NEXT_APP_STARTER_CONFIG = `import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
`

/** Step 5 applied to the default App Router configuration. */
export const NEXT_APP_STARTER_MERGE =
  'import type { NextConfig } from "next"\n' +
  NEXT_HOST_CONFIG.replace(
    "export default withMDX({\n",
    "const nextConfig: NextConfig = {\n  cacheComponents: true,\n  partialPrefetching: true,\n",
  )
    .replace(
      '  turbopack: { rules: { "*.{md,mdx}": { loaders: [library] } } },',
      `  turbopack: {
    rules: {
      "*.{md,mdx}": { loaders: [library] },
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },`,
    )
    .replace(/\n}\)\n$/, "\n}\n\nexport default withMDX(nextConfig)\n")

/** The Next.js guide's `cudoc.config.mjs`, as step 6 shows it. */
export const NEXT_CONFIG = `export default {
  sourceRoot: "docs",
  outDir: "${OUT_DIR}",
  host: "next",
  syntax: {},
  check: { assetDirs: ["public"] },
}
`

export const DOCUSAURUS_CONFIG = `import path from "node:path"
import { createRequire } from "node:module"
import { cudocRemarkPlugins } from "cudoc-docusaurus"
import { createCompilerCapture } from "cudoc-remark"

/** The options docusaurus.config.mjs passes to cudocRemarkPlugins. */
export const documentOptions = { syntax: {} }

// Docusaurus's own MDX processor, the one @docusaurus/core depends on. It
// is not a public entry point, and is loaded only when collection runs.
const processor = () =>
  createRequire(
    createRequire(import.meta.url).resolve("@docusaurus/core/package.json"),
  )("@docusaurus/mdx-loader/lib/processor.js")

export default {
  sourceRoot: "docs",
  outDir: "${OUT_DIR}",
  routeBase: "/docs",
  host: "docusaurus",
  // Change it whenever these settings or the Docusaurus version change.
  compilerId: "docusaurus-v1",
  ...documentOptions,
  async compiler(source, { filePath, options }) {
    // An image named through Docusaurus's \`@site\` alias is recorded at the
    // address the site serves it from, which the check and the export find.
    const capture = createCompilerCapture({ aliases: { "@site/static/": "/" } })
    const compile = await processor().createProcessorUncached({
      format: options.format,
      options: {
        siteDir: process.cwd(),
        // The site's \`staticDirectories\`, where \`/img/…\` images resolve.
        staticDirs: [path.resolve("static")],
        admonitions: true,
        removeContentTitle: false,
        // The \`markdown\` settings of docusaurus.config.mjs, with Docusaurus's
        // defaults for anything the site does not set.
        markdownConfig: {
          anchors: { maintainCase: false },
          hooks: {
            onBrokenMarkdownLinks: "warn",
            onBrokenMarkdownImages: "throw",
          },
          mdx1Compat: { comments: true, admonitions: true, headingIds: true },
          emoji: true,
          mermaid: false,
        },
        beforeDefaultRemarkPlugins: [
          ...cudocRemarkPlugins(documentOptions),
          capture.remark,
        ],
        rehypePlugins: [capture.rehype],
      },
    })
    await compile.process({
      content: source,
      filePath,
      frontMatter: {},
      compilerName: "server",
    })
    return capture.read()
  },
  check: { assetDirs: ["static"] },
}
`

export const DOCUSAURUS_HOST_CONFIG = `import path from "node:path"
import { cudocParseFrontMatter, cudocRemarkPlugins } from "cudoc-docusaurus"
import embed from "cudoc-remark/embed"
import { libraryLoader } from "cudoc-remark/loader"
import { documentOptions } from "./cudoc.config.mjs"

export default {
  // Your site's own settings stay as they are.
  title: "My docs",
  url: "https://docs.example.com",
  baseUrl: "/",
  markdown: {
    format: "detect",
    parseFrontMatter: cudocParseFrontMatter(documentOptions),
  },
  presets: [
    [
      "classic",
      {
        docs: {
          path: "docs",
          routeBasePath: "docs",
          beforeDefaultRemarkPlugins: cudocRemarkPlugins(documentOptions),
          remarkPlugins: [
            [embed, { sourceRoot: "docs", outDir: "${OUT_DIR}" }],
          ],
        },
        theme: { customCss: "./src/css/custom.css" },
      },
    ],
  ],
  plugins: [
    () => ({
      name: "cudoc-library",
      configureWebpack: () => ({
        module: {
          rules: [
            {
              test: /\\.mdx?$/,
              include: [path.resolve("docs")],
              use: [libraryLoader("${OUT_DIR}")],
            },
          ],
        },
      }),
    }),
  ],
}
`

// The classic JavaScript and TypeScript configurations, which
// create-docusaurus 3.10.2 copies byte for byte from its templates/classic
// and templates/classic-typescript (MIT, copyright Facebook, Inc. and its
// affiliates). Each is matched under its own name, and the printed merge with
// the v4 flag kept under either.
const DOCUSAURUS_STARTER_CONFIGS: Record<string, string> = {
  "docusaurus.config.js": `// @ts-check
// \`@type\` JSDoc annotations allow editor autocompletion and type checking
// (when paired with \`@ts-check\`).
// There are various equivalent ways to declare your Docusaurus config.
// See: https://docusaurus.io/docs/api/docusaurus-config

import {themes as prismThemes} from 'prism-react-renderer';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'My Site',
  tagline: 'Dinosaurs are cool',
  favicon: 'img/favicon.ico',

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: true, // Improve compatibility with the upcoming Docusaurus v4
  },

  // Set the production url of your site here
  url: 'https://your-docusaurus-site.example.com',
  // Set the /<baseUrl>/ pathname under which your site is served
  // For GitHub pages deployment, it is often '/<projectName>/'
  baseUrl: '/',

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  organizationName: 'facebook', // Usually your GitHub org/user name.
  projectName: 'docusaurus', // Usually your repo name.

  onBrokenLinks: 'throw',

  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          sidebarPath: './sidebars.js',
          // Please change this to your repo.
          // Remove this to remove the "edit this page" links.
          editUrl:
            'https://github.com/facebook/docusaurus/tree/main/packages/create-docusaurus/templates/shared/',
        },
        blog: {
          showReadingTime: true,
          feedOptions: {
            type: ['rss', 'atom'],
            xslt: true,
          },
          // Please change this to your repo.
          // Remove this to remove the "edit this page" links.
          editUrl:
            'https://github.com/facebook/docusaurus/tree/main/packages/create-docusaurus/templates/shared/',
          // Useful options to enforce blogging best practices
          onInlineTags: 'warn',
          onInlineAuthors: 'warn',
          onUntruncatedBlogPosts: 'warn',
        },
        theme: {
          customCss: './src/css/custom.css',
        },
      }),
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      // Replace with your project's social card
      image: 'img/docusaurus-social-card.jpg',
      colorMode: {
        respectPrefersColorScheme: true,
      },
      navbar: {
        title: 'My Site',
        logo: {
          alt: 'My Site Logo',
          src: 'img/logo.svg',
        },
        items: [
          {
            type: 'docSidebar',
            sidebarId: 'tutorialSidebar',
            position: 'left',
            label: 'Tutorial',
          },
          {to: '/blog', label: 'Blog', position: 'left'},
          {
            href: 'https://github.com/facebook/docusaurus',
            label: 'GitHub',
            position: 'right',
          },
        ],
      },
      footer: {
        style: 'dark',
        links: [
          {
            title: 'Docs',
            items: [
              {
                label: 'Tutorial',
                to: '/docs/intro',
              },
            ],
          },
          {
            title: 'Community',
            items: [
              {
                label: 'Stack Overflow',
                href: 'https://stackoverflow.com/questions/tagged/docusaurus',
              },
              {
                label: 'Discord',
                href: 'https://discordapp.com/invite/docusaurus',
              },
              {
                label: 'X',
                href: 'https://x.com/docusaurus',
              },
            ],
          },
          {
            title: 'More',
            items: [
              {
                label: 'Blog',
                to: '/blog',
              },
              {
                label: 'GitHub',
                href: 'https://github.com/facebook/docusaurus',
              },
            ],
          },
        ],
        copyright: \`Copyright © \${new Date().getFullYear()} My Project, Inc. Built with Docusaurus.\`,
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
      },
    }),
};

export default config;
`,
  "docusaurus.config.ts": `import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

const config: Config = {
  title: 'My Site',
  tagline: 'Dinosaurs are cool',
  favicon: 'img/favicon.ico',

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: true, // Improve compatibility with the upcoming Docusaurus v4
  },

  // Set the production url of your site here
  url: 'https://your-docusaurus-site.example.com',
  // Set the /<baseUrl>/ pathname under which your site is served
  // For GitHub pages deployment, it is often '/<projectName>/'
  baseUrl: '/',

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  organizationName: 'facebook', // Usually your GitHub org/user name.
  projectName: 'docusaurus', // Usually your repo name.

  onBrokenLinks: 'throw',

  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          // Please change this to your repo.
          // Remove this to remove the "edit this page" links.
          editUrl:
            'https://github.com/facebook/docusaurus/tree/main/packages/create-docusaurus/templates/shared/',
        },
        blog: {
          showReadingTime: true,
          feedOptions: {
            type: ['rss', 'atom'],
            xslt: true,
          },
          // Please change this to your repo.
          // Remove this to remove the "edit this page" links.
          editUrl:
            'https://github.com/facebook/docusaurus/tree/main/packages/create-docusaurus/templates/shared/',
          // Useful options to enforce blogging best practices
          onInlineTags: 'warn',
          onInlineAuthors: 'warn',
          onUntruncatedBlogPosts: 'warn',
        },
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    // Replace with your project's social card
    image: 'img/docusaurus-social-card.jpg',
    colorMode: {
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'My Site',
      logo: {
        alt: 'My Site Logo',
        src: 'img/logo.svg',
      },
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'tutorialSidebar',
          position: 'left',
          label: 'Tutorial',
        },
        {to: '/blog', label: 'Blog', position: 'left'},
        {
          href: 'https://github.com/facebook/docusaurus',
          label: 'GitHub',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Docs',
          items: [
            {
              label: 'Tutorial',
              to: '/docs/intro',
            },
          ],
        },
        {
          title: 'Community',
          items: [
            {
              label: 'Stack Overflow',
              href: 'https://stackoverflow.com/questions/tagged/docusaurus',
            },
            {
              label: 'Discord',
              href: 'https://discordapp.com/invite/docusaurus',
            },
            {
              label: 'X',
              href: 'https://x.com/docusaurus',
            },
          ],
        },
        {
          title: 'More',
          items: [
            {
              label: 'Blog',
              to: '/blog',
            },
            {
              label: 'GitHub',
              href: 'https://github.com/facebook/docusaurus',
            },
          ],
        },
      ],
      copyright: \`Copyright © \${new Date().getFullYear()} My Project, Inc. Built with Docusaurus.\`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
`,
}
export const DOCUSAURUS_STARTER_FILES = Object.keys(DOCUSAURUS_STARTER_CONFIGS)
const DOCUSAURUS_V4_MERGES = new Set(
  ["{ v4: true }", "{ v4: true, faster: false }"].map((future) =>
    DOCUSAURUS_HOST_CONFIG.replace(
      "export default {\n",
      `export default {\n  future: ${future},\n`,
    ),
  ),
)

export function docusaurusCompatibility(
  file: string,
  current: string | null,
): "default" | "v4" | "manual" {
  if (current === null || current === DOCUSAURUS_HOST_CONFIG) return "default"
  if (
    DOCUSAURUS_V4_MERGES.has(current) ||
    DOCUSAURUS_STARTER_CONFIGS[file] === current
  )
    return "v4"
  return "manual"
}

export const DOCUSAURUS_CSS = `@import "@cudoment/cudoc/styles.css";
`

export const NEXTRA_CONFIG = `import { cudocRemarkPlugins } from "cudoc-nextra"
import { createCompilerCapture } from "cudoc-remark"

/** The options next.config.mjs passes to cudocRemarkPlugins. */
export const documentOptions = { syntax: {} }

export default {
  sourceRoot: "content",
  outDir: "${OUT_DIR}",
  host: "nextra",
  // Change it whenever these settings or the Nextra version change.
  compilerId: "nextra-v1",
  ...documentOptions,
  async compiler(source, { filePath, options }) {
    // Loaded only when collection runs, not when next.config.mjs reads this.
    const { compileMdx } = await import("nextra/compile")
    const capture = createCompilerCapture()
    await compileMdx(source, {
      filePath,
      codeHighlight: false,
      mdxOptions: {
        format: options.format,
        remarkPlugins: [...cudocRemarkPlugins(documentOptions), capture.remark],
        rehypePlugins: [capture.rehype],
      },
    })
    return capture.read()
  },
  check: { assetDirs: ["public"] },
}
`

export const NEXTRA_HOST_CONFIG = `import nextra from "nextra"
import { cudocRemarkPlugins } from "cudoc-nextra"
import embed from "cudoc-remark/embed"
import { libraryLoader } from "cudoc-remark/loader"
import { documentOptions } from "./cudoc.config.mjs"

const withNextra = nextra({
  mdxOptions: {
    format: "detect",
    remarkPlugins: [
      ...cudocRemarkPlugins(documentOptions),
      [embed, { sourceRoot: "content", outDir: "${OUT_DIR}" }],
    ],
  },
})

export default withNextra({
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  webpack(config) {
    config.module.rules.push({
      test: /\\.mdx?$/,
      use: [libraryLoader("${OUT_DIR}")],
    })
    return config
  },
})
`

/** The docs starter at nextra@4.6.0. */
export const NEXTRA_STARTER_CONFIGS = [
  `import nextra from 'nextra'

const withNextra = nextra({
  latex: true,
  search: {
    codeblocks: false
  },
  contentDirBasePath: '/docs'
})

export default withNextra({
  reactStrictMode: true
})
`,
]

export const NEXTRA_DOCS_HOST_CONFIG = NEXTRA_HOST_CONFIG.replace(
  'sourceRoot: "content"',
  'sourceRoot: "src/content"',
).replace(
  "const withNextra = nextra({\n",
  'const withNextra = nextra({\n  contentDirBasePath: "/docs",\n',
)

export const NEXTRA_DOCS_STARTER_MERGE = NEXTRA_DOCS_HOST_CONFIG.replace(
  '  contentDirBasePath: "/docs",',
  '  latex: true,\n  search: { codeblocks: false },\n  contentDirBasePath: "/docs",',
).replace(
  "export default withNextra({\n",
  "export default withNextra({\n  reactStrictMode: true,\n",
)

export const NEXTRA_LAYOUT = `import "@cudoment/cudoc/styles.css"
`

export const VITEPRESS_MARKDOWN = `import cudoc from "cudoc-vitepress"

export const syntax = { headingAnchor: "both", callout: "cudoc" }

/** The \`markdown\` options of the site, and of the collector's renderer. */
export const markdown = (library) => ({
  config(md) {
    md.use(cudoc, { syntax, library })
  },
})
`

export const VITEPRESS_CONFIG = `import path from "node:path"
import { createMarkdownRenderer } from "vitepress"
import { createDocumentCompiler } from "cudoc-vitepress"
import { markdown, syntax } from "./markdown.mjs"

// The renderer the site builds with, made when collection first needs it. It
// needs no library: collection resolves embeds from the documents it collects.
let compile
export default {
  sourceRoot: "docs",
  outDir: "${OUT_DIR}",
  host: "vitepress",
  routeSuffix: ".html",
  syntax,
  async compiler(source, context) {
    compile ??= createDocumentCompiler(
      await createMarkdownRenderer(path.resolve("docs"), markdown()),
    )
    return compile(source, context)
  },
  // Change it whenever markdown.mjs or the VitePress version changes.
  compilerId: "vitepress-v1",
  // VitePress serves root-relative images from \`public\`.
  check: { assetDirs: ["docs/public"] },
}
`

export const VITEPRESS_HOST_CONFIG = `import { defineConfig } from "vitepress"
import { loadLibrary } from "@cudoment/cudoc/node/library"
import { markdown } from "../../markdown.mjs"

export default defineConfig({
  markdown: markdown(loadLibrary("${OUT_DIR}")),
})
`

// The default-theme configuration written by VitePress 1.6.4, with the two
// JSON strings supplied by the reader replaced by empty strings.
const VITEPRESS_STARTER_CONFIG = `import { defineConfig } from 'vitepress'

// https://vitepress.dev/reference/site-config
export default defineConfig({
  title: "",
  description: "",
  themeConfig: {
    // https://vitepress.dev/reference/default-theme-config
    nav: [
      { text: 'Home', link: '/' },
      { text: 'Examples', link: '/markdown-examples' }
    ],

    sidebar: [
      {
        text: 'Examples',
        items: [
          { text: 'Markdown Examples', link: '/markdown-examples' },
          { text: 'Runtime API Examples', link: '/api-examples' }
        ]
      }
    ],

    socialLinks: [
      { icon: 'github', link: 'https://github.com/vuejs/vitepress' }
    ]
  }
})
`

/** Only configurations whose document paths are known without running them. */
export function isVitePressStarterConfig(text: string, merge: string): boolean {
  if (text === merge) return true
  const [imports, config] = merge.trimEnd().split("\n\n") as [string, string]
  const mergedStarter = VITEPRESS_STARTER_CONFIG.replace(
    "import { defineConfig } from 'vitepress'",
    imports,
  ).replace("export default defineConfig({", config.slice(0, -"\n})".length))
  const normalized = text.replace(
    /^(  (?:title|description): )("(?:\\.|[^"\\\r\n])*")(?=,?$)/gm,
    (line, key: string, value: string) => {
      // The scaffold fills these slots with JSON.stringify.
      try {
        return JSON.stringify(JSON.parse(value)) === value ? `${key}""` : line
      } catch {
        return line
      }
    },
  )
  return normalized === VITEPRESS_STARTER_CONFIG || normalized === mergedStarter
}

export const VITEPRESS_THEME = `import DefaultTheme from "vitepress/theme"
import "@cudoment/cudoc/styles.css"
export default DefaultTheme
`

export const ELEVENTY_MARKDOWN = `import attrs from "markdown-it-attrs"
import anchor from "markdown-it-anchor"
import container from "markdown-it-container"
import { createMarkdownRenderer } from "cudoc-eleventy"

export const syntax = { headingAnchor: "both", callout: "both" }

export const createRenderer = (library) =>
  createMarkdownRenderer({ syntax, library }, (md) => {
    md.use(attrs, { allowedAttributes: ["id"] })
    md.use(anchor, { permalink: anchor.permalink.linkInsideHeader() })
    for (const type of ["warning", "tip", "info", "danger", "details"])
      md.use(container, type)
  })
`

export const ELEVENTY_CONFIG = `import { createDocumentCompiler } from "cudoc-eleventy"
import { createRenderer, syntax } from "./markdown.mjs"

// The renderer the site builds with. It needs no library: collection
// resolves embeds from the documents it collects.
export default {
  sourceRoot: "docs",
  outDir: "${OUT_DIR}",
  host: "eleventy",
  // Eleventy writes directory URLs, so \`reference.md\` is served at \`/reference/\`.
  routeSuffix: "/",
  syntax,
  compiler: createDocumentCompiler(createRenderer()),
  // Change it whenever markdown.mjs or the Eleventy version changes.
  compilerId: "eleventy-v1",
}
`

// These two stock pages use JavaScript front matter, which the collector cannot read.
export const ELEVENTY_STARTER_CONFIG = ELEVENTY_CONFIG.replace(
  'sourceRoot: "docs",',
  'sourceRoot: "content",\n  exclude: ["./about.md", "blog/fifthpost.md"],',
)

const ELEVENTY_IMPORTS = `import { loadLibrary } from "@cudoment/cudoc/node/library"
import { createRenderer } from "./markdown.mjs"
`

const ELEVENTY_REGISTRATION = `  eleventyConfig.setLibrary(
    "md",
    createRenderer(loadLibrary("${OUT_DIR}")),
  )
  eleventyConfig.addPassthroughCopy({
    "node_modules/@cudoment/cudoc/styles.css": "cudoc.css",
  })
`

export const ELEVENTY_HOST_CONFIG = `${ELEVENTY_IMPORTS}
export default function (eleventyConfig) {
${ELEVENTY_REGISTRATION}  return {
    dir: { input: "docs", output: "_site" },
    markdownTemplateEngine: false,
  }
}
`

// 11ty/eleventy-base-blog at abe400c749ac50bb9cb982e9eaa8bf1bd660934d,
// eleventy.config.js (MIT).
const ELEVENTY_BASE_BLOG_CONFIG = `import { IdAttributePlugin, InputPathToUrlTransformPlugin, HtmlBasePlugin } from "@11ty/eleventy";
import { feedPlugin } from "@11ty/eleventy-plugin-rss";
import pluginSyntaxHighlight from "@11ty/eleventy-plugin-syntaxhighlight";
import pluginNavigation from "@11ty/eleventy-navigation";
import { eleventyImageTransformPlugin } from "@11ty/eleventy-img";

import pluginFilters from "./_config/filters.js";
import metadata from "./_data/metadata.js";

/** @param {import("@11ty/eleventy").UserConfig} eleventyConfig */
export default async function(eleventyConfig) {
	// Drafts, see also _data/eleventyDataSchema.js
	eleventyConfig.addPreprocessor("drafts", "*", (data, content) => {
		if (data.draft) {
			data.title = \`\${data.title} (draft)\`;
		}

		if(data.draft && process.env.ELEVENTY_RUN_MODE === "build") {
			return false;
		}
	});

	// Copy the contents of the \`public\` folder to the output folder
	// For example, \`./public/css/\` ends up in \`_site/css/\`
	eleventyConfig
		.addPassthroughCopy({
			"./public/": "/"
		})
		.addPassthroughCopy("./content/feed/pretty-atom-feed.js");

	// Run Eleventy when these files change:
	// https://www.11ty.dev/docs/watch-serve/#add-your-own-watch-targets

	// Watch CSS files
	eleventyConfig.addWatchTarget("css/**/*.css");
	// Watch images for the image pipeline.
	eleventyConfig.addWatchTarget("content/**/*.{svg,webp,png,jpg,jpeg,gif}");

	// Per-page bundles, see https://github.com/11ty/eleventy-plugin-bundle
	// Bundle <style> content and adds a {% css %} paired shortcode
	eleventyConfig.addBundle("css", {
		toFileDirectory: "dist",
		// Add all <style> content to \`css\` bundle (use <style eleventy:ignore> to opt-out)
		// Supported selectors: https://www.npmjs.com/package/posthtml-match-helper
		bundleHtmlContentFromSelector: "style",
	});

	// Bundle <script> content and adds a {% js %} paired shortcode
	eleventyConfig.addBundle("js", {
		toFileDirectory: "dist",
		// Add all <script> content to the \`js\` bundle (use <script eleventy:ignore> to opt-out)
		// Supported selectors: https://www.npmjs.com/package/posthtml-match-helper
		bundleHtmlContentFromSelector: "script",
	});

	// Official plugins
	eleventyConfig.addPlugin(pluginSyntaxHighlight, {
		preAttributes: { tabindex: 0 }
	});
	eleventyConfig.addPlugin(pluginNavigation);
	eleventyConfig.addPlugin(HtmlBasePlugin);
	eleventyConfig.addPlugin(InputPathToUrlTransformPlugin);

	eleventyConfig.addPlugin(feedPlugin, {
		type: "atom", // or "rss", "json"
		outputPath: "/feed/feed.xml",
		script: "pretty-atom-feed.js",
		templateData: {
			eleventyNavigation: {
				key: "Feed",
				order: 4
			}
		},
		collection: {
			name: "posts",
			limit: 10,
		},
		metadata: {
			language: metadata.language,
			title: metadata.title,
			subtitle: metadata.description,
			base: metadata.url,
			author: metadata.author,
		}
	});

	// Image optimization: https://www.11ty.dev/docs/plugins/image/#eleventy-transform
	eleventyConfig.addPlugin(eleventyImageTransformPlugin, {
		// Output formats for each image.
		formats: ["avif", "webp", "auto"],

		// widths: ["auto"],

		failOnError: false,
		htmlOptions: {
			imgAttributes: {
				// e.g. <img loading decoding> assigned on the HTML tag will override these values.
				loading: "lazy",
				decoding: "async",
			}
		},

		sharpOptions: {
			animated: true,
		},
	});

	// Filters
	eleventyConfig.addPlugin(pluginFilters);

	eleventyConfig.addPlugin(IdAttributePlugin, {
		// by default we use Eleventy’s built-in \`slugify\` filter:
		// slugify: eleventyConfig.getFilter("slugify"),
		// selector: "h1,h2,h3,h4,h5,h6", // default
	});

	eleventyConfig.addShortcode("currentBuildDate", () => {
		return (new Date()).toISOString();
	});

	// Features to make your build faster (when you need them)

	// If your passthrough copy gets heavy and cumbersome, add this line
	// to emulate the file copy on the dev server. Learn more:
	// https://www.11ty.dev/docs/copy/#emulate-passthrough-copy-during-serve

	// eleventyConfig.setServerPassthroughCopyBehavior("passthrough");
};

export const config = {
	// Control which files Eleventy will process
	// e.g.: *.md, *.njk, *.html, *.liquid
	templateFormats: [
		"md",
		"njk",
		"html",
		"liquid",
		"11ty.js",
	],

	// Pre-process *.md files with: (default: \`liquid\`)
	markdownTemplateEngine: "njk",

	// Pre-process *.html files with: (default: \`liquid\`)
	htmlTemplateEngine: "njk",

	// These are all optional:
	dir: {
		input: "content",          // default: "."
		includes: "../_includes",  // default: "_includes" (\`input\` relative)
		data: "../_data",          // default: "_data" (\`input\` relative)
		output: "_site"
	},

	// -----------------------------------------------------------------
	// Optional items:
	// -----------------------------------------------------------------

	// If your site deploys to a subdirectory, change \`pathPrefix\`.
	// Read more: https://www.11ty.dev/docs/config/#deploy-to-a-subdirectory-with-a-path-prefix

	// When paired with the HTML <base> plugin https://www.11ty.dev/docs/plugins/html-base/
	// it will transform any absolute URLs in your HTML to include this
	// folder name and does **not** affect where things go in the output folder.

	// pathPrefix: "/",
};
`

/** Merge only the pinned eleventy-base-blog config or the merge it produced. */
export function eleventyStarterMerge(
  text: string | null | undefined,
): string | undefined {
  if (text == null) return undefined
  const originalStart = "export default async function(eleventyConfig) {\n"
  const mergedStart = `${originalStart}${ELEVENTY_REGISTRATION.replace(/^  /gm, "\t")}\n`
  const originalEngine = 'markdownTemplateEngine: "njk",'
  const mergedEngine = "markdownTemplateEngine: false,"
  const imports = `${ELEVENTY_IMPORTS}\n`
  const isStarter = (config: string) => config === ELEVENTY_BASE_BLOG_CONFIG
  if (isStarter(text))
    return (
      imports +
      text
        .replace(originalStart, mergedStart)
        .replace(originalEngine, mergedEngine)
    )
  if (
    text.startsWith(imports) &&
    text.includes(mergedStart) &&
    text.includes(mergedEngine) &&
    isStarter(
      text
        .slice(imports.length)
        .replace(mergedStart, originalStart)
        .replace(mergedEngine, originalEngine),
    )
  )
    return text
}

/**
 * The same for a CommonJS configuration (\`.cjs\`, or \`.js\` outside a
 * module package), which loads the two ES modules with \`import()\`;
 * Eleventy awaits the function.
 */
export const ELEVENTY_HOST_CONFIG_CJS = `module.exports = async function (eleventyConfig) {
  const { loadLibrary } = await import("@cudoment/cudoc/node/library")
  const { createRenderer } = await import("./markdown.mjs")
  eleventyConfig.setLibrary(
    "md",
    createRenderer(loadLibrary("${OUT_DIR}")),
  )
  eleventyConfig.addPassthroughCopy({
    "node_modules/@cudoment/cudoc/styles.css": "cudoc.css",
  })
  return {
    dir: { input: "docs", output: "_site" },
    markdownTemplateEngine: false,
  }
}
`

export const STARLIGHT_CONFIG = `import { createStarlightCompiler } from "cudoc-starlight"

/** The options that change what a page says, given to the site and the collector alike. */
export const documentOptions = {
  syntax: { headingAnchor: "both", callout: "cudoc" },
}

export default {
  sourceRoot: "src/content/docs",
  outDir: "${OUT_DIR}",
  // Starlight serves each page as a directory, such as /guides/setup/.
  routeSuffix: "/",
  host: "starlight",
  ...documentOptions,
  compiler: createStarlightCompiler(documentOptions),
  // Change it whenever these options or the Starlight version change.
  compilerId: "starlight-v1",
  check: { assetDirs: ["public"] },
}
`

export const STARLIGHT_HOST_CONFIG = `import { defineConfig } from "astro/config"
import starlight from "@astrojs/starlight"
import { unified } from "@astrojs/markdown-remark"
import cudocStarlight from "cudoc-starlight"
import { documentOptions } from "./cudoc.config.mjs"

export default defineConfig({
  markdown: { processor: unified() },
  integrations: [
    starlight({
      title: "My Docs",
      customCss: ["@cudoment/cudoc/styles.css", "./src/styles/tables.css"],
    }),
    cudocStarlight(documentOptions),
  ],
})
`

/** The basic template at @astrojs/starlight@0.43.2. */
export const STARLIGHT_STARTER_CONFIGS = [
  `// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// https://astro.build/config
export default defineConfig({
\tintegrations: [
\t\tstarlight({
\t\t\ttitle: 'My Docs',
\t\t\tsocial: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/withastro/starlight' }],
\t\t\tsidebar: [
\t\t\t\t{
\t\t\t\t\tlabel: 'Guides',
\t\t\t\t\titems: [
\t\t\t\t\t\t// Each item here is one entry in the navigation menu.
\t\t\t\t\t\t{ label: 'Example Guide', slug: 'guides/example' },
\t\t\t\t\t],
\t\t\t\t},
\t\t\t\t{
\t\t\t\t\tlabel: 'Reference',
\t\t\t\t\titems: [{ autogenerate: { directory: 'reference' } }],
\t\t\t\t},
\t\t\t],
\t\t}),
\t],
});
`,
]

// The guide adds cudoc to the starter's Starlight options.
const starlightStarterOptions = STARLIGHT_STARTER_CONFIGS[0]!
  .split("\n\t\t\tsocial:")[1]!
  .split("\n\t\t}),")[0]!
  .replace(/^\t+/gm, (tabs) => "  ".repeat(tabs.length))

export const STARLIGHT_STARTER_MERGE = STARLIGHT_HOST_CONFIG.replace(
  '      title: "My Docs",',
  `      title: "My Docs",\n      social:${starlightStarterOptions}`,
)

export const STARLIGHT_CONTENT_CONFIG = `import { defineCollection } from "astro:content"
import { docsLoader } from "@astrojs/starlight/loaders"
import { docsSchema } from "@astrojs/starlight/schema"

export const collections = {
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
}
`

export const STARLIGHT_STARTER_CONTENT_CONFIG = `import { defineCollection } from 'astro:content';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';

export const collections = {
\tdocs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
};
`

export const STARLIGHT_TABLES =
  "/* Starlight draws a line under each table row only. A cell merged across\n   rows also takes a line at each side, so where it ends shows. */\n.sl-markdown-content td[rowspan] {\n  border-inline: 1px solid var(--sl-color-gray-5);\n  padding-inline: 1rem;\n}\n"

/** The commands the agent instructions run, as each package manager prints the JSON alone. */
const AGENT_COMMANDS = {
  npm: ["npm run collect", "npm run --silent check -- --format json"],
  pnpm: ["pnpm run collect", "pnpm --silent run check --format json"],
  yarn: ["yarn run collect", "yarn --silent run check --format json"],
  bun: ["bun run collect", "bun run --silent check --format json"],
} as const

/** The heading the agent instructions start with, which marks a file that has them. */
export const AGENT_HEADING = "## Checking documentation references"

/**
 * The instructions a coding agent follows to fix references, as \`docs/check.md\`
 * shows them with npm and \`cudoc init --agents\` writes them.
 */
export const agentInstructions = (manager: keyof typeof AGENT_COMMANDS) => {
  const [collect, check] = AGENT_COMMANDS[manager]
  return `## Checking documentation references

- After editing documents, run \`${collect}\`, then \`${check}\`, whose output is the JSON alone.
- When collection fails, fix the error it names first. A missing embed source or section stops it, and a check then reads the previous library.
- Always collect again before checking again; the check reads the last collection.
- \`sourcePath\` is the document's path in the library. Under \`roots\` in \`cudoc.config.mjs\`, drop the \`base\` of the root it starts with and join the rest to that root's \`dir\`; under \`sourceRoot\`, join it to that folder, and \`check.roots\` or \`check.sourceRoot\` take their place when set. An \`unused-asset\` issue names its file from the working directory.
- For each issue with a \`position\`, open that file there and fix \`reference\`. \`suggestions\` and \`available\` name targets that exist, not the one the author meant: open the target, compare each candidate's heading and text with the sentence around \`reference\`, and ask the author when it stays unclear.
- An \`unused-asset\` issue has no \`position\`: link the file it names from a document, or delete the file.
- Repeat until a check of every document, without \`--only\`, exits 0. Do not silence a code in \`check.ignore\` to make it pass.
`
}
