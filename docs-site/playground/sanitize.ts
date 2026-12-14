/// <reference lib="dom" />
// The rendered HTML as the preview shows it. `renderDocument` keeps raw HTML
// a document writes, so what a reader types could carry scripts or handlers.
// Elements and attributes outside these lists are dropped, and the preview's
// iframe is sandboxed besides.

const words = (list: string) => new Set(list.trim().split(/\s+/))

/** Elements kept as they are. */
const ELEMENTS = words(`
  a abbr aside b blockquote br caption code col colgroup dd del
  details div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img
  input kbd li mark ol p pre q s section small span strong sub
  summary sup table tbody td tfoot th thead tr u ul
`)

/** Elements dropped with everything inside them. */
const DROPPED = words(`
  script style iframe frame frameset object embed applet link meta
  base form button select textarea template noscript svg math video
  audio source track canvas portal
`)

/** Attributes kept on any element that is kept. */
const ATTRIBUTES = words(`
  id class title lang dir role align colspan rowspan scope start
  reversed open alt width height href src
`)

/** What `href` and `src` may hold: a fragment, a path or a web address. */
const SAFE_URL = /^(?:[#/?.]|https?:|mailto:|[^:]*$)/i

const cleanElement = (element: Element): void => {
  for (const { name, value } of [...element.attributes]) {
    const lower = name.toLowerCase()
    const kept =
      ATTRIBUTES.has(lower) ||
      lower.startsWith("data-") ||
      lower.startsWith("aria-") ||
      // A task list item's checkbox, which GFM renders disabled.
      (element.localName === "input" &&
        ["type", "checked", "disabled"].includes(lower))
    if (
      !kept ||
      ((lower === "href" || lower === "src") && !SAFE_URL.test(value.trim()))
    )
      element.removeAttribute(name)
  }
  if (
    element.localName === "input" &&
    element.getAttribute("type") !== "checkbox"
  )
    element.remove()
}

const clean = (parent: ParentNode): void => {
  for (const node of [...parent.childNodes]) {
    if (node.nodeType === Node.COMMENT_NODE) {
      node.remove()
      continue
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue
    const element = node as Element
    const name = element.localName
    if (DROPPED.has(name)) {
      element.remove()
      continue
    }
    clean(element)
    if (ELEMENTS.has(name)) cleanElement(element)
    // An element outside the list gives way to what it holds.
    else element.replaceWith(...element.childNodes)
  }
}

/** `html` with only the listed elements and attributes left. */
export function sanitize(html: string): string {
  const body = new DOMParser().parseFromString(
    `<!doctype html><body>${html}`,
    "text/html",
  ).body
  clean(body)
  return body.innerHTML
}
