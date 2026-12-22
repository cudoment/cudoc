/**
 * Markup a document needs on screen and nowhere else.
 *
 * Normalization leaves a tree of what the document means: a code block with
 * a title, and later a group of tabs. How that looks depends on who draws
 * it. A host with a title of its own for code (Docusaurus, Nextra, the
 * `docs` profile) is handed the title in its own meta; every other renderer
 * gets a frame with the title above the block. The frame is marked
 * `presentation`, and `withoutPresentation` takes it off again, so a
 * collected library, a dataset and an export hold the meaning only.
 */

import type { Root } from "mdast"
import type { DocumentNode, Host } from "./document.js"
import { DEFAULT_HEADING_METADATA } from "./internal/core/syntax/heading-metadata.js"
import {
  codeMetaRest,
  formatLineRanges,
  tabData,
  tabsData,
} from "./internal/markers.js"

/**
 * A site's own components for a group of tabs and for one tab, by name or
 * by name and the props they take each value as. The defaults are `group`
 * on the group, and `id`, `label` and `default` on a tab.
 */
export type TabElements = {
  tabs: string | { name: string; group?: string }
  tab:
    string | { name: string; value?: string; label?: string; default?: string }
}

/**
 * A site's own component for a callout, by name or by name and the props it
 * takes the callout's type and title as. The defaults are `type` and
 * `title`.
 */
export type CalloutElement =
  string | { name: string; type?: string; title?: string }

export type PresentationTarget = {
  /** The host the page is drawn by, which decides what it draws itself. */
  host: Host
  /** The page's format, where the host draws the two differently. */
  format?: "md" | "mdx"
  /**
   * Draw tabs with the site's components, on an MDX host; `false` draws
   * cudoc's own tabs. The `docs` host defaults to `Tabs` and `TabsContent`.
   */
  tabElements?: TabElements | false
  /**
   * Draw callouts with the site's component, on an MDX host: its type and
   * title as props and the body as children. `false` draws cudoc's own
   * `aside`. The `docs` host defaults to `Infobox`.
   */
  calloutElement?: CalloutElement | false
}

/** The tab components a host draws with unless told otherwise. */
const HOST_TAB_ELEMENTS: Partial<Record<Host, TabElements>> = {
  docs: { tabs: "Tabs", tab: "TabsContent" },
}

/** The callout component a host draws with unless told otherwise. */
const HOST_CALLOUT_ELEMENTS: Partial<Record<Host, CalloutElement>> = {
  docs: "Infobox",
}

/**
 * The component a host draws each note with, where its own notes are a
 * component: the `docs` profile's `Footnote`.
 */
const HOST_NOTE_ELEMENTS: Partial<Record<Host, string>> = {
  docs: "Footnote",
}

/**
 * The hosts that draw a heading's id and badge with an anchor element in the
 * heading, as the `docs` profile's `Anchor` does, rather than as the
 * heading's own id and a badge in its text.
 */
const HOST_HEADING_ANCHORS: Partial<Record<Host, boolean>> = { docs: true }

const COMPONENT_NAME = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/

/** Validates `tabElements`, throwing for anything a page could not name. */
export function resolveTabElements(
  value: unknown,
): TabElements | false | undefined {
  if (value === undefined || value === false) return value
  const valid = (entry: unknown, props: string[]) =>
    typeof entry === "string"
      ? COMPONENT_NAME.test(entry)
      : !!entry &&
        typeof entry === "object" &&
        !Array.isArray(entry) &&
        Object.entries(entry).every(([key, name]) =>
          key === "name"
            ? typeof name === "string" && COMPONENT_NAME.test(name)
            : props.includes(key) &&
              typeof name === "string" &&
              /^[A-Za-z_][\w-]*$/.test(name),
        ) &&
        "name" in entry
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => key !== "tabs" && key !== "tab") ||
    !valid((value as TabElements).tabs, ["group"]) ||
    !valid((value as TabElements).tab, ["value", "label", "default"])
  )
    throw new TypeError(
      "cudoc: tabElements must name a component for tabs and for tab, each a name or { name, ...props }",
    )
  return value as TabElements
}

