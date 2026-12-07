/**
 * The feature tour every host demo publishes, generated from the fragments
 * in `tour/`. Each fragment is one feature: its front matter gives a title
 * and a one-sentence description, and its body is Markdown written the way
 * an author writes it. The tour shows that body twice from the one file,
 * first as source in a code block and then as itself, so the Markdown and
 * what the host made of it cannot drift apart.
 *
 * A fragment's front matter also says what the result must contain, for the
 * demo tests (`tests/demos/`): `result`, CSS selectors of which at least one
 * matches inside the section, and `shows`, text the section's result holds.
 * Each value is a string or a JSON array.
 */

import fs from "node:fs"
import path from "node:path"

const TOUR = path.join(import.meta.dirname, "tour")

/**
 * The variable whose value is `(=`. cudoc replaces `(=name)` inside a code
 * block too and has no escape, so the source panel spells each `(=` as
 * `(=tour.open)`, which cudoc replaces once, leaving `(=name)` as written.
 * `options.mjs` defines it.
 */
export const OPEN = "(=tour.open)"

/** Reads a fragment's front matter and body. */
function readFragment(file) {
  const text = fs.readFileSync(path.join(TOUR, file), "utf8")
  const match = text.match(/^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/)
  if (!match) throw new Error(`demos/content/tour/${file}: no front matter`)
  const data = {}
  // A value may go on over indented lines, as Prettier wraps a long one.
  for (const line of match[1].replace(/\n[ \t]+/g, " ").split("\n")) {
    const at = line.indexOf(":")
    if (at < 1) continue
    const value = line.slice(at + 1).trim()
    data[line.slice(0, at).trim()] = /^["[]/.test(value)
      ? JSON.parse(value)
      : value
  }
  for (const key of ["title", "description", "result"])
    if (!data[key]) throw new Error(`demos/content/tour/${file}: no ${key}`)
  return {
    id: file.replace(/^\d+-/, "").replace(/\.md$/, ""),
    title: data.title,
    description: data.description,
    result: [data.result].flat(),
    shows: [data.shows ?? []].flat(),
    body: match[2].trim(),
  }
}

/** Every fragment, in the order of its file name. */
export function tourFeatures() {
  return fs
    .readdirSync(TOUR)
    .filter((file) => file.endsWith(".md"))
    .sort()
    .map(readFragment)
}

/** A fence long enough to hold `text`, whose own fences are shorter. */
const fenceFor = (text) =>
  "`".repeat(
    Math.max(3, ...[...text.matchAll(/^`{3,}/gm)].map(([run]) => run.length)) +
      1,
  )

/**
 * The tour as one Markdown document. `limits` is Markdown a demo adds under
 * a last section when its host cannot show a feature as the others do.
 */
export function buildTour({ limits } = {}) {
  const sections = tourFeatures().map(({ id, title, description, body }) => {
    const fence = fenceFor(body)
    // Only the result is meant to be replaced; every other `(=` is shown.
    const shown = (text) => text.replaceAll("(=", OPEN)
    const source = shown(body)
    return [
      `## ${shown(title)} (#${id})`,
      shown(description),
      "**Markdown**",
      `${fence}md\n${source}\n${fence}`,
      "**Result**",
      body,
    ].join("\n\n")
  })
  return [
    "---",
    "title: Feature tour",
    "---",
    "",
    "# Feature tour",
    "",
    "Each section names one cudoc feature in a sentence, shows the Markdown an author writes for it and then what this site made of that Markdown. Both come from the same file, so they cannot disagree. The examples draw on the [Northlight handbook](index.md), whose pages use the same features in place.",
    "",
    sections.join("\n\n"),
    ...(limits
      ? [
          "",
          "## What this host does differently (#host-limits)",
          "",
          limits.trim(),
        ]
      : []),
    "",
  ].join("\n")
}
