# Changelog

## 1.10.2

The extension is unchanged. With `@cudoment/cudoc` 1.10.2 in the project, an embed that cannot be prepared says why on its line.

## 1.10.1

- **Open Translation** is in the editor's context menu, and goes to the editor that already shows the translation instead of opening another.
- With `@cudoment/cudoc` 1.10.1 in the project, a save is checked once instead of twice and each check is faster, a document that does not compile or an embed whose source is gone is an error on its line, and the status bar shows a check in progress.

## 1.10.0

The extension is unchanged; its version follows `@cudoment/cudoc` 1.10.0.

## 1.9.0

The workspace language server in `@cudoment/cudoc` 1.9.0 offers rule fixes as quick fixes and caches content-rule findings.

## 1.8.0

The workspace language server in `@cudoment/cudoc` 1.8.0 reports project rules alongside built-in diagnostics. Enable the checks you need in your cudoc configuration.

## 1.7.0

Released with `@cudoment/cudoc` 1.7.0, which reports unreferenced table notes when several distinct markers appear below a table with no references.

## 1.6.0

Works with `@cudoment/cudoc` 1.6.0, which checks translations within independent language groups, supports editor navigation between translations, and allows optional reference checking during development.

## 1.5.0

Released with `@cudoment/cudoc` 1.5.0, whose incremental collection reuses table embeds that a row-only extractor leaves unaffected.

## 1.4.0

The extension uses the workspace language server with the new embed link and extractor options in `@cudoment/cudoc` 1.4.0.

## 1.3.0

Released with `@cudoment/cudoc` 1.3.0.

- Starts with a configuration that names no `compiler` when its `host` is `markdown`, `html` or `next`, the hosts the collector compiles without one, so the Next.js guide's `cudoc.config.mjs` runs the language server.
- A configuration that names neither `host` nor `compiler` still starts nothing, because a check-only file reads the same as a plain Markdown site's. Its notification now says to add `host: "markdown"` on a plain Markdown site, or the `compiler` and `compilerId` the site collects with.
- A configuration without a compiler whose host needs one is refused with that host's name.

## 1.2.0

The first release: a client for `cudoc lsp` from `@cudoment/cudoc` 1.2.0 or later.

- Runs the language server the workspace has installed, from the folder of `cudoc.configPath`, one per workspace folder that has the configuration.
- Starts only in a trusted workspace, and only when the configuration names a `compiler`; says why in the **cudoc** output channel and one notification otherwise.
- Shows the reference check's diagnostics and quick fixes, and checks again after a save or a change on disk.
- Adds **cudoc: Restart Language Server**, **cudoc: Open Translation** and **cudoc: Show Output**.
