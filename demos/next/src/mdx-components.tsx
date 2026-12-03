import type { MDXComponents } from "mdx/types";
import Link from "next/link";

// A link to a page of this site, as cudoc writes a `.md` link and an
// embed's links, goes through next/link, which adds the site's `basePath`.
const components: MDXComponents = {
  a: ({ href, ...props }) =>
    href?.startsWith("/") ? (
      <Link href={href} {...props} />
    ) : (
      <a href={href} {...props} />
    ),
};

export function useMDXComponents(): MDXComponents {
  return components;
}