/** Validates `calloutElement`, throwing for anything a page could not name. */
export function resolveCalloutElement(
  value: unknown,
): CalloutElement | false | undefined {
  if (value === undefined || value === false) return value
  if (typeof value === "string" && COMPONENT_NAME.test(value)) return value
  if (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    "name" in value &&
    Object.entries(value).every(([key, name]) =>
      key === "name"
        ? typeof name === "string" && COMPONENT_NAME.test(name)
        : (key === "type" || key === "title") &&
          typeof name === "string" &&
          /^[A-Za-z_][\w-]*$/.test(name),
    )
  )
    return value as CalloutElement
  throw new TypeError(
    "cudoc: calloutElement must name a component, as a name or { name, type?, title? }",
  )
}

/** The meta key a host reads a code block's title from, where it has one. */
const NATIVE_TITLE: Partial<Record<Host, string>> = {
  docusaurus: "title",
  starlight: "title",
  nextra: "filename",
  docs: "filename",
}

/**
 * How a host's own code component reads its meta, where it differs from a
 * space-separated list with quoted values: the `docs` profile splits the
 * meta at commas and each entry at `=`, and shows a quote as written.
 */
const META_STYLE: Partial<Record<Host, { separator: ","; quote: boolean }>> = {
  docs: { separator: ",", quote: false },
}

/**
 * Where the target reads a code block's title from its meta. Nextra runs a
 * `.md` page through rehype-raw, which drops every code block's meta, so
 * such a page is given a frame like any host without a title.
 */
const nativeTitle = (target: PresentationTarget) =>
  target.host === "nextra" && target.format === "md"
    ? undefined
    : NATIVE_TITLE[target.host]

const isPresentation = (node: DocumentNode) =>
  node.data?.cudoc?.presentation === true

/** A code block under a title, for a renderer with no title of its own. */
const codeFrame = (title: string, code: DocumentNode): DocumentNode => ({
  type: "blockquote",
  data: {
    hName: "div",
    hProperties: { className: ["cudoc-code"] },
    cudoc: { kind: "codeFrame", presentation: true },
  },
  children: [
    {
      type: "paragraph",
      data: {
        hName: "div",
        hProperties: { className: ["cudoc-code-title"] },
        cudoc: { kind: "codeTitle", presentation: true },
      },
      children: [{ type: "text", value: title }],
    },
    code,
  ],
})

/** A group of tabs drawn by the site's own components. */
const tabsAsElements = (group: DocumentNode, elements: TabElements) => {
  const own =
    typeof elements.tabs === "string" ? { name: elements.tabs } : elements.tabs
  const each =
    typeof elements.tab === "string" ? { name: elements.tab } : elements.tab
  const key = group.data!.cudoc!.group
  group.data = {
    ...group.data,
    hName: own.name,
    hProperties: key ? { [own.group ?? "group"]: key } : {},
    cudoc: { ...group.data!.cudoc!, presentation: true },
  }
  for (const member of group.children ?? []) {
    const cudoc = member.data!.cudoc!
    member.data = {
      ...member.data,
      hName: each.name,
      hProperties: {
        [each.value ?? "id"]: cudoc.value,
        [each.label ?? "label"]: cudoc.title,
        ...(cudoc.default ? { [each.default ?? "default"]: true } : {}),
      },
    }
  }
}

/**
 * A callout drawn by the site's own component: its type and written title
 * as props, its body as children. The title line cudoc draws goes, and is
 * kept with the `aside` markup for `withoutPresentation`.
 */
const calloutAsElement = (callout: DocumentNode, element: CalloutElement) => {
  const own = typeof element === "string" ? { name: element } : element
  const cudoc = callout.data!.cudoc!
  const children = callout.children ?? []
  const titled = children[0]?.data?.cudoc?.kind === "calloutTitle"
  callout.data = {
    ...callout.data,
    cudocCallout: {
      hName: callout.data!.hName,
      hProperties: callout.data!.hProperties,
      title: titled ? children[0] : undefined,
    },
    hName: own.name,
    hProperties: {
      [own.type ?? "type"]: cudoc.type,
      ...(cudoc.title ? { [own.title ?? "title"]: cudoc.title } : {}),
    },
    cudoc: { ...cudoc, presentation: true },
  }
  if (titled) callout.children = children.slice(1)
}

/**
 * A group of tabs as radio buttons the stylesheet turns into tabs, with no
 * script: a radio and its label before each tab. No radio is checked to
 * begin with, which React would hold fixed; the stylesheet shows the
 * default tab until one is.
 */
