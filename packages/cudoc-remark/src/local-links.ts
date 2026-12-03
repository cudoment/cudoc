/**
 * Local links and images, pointed at what the site serves.
 *
 * A host such as `@next/mdx` routes pages by its own files and leaves a
 * link's address as written, so `[Limits](reference.md#limits)` names a file
 * the site does not serve, and so does `![Flow](./assets/flow.png)`. With
 * `localLinks` on, the embed plugin rewrites a relative link to a collected
 * document into that document's route from the library's `pages.json`,
 * keeping the query and fragment, and a relative image into an import the
 * bundler serves.
 *
 * Content an embed splices in is handled apart: the resolver already wrote
 * its links for the embedding page, as routes or fragments of the page, so
 * they stay as they are, and it wrote a relative image as its library path,
 * `/assets/flow.png`, which is found again through the roots.
 */

import fs from "node:fs"
import path from "node:path"
import type { Root } from "mdast"
import { Parser } from "acorn"
import jsx from "acorn-jsx"
import type { DocumentNode } from "@cudoment/cudoc/document"
import {
  candidateFiles,
  documentIdOf,
  type ResolvedRoot,
} from "@cudoment/cudoc/node/roots"

/** The image formats a bundler serves from an import. */
const IMAGE = /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i

/** A URL with a scheme, `https:` or `data:` say, or one starting with `//`. */
const EXTERNAL = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i

const parser = Parser.extend(jsx())
const estree = (source: string) =>
  parser.parse(source, {
    ecmaVersion: "latest",
    sourceType: "module",
    locations: false,
  })

const decode = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const routesCache = new Map<
  string,
  { key: string; routes: Map<string, string> }
>()

/**
 * Each collected document's route, by id, from `<outDir>/pages.json`. Read
 * again only when the file changes.
 */
export function libraryRoutes(outDir: string): Map<string, string> {
  const file = path.resolve(outDir, "pages.json")
  if (!fs.existsSync(file))
    throw new Error(
      `cudoc: localLinks reads the collected routes, and ${file} does not exist; run cudoc collect first`,
    )
  const stat = fs.statSync(file)
  const key = `${stat.size}:${stat.mtimeMs}`
  const cached = routesCache.get(file)
  if (cached?.key === key) return cached.routes
  const { pages } = JSON.parse(fs.readFileSync(file, "utf8")) as {
    pages: { id: string; route: string }[]
  }
  const routes = new Map(pages.map((page) => [page.id, page.route]))
  routesCache.set(file, { key, routes })
  return routes
}

export type LocalLinkContext = {
  /** The page being compiled, as an absolute path. */
  file: string
  roots: readonly ResolvedRoot[]
  routes: Map<string, string>
  /** The imports the rewritten images need, added to the page once it is done. */
  imports: Map<string, string>
}

/** The route a relative link to a collected document stands for, or nothing. */
const documentRoute = (
  url: string,
  context: LocalLinkContext,
): string | undefined => {
  if (EXTERNAL.test(url)) return undefined
  const [, written = "", suffix = ""] = url.match(/^([^?#]*)(.*)$/)!
  if (!written || written.startsWith("/")) return undefined
  const target = path.resolve(path.dirname(context.file), decode(written))
  if (!/\.mdx?$/i.test(target)) return undefined
  const id = documentIdOf(context.roots, target)
  const route = id === undefined ? undefined : context.routes.get(id)
  return route === undefined ? undefined : `${route}${suffix}`
}

/**
 * The file a local image names, or nothing. A relative path is read from the
 * page's directory; in a spliced copy, a root-relative one is a library path.
 */
const imageFile = (
  url: string,
  context: LocalLinkContext,
  embedded: boolean,
): string | undefined => {
  // A query or fragment, `?v=2` or an SVG's `#sprite`, has no place in an
  // import, so such an image stays as written.
  if (EXTERNAL.test(url) || /[?#]/.test(url)) return undefined
  const written = url
  if (!written || !IMAGE.test(written)) return undefined
  const candidates = written.startsWith("/")
    ? embedded
      ? candidateFiles(context.roots, decode(written.slice(1)))
      : []
    : [path.resolve(path.dirname(context.file), decode(written))]
  return candidates.find(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
  )
}

/** The JSX image a rewritten image becomes, its `src` read from an import. */
const importedImage = (
  file: string,
  alt: string | null | undefined,
  title: string | null | undefined,
  context: LocalLinkContext,
): DocumentNode => {
  let specifier = path
    .relative(path.dirname(context.file), file)
    .split(path.sep)
    .join("/")
  if (!specifier.startsWith(".")) specifier = `./${specifier}`
  let name = context.imports.get(specifier)
  if (!name) {
    name = `_cudocImage${context.imports.size}`
    context.imports.set(specifier, name)
  }
  // A bundler that serves an image as an object, as Next.js does, puts its
  // address in `src`; one that serves a URL string hands over the string.
  const value = `typeof ${name} === "string" ? ${name} : ${name}.src`
  const attribute = (key: string, text: string) => ({
    type: "mdxJsxAttribute",
    name: key,
    value: text,
  })
  return {
    type: "mdxJsxTextElement",
    name: "img",
    attributes: [
      {
        type: "mdxJsxAttribute",
        name: "src",
        value: {
          type: "mdxJsxAttributeValueExpression",
          value,
          data: { estree: estree(`(${value})`) },
        },
      },
      attribute("alt", alt ?? ""),
      ...(title ? [attribute("title", title)] : []),
    ],
    children: [],
  } as DocumentNode
}

/**
 * Rewrites the local links and images of `tree`, the page itself or one
 * block an embed splices in (`embedded`). The imports go to the page later,
 * through `addImageImports`.
 */
export function rewriteLocalLinks(
  tree: DocumentNode,
  context: LocalLinkContext,
  embedded: boolean,
): void {
  // The first definition of a label is the one a reference uses.
  const definitions = new Map<string, DocumentNode>()
  const collect = (node: DocumentNode) => {
    if (
      node.type === "definition" &&
      typeof node.identifier === "string" &&
      !definitions.has(node.identifier)
    )
      definitions.set(node.identifier, node)
    node.children?.forEach(collect)
  }
  collect(tree)
  const visit = (node: DocumentNode) => {
    const children = node.children
    if (!children) return
    for (const [index, child] of children.entries()) {
      if (
        !embedded &&
        (child.type === "link" || child.type === "definition") &&
        typeof child.url === "string"
      ) {
        const route = documentRoute(child.url, context)
        if (route !== undefined) child.url = route
      }
      const image =
        child.type === "image"
          ? child
          : child.type === "imageReference" &&
              typeof child.identifier === "string"
            ? definitions.get(child.identifier)
            : undefined
      if (image && typeof image.url === "string") {
        const file = imageFile(image.url, context, embedded)
        if (file)
          children[index] = importedImage(
            file,
            child.alt as string | undefined,
            image.title as string | undefined,
            context,
          )
      }
      visit(children[index]!)
    }
  }
  visit(tree)
}

/** Puts the imports the rewritten images read at the top of the page. */
export function addImageImports(tree: Root, context: LocalLinkContext): void {
  if (!context.imports.size) return
  const value = [...context.imports]
    .map(
      ([specifier, name]) => `import ${name} from ${JSON.stringify(specifier)}`,
    )
    .join("\n")
  tree.children.unshift({
    type: "mdxjsEsm",
    value,
    data: { estree: estree(value) },
  } as unknown as Root["children"][number])
}
