// @ts-check
// `@type` JSDoc annotations allow editor autocompletion and type checking
// (when paired with `@ts-check`).
// There are various equivalent ways to declare your Docusaurus config.
// See: https://docusaurus.io/docs/api/docusaurus-config

import path from 'node:path';
import {themes as prismThemes} from 'prism-react-renderer';
import {cudocRemarkPlugins} from 'cudoc-docusaurus';
import embed from 'cudoc-remark/embed';
import {libraryLoader} from 'cudoc-remark/loader';
import {documentOptions} from './cudoc.config.mjs';
import {about, demoBase, installedVersion} from '../content/site.mjs';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

// What the notice bar says: the release that built these pages and where
// the tour, the guide, the source and the other demos are.
const demo = about({
  host: 'Docusaurus',
  version: installedVersion(path.resolve(), '@docusaurus/core'),
  starter: 'official classic starter',
  name: 'docusaurus',
  guide: 'docusaurus',
  tour: 'docs/tour',
});

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'cudoc on Docusaurus',
  tagline:
    'One Markdown handbook, with sections reused across pages, richer tables and checked links, built by Docusaurus.',
  favicon: 'img/favicon.ico',

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: true, // Improve compatibility with the upcoming Docusaurus v4
  },

  // Set the production url of your site here
  url: 'https://cudoment.github.io',
  // Set the /<baseUrl>/ pathname under which your site is served. The
  // documentation site publishes this demo under a path of its own
  // (`docs-site/demos.mjs` sets `CUDOC_DEMO_BASE`).
  baseUrl: demoBase,

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  organizationName: 'cudoment', // Usually your GitHub org/user name.
  projectName: 'cudoc', // Usually your repo name.

  onBrokenLinks: 'throw',

  // `.md` stays Markdown, where `{value}` is text; `.mdx` is MDX.
  markdown: {format: 'detect'},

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
          path: 'docs',
          routeBasePath: 'docs',
          sidebarPath: './sidebars.js',
          beforeDefaultRemarkPlugins: cudocRemarkPlugins(documentOptions),
          remarkPlugins: [
            [embed, {sourceRoot: 'docs', outDir: '.cudoc/documents'}],
          ],
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      }),
    ],
  ],

  plugins: [
    () => ({
      name: 'cudoc-library',
      configureWebpack: () => ({
        module: {
          rules: [
            {
              test: /\.mdx?$/,
              include: [path.resolve('docs')],
              use: [libraryLoader('.cudoc/documents')],
            },
          ],
        },
      }),
    }),
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      // Replace with your project's social card
      image: 'img/docusaurus-social-card.jpg',
      colorMode: {
        respectPrefersColorScheme: true,
      },
      announcementBar: {
        id: 'cudoc-demo',
        content: demo.html,
        isCloseable: false,
      },
      navbar: {
        title: 'cudoc on Docusaurus',
        logo: {
          alt: 'Docusaurus logo',
          src: 'img/logo.svg',
        },
        items: [
          {
            type: 'doc',
            docId: 'index',
            position: 'left',
            label: 'Handbook',
          },
          {
            type: 'doc',
            docId: 'tour',
            position: 'left',
            label: 'Feature tour',
          },
          {
            type: 'doc',
            docId: 'markdown-features',
            position: 'left',
            label: 'Host syntax',
          },
          {
            href: 'https://github.com/cudoment/cudoc',
            label: 'GitHub',
            position: 'right',
          },
        ],
      },
      footer: {
        style: 'dark',
        links: [
          {
            title: 'Demo',
            items: [
              {
                label: 'Handbook',
                to: '/docs/',
              },
              {
                label: 'Feature tour',
                to: '/docs/tour',
              },
            ],
          },
          {
            title: 'cudoc',
            items: demo.links.slice(1).map((link) => ({
              label: link.text,
              href: link.url,
            })),
          },
        ],
        copyright: `The Northlight handbook is fictional. Built with Docusaurus and cudoc.`,
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
      },
    }),
};

export default config;