const tabsAsRadios = (group: DocumentNode, name: string) => {
  const members = group.children ?? []
  const chosen = Math.max(
    0,
    members.findIndex((member) => member.data?.cudoc?.default),
  )
  group.children = members.flatMap((member, index) => {
    const id = `${name}-${index}`
    return [
      {
        type: "paragraph",
        data: {
          hName: "input",
          hProperties: {
            type: "radio",
            name,
            id,
            className: [
              "cudoc-tab-input",
              ...(index === chosen ? ["cudoc-tab-default"] : []),
            ],
          },
          cudoc: { kind: "tabInput", presentation: true },
        },
        children: [],
      },
      {
        type: "paragraph",
        data: {
          hName: "label",
          hProperties: { htmlFor: id, className: ["cudoc-tab-label"] },
          cudoc: { kind: "tabLabel", presentation: true },
        },
        children: [{ type: "text", value: member.data!.cudoc!.title ?? "" }],
      },
      member,
    ]
  })
}

/**
 * A note drawn as the site's own note component, holding the note's blocks;
 * a note of one paragraph is that paragraph, the component holding its
 * words as it does written on one line, with no white space put between
 * them as between blocks. What it replaces is kept for
 * `withoutPresentation`.
 */
const noteAsElement = (note: DocumentNode, element: string) => {
  const children = note.children ?? []
  const single =
    children.length === 1 && children[0]!.type === "paragraph"
      ? children[0]
      : undefined
  note.data = {
    ...note.data,
    cudocNote: {
      hName: note.data!.hName,
      hProperties: note.data!.hProperties,
      ...(single ? { paragraph: single } : {}),
    },
    hName: element,
    hProperties: {},
    cudoc: { ...note.data!.cudoc!, presentation: true },
  }
  if (single) {
    note.type = "paragraph"
    note.children = single.children ?? []
  }
}

/**
 * A heading drawn with the host's anchor element: the element, named and
 * given its attributes as `HeadingMetadataOptions.anchor` names them by
 * default, `<Anchor headerLevel="h2" id="…" badge="…" />`, ends the heading.
 * It takes the id off the heading and the last badge, whose words it
 * carries, out of the text, the text's end trimmed. An anchor the heading
 * holds already, one normalization did not read, takes the attributes
 * instead; one that gives its own id keeps it, and the heading keeps its
 * id too. The heading's own children and properties are kept for
 * `withoutPresentation`.
 */
const headingAsAnchor = (heading: DocumentNode) => {
  const anchor = DEFAULT_HEADING_METADATA.anchor
  const properties = heading.data?.hProperties
  const children = heading.children ?? []
  const own = children.find(
    (child) => child.type === "mdxJsxTextElement" && child.name === anchor.name,
  )
  const ownId = ((own?.attributes ?? []) as { name?: string }[]).some(
    (attribute) => attribute.name === anchor.idAttribute,
  )
  const id =
    typeof properties?.id === "string" && !ownId ? properties.id : undefined
  const badges = children.filter((child) => child.data?.cudoc?.kind === "badge")
  const moved = badges.at(-1)
  const label = moved?.children?.[0]
  const badge =
    label?.type === "text" && label.value?.trim()
      ? label.value.trim()
      : undefined
  if (!id && !badge) return
  const attributes: Record<string, string> = {
    ...(anchor.levelAttribute === false
      ? {}
      : {
          [anchor.levelAttribute]: `${anchor.levelPrefix}${heading.depth}`,
        }),
    ...(id ? { [anchor.idAttribute]: id } : {}),
    ...(badge ? { [anchor.badgeAttribute]: badge } : {}),
  }
  // Empty text, such as the piece a cut id marker leaves, goes too.
  let kept = children.filter(
    (child) =>
      !(badge && child === moved) && !(child.type === "text" && !child.value),
  )
  const last = kept.at(-1)
  if (badge && last?.type === "text") {
    // The space before the badge goes, and a text that held only it too.
    const value = last.value!.trimEnd()
    kept = [...kept.slice(0, -1), ...(value ? [{ ...last, value }] : [])]
  }
  const existing = kept.findIndex(
    (child) => child.type === "mdxJsxTextElement" && child.name === anchor.name,
  )
  const written = (existing < 0 ? [] : kept[existing]!.attributes) as {
    type: string
    name?: string
  }[]
  const element: DocumentNode = {
    type: "mdxJsxTextElement",
    name: anchor.name,
    attributes: [
      ...written.filter(
        (attribute) =>
          attribute.type !== "mdxJsxAttribute" ||
          !Object.hasOwn(attributes, attribute.name ?? ""),
      ),
      ...Object.entries(attributes).map(([name, value]) => ({
        type: "mdxJsxAttribute",
        name,
        value,
      })),
    ],
    children: existing < 0 ? [] : (kept[existing]!.children ?? []),
    data: { cudoc: { kind: "anchor", presentation: true } },
  }
  if (existing < 0) kept.push(element)
  else kept[existing] = element
  heading.data = {
    ...heading.data,
    cudocHeading: { children, ...(id ? { hProperties: properties } : {}) },
  }
  if (id) {
    const { id: _id, ...rest } = properties!
    heading.data.hProperties = rest
  }
  heading.children = kept
}

