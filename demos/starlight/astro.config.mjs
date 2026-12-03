// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { unified } from '@astrojs/markdown-remark';
import cudocStarlight from 'cudoc-starlight';
import { documentOptions } from './cudoc.config.mjs';
import path from 'node:path';
import { about, demoBase, installedVersion } from '../content/site.mjs';

// What the banner says: the release that built these pages and where the
// tour, the guide, the source and the other demos are.
const demo = about({
	host: 'Starlight',
	version: installedVersion(path.resolve(), '@astrojs/starlight'),
	starter: 'official Starlight starter',
	name: 'starlight',
	guide: 'starlight',
	tour: 'handbook/tour/',
});

// https://astro.build/config
export default defineConfig({
	// The banner's HTML, for src/routeData.ts.
	vite: { define: { __DEMO_NOTICE__: JSON.stringify(demo.html) } },
	// The documentation site publishes this demo under a path of its own
	// (`docs-site/demos.mjs` sets `CUDOC_DEMO_BASE`).
	base: demoBase,
	// cudoc is a set of remark plugins, which only Astro's unified() processor runs.
	markdown: { processor: unified() },
	integrations: [
		starlight({
			title: 'cudoc on Starlight',
			social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/cudoment/cudoc' }],
			customCss: ['@cudoment/cudoc/styles.css', './src/styles/tables.css'],
			// The notice every host demo shows, and the base in the home page's links.
			routeMiddleware: './src/routeData.ts',
			sidebar: [
				{
					label: 'Northlight handbook',
					items: [
						{ label: 'Overview', slug: 'handbook' },
						{ slug: 'handbook/getting-started' },
						{
							label: 'Reference',
							items: [
								{ slug: 'handbook/reference/endpoints' },
								{ slug: 'handbook/reference/limits' },
								{ slug: 'handbook/reference/errors' },
							],
						},
						{ slug: 'handbook/release-notes' },
					],
				},
				{ label: 'Feature tour', slug: 'handbook/tour' },
				{ label: 'Host syntax', slug: 'guides/example' },
			],
		}),
		cudocStarlight(documentOptions),
	],
});
