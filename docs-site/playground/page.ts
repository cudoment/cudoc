/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
// The Playground page: two editors and an example selector on the left; the
// rendered output, the resolved AST and the diagnostics on the right,
// recomputed as the reader types.
import { EXAMPLES } from "./examples.js"
import { FILES, runPlayground, type PlaygroundFiles } from "./transform.js"
import { sanitize } from "./sanitize.js"
import cudocStyles from "../../packages/cudoc/styles.css"

const PREVIEW_STYLE = `
body { font: 16px/1.6 system-ui, sans-serif; margin: 1rem 1.25rem; color: #1f2933; background: #fff; }
table { border-collapse: collapse; margin: 1rem 0; }
th, td { border: 1px solid #cbd2d9; padding: 0.3rem 0.6rem; vertical-align: top; }
code { font-family: ui-monospace, monospace; font-size: 0.9em; }
pre { background: #f1f5f9; padding: 0.75rem; overflow: auto; }
${cudocStyles}
`

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T

const select = byId<HTMLSelectElement>("example")
const editors = Object.fromEntries(
  FILES.map((file) => [
    file,
    byId<HTMLTextAreaElement>(`file-${file.replace(/\.md$/, "")}`),
  ]),
) as Record<(typeof FILES)[number], HTMLTextAreaElement>
const frame = byId<HTMLIFrameElement>("preview")
const failure = byId<HTMLParagraphElement>("failure")
const ast = byId<HTMLElement>("ast")
const list = byId<HTMLUListElement>("diagnostics")
const none = byId<HTMLParagraphElement>("no-diagnostics")
const count = byId<HTMLSpanElement>("diagnostic-count")
const status = byId<HTMLParagraphElement>("status")

let revision = 0
/** The last update's wait for the preview, which a newer update replaces. */
let pending: (() => void) | undefined

function update(): void {
  // Only the newest update settles the status and the revision.
  if (pending) frame.removeEventListener("load", pending)
  pending = undefined
  const files = Object.fromEntries(
    FILES.map((file) => [file, editors[file].value]),
  ) as PlaygroundFiles
  const result = runPlayground(files)
  const error = result.diagnostics.find((entry) => entry.severity === "error")
  failure.hidden = !error
  failure.textContent = error ? `Input error: ${error.message}` : ""
  frame.hidden = result.html === undefined
  frame.srcdoc =
    result.html === undefined
      ? ""
      : `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${PREVIEW_STYLE}</style></head><body>${sanitize(result.html)}</body></html>`
  ast.textContent = result.tree
    ? JSON.stringify(result.tree, null, 2)
    : "No tree: the input stopped before the embeds resolved."
  list.replaceChildren(
    ...result.diagnostics.map((entry) => {
      const item = document.createElement("li")
      item.className = entry.severity
      item.dataset.severity = entry.severity
      if (entry.code) item.dataset.code = entry.code
      const where = entry.file
        ? `${entry.file}${entry.line ? `:${entry.line}` : ""} `
        : ""
      item.textContent = `${entry.severity}: ${where}${entry.code ? `${entry.code}: ` : ""}${entry.message}`
      return item
    }),
  )
  none.hidden = result.diagnostics.length > 0
  count.textContent = String(result.diagnostics.length)
  // The revision counts updates the reader can see, so it moves once the
  // preview has loaded the new page, which a new `srcdoc` does later.
  const shown = () => {
    revision += 1
    document.body.dataset.revision = String(revision)
    status.textContent = error
      ? "Updated with an input error."
      : result.diagnostics.length
        ? `Updated with ${result.diagnostics.length} warning${result.diagnostics.length === 1 ? "" : "s"}.`
        : "Updated."
  }
  if (result.html === undefined) shown()
  else {
    pending = () => {
      pending = undefined
      shown()
    }
    frame.addEventListener("load", pending, { once: true })
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
const schedule = () => {
  clearTimeout(timer)
  timer = setTimeout(update, 150)
}

function load(index: number): void {
  const example = EXAMPLES[index]!
  for (const file of FILES) editors[file].value = example.files[file]
  update()
}

for (const [index, example] of EXAMPLES.entries())
  select.append(new Option(example.name, String(index)))
select.addEventListener("change", () => load(Number(select.value)))
for (const file of FILES) editors[file].addEventListener("input", schedule)

// Tabs, with the arrow keys moving between them as the ARIA pattern has it.
const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
const show = (chosen: HTMLButtonElement) => {
  for (const tab of tabs) {
    const selected = tab === chosen
    tab.setAttribute("aria-selected", String(selected))
    tab.tabIndex = selected ? 0 : -1
    byId(tab.getAttribute("aria-controls")!).hidden = !selected
  }
}
for (const tab of tabs) {
  tab.addEventListener("click", () => show(tab))
  tab.addEventListener("keydown", (event) => {
    const at = tabs.indexOf(tab)
    const next =
      event.key === "ArrowRight"
        ? tabs[(at + 1) % tabs.length]
        : event.key === "ArrowLeft"
          ? tabs[(at - 1 + tabs.length) % tabs.length]
          : event.key === "Home"
            ? tabs[0]
            : event.key === "End"
              ? tabs[tabs.length - 1]
              : undefined
    if (!next) return
    event.preventDefault()
    show(next)
    next.focus()
  })
}

load(0)