/** Whether a group of tabs was drawn already. */
const presentedTabs = (group: DocumentNode) =>
  group.data?.cudoc?.presentation === true ||
  (group.children ?? []).some(isPresentation)

/** The radio group names a tree already uses, as numbers. */
const usedTabNames = (tree: DocumentNode): number => {
  let highest = 0
  const visit = (node: DocumentNode) => {
    const name = node.data?.hProperties?.name
    const match =
      node.data?.cudoc?.kind === "tabInput" && typeof name === "string"
        ? name.match(/^cudoc-tabs-(\d+)$/)
        : null
    if (match) highest = Math.max(highest, Number(match[1]))
    node.children?.forEach(visit)
  }
  visit(tree)
  return highest
}

/**
 * Adds what the target draws on screen. It runs on a tree normalization
 * produced and may run again after more content is spliced in: a block
 * already framed, and a group of tabs already drawn, is left as it is.
 */
export function presentDocument(tree: Root, target: PresentationTarget): void {
  const native = nativeTitle(target)
  // A Nextra `.md` page goes through rehype-raw, which lower-cases an
  // element name, so a component cannot be named there.
  const elements =
    target.tabElements === false ||
    (target.host === "nextra" && target.format === "md")
      ? undefined
      : (target.tabElements ?? HOST_TAB_ELEMENTS[target.host])
  // Element names, like the tab components, cannot be given on a Nextra
  // `.md` page.
  const noteElement =
    target.host === "nextra" && target.format === "md"
      ? undefined
      : HOST_NOTE_ELEMENTS[target.host]
  const calloutElement =
    target.calloutElement === false ||
    (target.host === "nextra" && target.format === "md")
      ? undefined
      : (resolveCalloutElement(target.calloutElement) ??
        HOST_CALLOUT_ELEMENTS[target.host])
  // Like the tab components, an element cannot be named on a Nextra `.md`
  // page; only the `docs` profile draws headings this way.
  const anchorHeadings = HOST_HEADING_ANCHORS[target.host] === true
  const anchorDepths = DEFAULT_HEADING_METADATA.depths
  let names = usedTabNames(tree as unknown as DocumentNode)
  const visit = (node: DocumentNode) => {
    if (
      anchorHeadings &&
      node.type === "heading" &&
      anchorDepths.includes(node.depth ?? 0) &&
      !node.data?.cudocHeading
    )
      headingAsAnchor(node)
    if (!node.children) return
    if (
      calloutElement &&
      node.data?.cudoc?.kind === "callout" &&
      !isPresentation(node)
    )
      calloutAsElement(node, calloutElement)
    if (node.data?.cudoc?.kind === "tabs" && !presentedTabs(node)) {
      if (elements) tabsAsElements(node, elements)
      else tabsAsRadios(node, `cudoc-tabs-${++names}`)
    }
    if (
      noteElement &&
      node.data?.cudoc?.kind === "note" &&
      !isPresentation(node)
    )
      noteAsElement(node, noteElement)
    node.children = node.children.map((child) => {
      if (child.type !== "code" || child.data?.cudoc?.kind !== "code") {
        if (!(isPresentation(child) && child.data?.cudoc?.kind === "codeFrame"))
          visit(child)
        return child
      }
      const { title, lines } = child.data.cudoc as {
        title?: string
        lines?: number[]
      }
      // The meta as written, kept for `withoutPresentation`; a second run
      // starts from it again rather than from its own output.
      if (!("cudocMeta" in child.data))
        child.data.cudocMeta =
          typeof child.meta === "string" ? child.meta : null
      const written = child.data.cudocMeta as string | null
      const style = META_STYLE[target.host]
      const rest = codeMetaRest(
        written ?? "",
        { title, lines },
        style?.separator,
      )
      // The quote the title does not hold, as the hosts read either; none
      // where the host shows a quote, unless the title holds its separator.
      const quote =
        style && !style.quote && !title?.includes(style.separator)
          ? ""
          : title?.includes('"')
            ? "'"
            : '"'
      const meta = [
        native && title ? `${native}=${quote}${title}${quote}` : "",
        lines?.length ? formatLineRanges(lines) : "",
        rest,
      ]
        .filter(Boolean)
        .join(style?.separator ?? " ")
      child.meta = meta || null
      return title && !native ? codeFrame(title, child) : child
    })
  }
  visit(tree as unknown as DocumentNode)
}

