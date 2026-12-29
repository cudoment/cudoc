import path from "node:path"
import { NameMap } from "@cudoment/cudoc/node/resolve-embed"
import type { Element, Root, RootContent } from "hast"
import type { Library, StoredDocument } from "@cudoment/cudoc/node/library"

export type SiteLinkMode = "relative" | "host" | "none"
export const externalUrl = (url: string) =>
  /^(?:[a-z][\w+.-]*:|\/\/)/i.test(url)

/**
 * The address an exported site is served from, ending in `/` so a page's
 * output path resolves under it; undefined without one.
 */
export function servedUrl(value?: string): URL | undefined {
  if (value === undefined) return undefined
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error("cudoc-export: siteUrl must be an absolute HTTP(S) URL")
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error(
      "cudoc-export: siteUrl must be HTTP(S) without credentials, query or fragment",
    )
  url.pathname = url.pathname.replace(/\/?$/, "/")
  return url
}

export function deploymentUrl(
  mode: SiteLinkMode,
  value?: string,
): URL | undefined {
  if (!["relative", "host", "none"].includes(mode))
    throw new Error(`cudoc-export: invalid links mode: ${mode}`)
  if (value === undefined && mode !== "host") return undefined
  let url: URL
  try {
    url = new URL(value ?? "")
  } catch {
    throw new Error(
      "cudoc-export: host links require an absolute HTTP(S) hostUrl",
    )
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error(
      "cudoc-export: hostUrl must be HTTP(S) without credentials, query or fragment",
    )
  url.pathname = url.pathname.replace(/\/?$/, "/")
  return url
}

/** Document routes are relative to the deployment; already-prefixed routes stay intact. */
export function hostedRoute(route: string, base: URL): string {
  const prefix = base.pathname.replace(/\/$/, "")
  return new URL(
    prefix && (route === prefix || route.startsWith(`${prefix}/`))
      ? route
      : `${base.pathname}${route.replace(/^\//, "")}`,
    base,
  ).href
}

/**
 * A URL component decoded, or as written when a `%` in it is not an escape:
 * `100%.md` is then looked up as it stands and reported with its document,
 * instead of ending the export with a bare `URIError`.
 */
export const decodeComponent = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function createTargets(library: Library, base?: URL) {
  const key = (value: string) =>
    decodeComponent(value).replace(/\/$/, "") || "/"
  const routes = new NameMap(
    library.documents.map((doc) => [key(doc.route), doc]),
  )
  const documents = new NameMap(library.documents.map((doc) => [doc.id, doc]))
  const withoutBase = (pathname: string) => {
    const prefix = base?.pathname.replace(/\/$/, "")
    return prefix && (pathname === prefix || pathname.startsWith(`${prefix}/`))
      ? pathname.slice(prefix.length) || "/"
      : pathname
  }
  return {
    withoutBase,
    find(url: string, from: StoredDocument) {
      const [, pathname, suffix] = url.match(/^([^?#]*)(.*)$/)!
      if (!pathname) return { document: from, suffix }
      const decoded = decodeComponent(pathname)
      const sourcePath = path.posix.normalize(
        decoded.startsWith("/")
          ? decoded.slice(1)
          : path.posix.join(path.posix.dirname(from.sourcePath), decoded),
      )
      const routePath = new URL(url, `https://cudoc.invalid${from.route}`)
        .pathname
      const route =
        routes.get(key(pathname.startsWith("/") ? pathname : routePath)) ??
        routes.get(
          key(withoutBase(pathname.startsWith("/") ? pathname : routePath)),
        )
      const id = sourcePath
        .replace(/\.(?:mdx?|html)$/i, "")
        .replace(/\/$/, "")
        .replace(/^\.$/, "")
      const index = documents.get(id ? `${id}/index` : "index")
      // A directory spelled as one, `guide/`, `./` or `..`, names its index
      // document even beside a `guide.md`, as `cudoc check` reads it.
      const bySource = /(?:^|\/)(?:\.\.?)?$/.test(decoded)
        ? (index ?? documents.get(id))
        : (documents.get(id) ?? index)
      // Markdown references name source files; extensionless/native URLs name routes.
      return {
        document: /\.mdx?$/i.test(pathname)
          ? (bySource ?? route)
          : (route ?? bySource),
        suffix,
      }
    },
  }
}

/**
 * A rewritten link: the destination alone, or with attributes for the element
 * that carries it, such as the address a printed link shows beside its text.
 */
export type RewrittenLink =
  string | { href: string; attributes: Record<string, string> }

/** A link turned into its text: what hyperlink removal and a missing target leave. */
const unlink = (node: Element): void => {
  if (node.tagName === "a") node.tagName = "span"
  for (const key of [
    "href",
    "xLinkHref",
    "target",
    "rel",
    "download",
    "ping",
    "hrefLang",
    "referrerPolicy",
    "tabIndex",
  ])
    delete node.properties[key]
  if (node.properties.role === "link") delete node.properties.role
}

/**
 * Apply to the complete page, including generated navigation and raw HTML.
 * A rewrite that gives null keeps the link's text alone.
 */
export function rewritePageLinks(
  tree: Root,
  mode: SiteLinkMode,
  rewrite: (url: string) => RewrittenLink | null,
): void {
  const walk = (node: Root | RootContent) => {
    // A link the page shell resolved through the policy already, marked so
    // that it is not resolved a second time from another location.
    const final =
      node.type === "element" && node.properties.dataCudocFinal !== undefined
    if (final)
      delete (node as { properties: Record<string, unknown> }).properties
        .dataCudocFinal
    if (node.type === "element" && ["a", "area"].includes(node.tagName)) {
      if (final && mode !== "none") {
        // Kept as the shell wrote it.
      } else if (mode === "none") {
        unlink(node)
      } else {
        for (const key of ["href", "xLinkHref"]) {
          const url = node.properties[key]
          if (typeof url !== "string" || externalUrl(url)) continue
          const rewritten = rewrite(url)
          if (rewritten === null) {
            unlink(node)
            break
          }
          if (typeof rewritten === "string") node.properties[key] = rewritten
          else {
            node.properties[key] = rewritten.href
            Object.assign(node.properties, rewritten.attributes)
          }
        }
      }
    }
    if ("children" in node) node.children.forEach(walk)
  }
  walk(tree)
}
