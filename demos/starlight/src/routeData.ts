// What every page of the demo adds to Starlight's own route data: the
// notice the other host demos show, in Starlight's banner, and the site's
// `base` in front of the home page's root-relative hero links, which
// Starlight prints as written.
import { defineRouteMiddleware } from '@astrojs/starlight/route-data';

/** The notice's HTML, which astro.config.mjs defines. */
declare const __DEMO_NOTICE__: string;

const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');

export const onRequest = defineRouteMiddleware((context) => {
	const { data } = context.locals.starlightRoute.entry;
	data.banner = { content: __DEMO_NOTICE__ };
	for (const action of data.hero?.actions ?? [])
		if (action.link.startsWith('/') && !action.link.startsWith(base))
			action.link = `${base}${action.link.slice(1)}`;
});