/**
 * The tree with everything `presentDocument` added taken off again: a frame
 * gives way to the block it holds, a tab's radio and label go, and tabs, a
 * callout and a table note drawn by a site's components are a group of
 * tabs, a callout and a note again. Collection stores what
 * this leaves.
 */
export function withoutPresentation<Tree extends Root>(tree: Tree): Tree {
  const visit = (node: DocumentNode) => {
    if (!node.children) return
    node.children = node.children.flatMap((child) => {
      // A heading drawn with the host's anchor gets its own children and
      // properties back, the anchor with them gone.
      const drawn = child.data?.cudocHeading as
        | { children: DocumentNode[]; hProperties?: Record<string, unknown> }
        | undefined
      if (drawn) {
        const { cudocHeading: _drawn, ...data } = child.data!
        if (drawn.hProperties) data.hProperties = drawn.hProperties
        child.data = data
        child.children = drawn.children
      }
      // Tabs drawn by the site's components keep their place; only their
      // element names and props were changed.
      const cudoc = child.data?.cudoc
      if (cudoc?.kind === "tabs" && cudoc.presentation) {
        child.data = { ...child.data, ...tabsData(cudoc.group) }
        for (const member of child.children ?? []) {
          const own = member.data?.cudoc
          if (own?.kind === "tab")
            member.data = {
              ...member.data,
              ...tabData(own.title ?? "", own.value ?? "", own.default),
            }
        }
        visit(child)
        return [child]
      }
      // A callout drawn by the site's component is cudoc's `aside` again,
      // its title line back in front.
      if (cudoc?.kind === "callout" && cudoc.presentation) {
        const { presentation: _drawn, ...semantic } = cudoc
        const {
          cudocCallout,
          hName: _name,
          hProperties: _props,
          ...data
        } = child.data!
        const kept = cudocCallout as {
          hName?: string
          hProperties?: Record<string, unknown>
          title?: DocumentNode
        }
        child.data = {
          ...(kept.hName === undefined ? {} : { hName: kept.hName }),
          ...(kept.hProperties === undefined
            ? {}
            : { hProperties: kept.hProperties }),
          ...data,
          cudoc: semantic,
        }
        if (kept.title) child.children = [kept.title, ...(child.children ?? [])]
        visit(child)
        return [child]
      }
      // A note drawn as the site's note keeps its place too, its paragraph
      // around its words again.
      if (cudoc?.kind === "note" && cudoc.presentation) {
        const { presentation: _drawn, ...semantic } = cudoc
        const {
          cudocNote,
          hName: _name,
          hProperties: _props,
          ...data
        } = child.data!
        const kept = cudocNote as {
          hName?: string
          hProperties?: Record<string, unknown>
          paragraph?: DocumentNode
        }
        child.data = {
          ...(kept.hName === undefined ? {} : { hName: kept.hName }),
          ...(kept.hProperties === undefined
            ? {}
            : { hProperties: kept.hProperties }),
          ...data,
          cudoc: semantic,
        }
        if (kept.paragraph) {
          child.type = "blockquote"
          child.children = [
            { ...kept.paragraph, children: child.children ?? [] },
          ]
        }
        visit(child)
        return [child]
      }
      if (!isPresentation(child)) {
        visit(child)
        return [child]
      }
      // A frame gives way to what it holds; a tab's radio and label, which
      // hold only their own words, go altogether.
      if (cudoc?.kind !== "codeFrame") return []
      const kept = (child.children ?? []).filter(
        (grandchild) => !isPresentation(grandchild),
      )
      kept.forEach(visit)
      return kept
    })
  }
  visit(tree as unknown as DocumentNode)
  // Each code block's meta as it was written.
  const restore = (node: DocumentNode) => {
    if (node.data && "cudocMeta" in node.data) {
      node.meta = node.data.cudocMeta as string | null
      delete node.data.cudocMeta
    }
    node.children?.forEach(restore)
  }
  restore(tree as unknown as DocumentNode)
  return tree
}
