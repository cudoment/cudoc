# cudoc for VS Code

Catch broken links, anchors, images, embeds and variables in your Markdown and MDX documentation as you save, with the likely correction offered as a quick fix.

The extension is a client for `cudoc lsp`, the language server in [`@cudoment/cudoc`](https://www.npmjs.com/package/@cudoment/cudoc). It has no checker of its own: it runs the cudoc your project installs, with the host compiler your site builds with, so the editor reports exactly what `cudoc check` reports in CI.

## Features

The server collects and checks the whole documentation set, not just the open file, when the editor opens the folder, after every save and when files change on disk, as a checkout does.

- **Diagnostics on the line.** Each issue appears on its line as an error or a warning. Among them are links to a missing page or heading, images with no file, embeds whose source is gone, undefined `(=variables)`, broken tables and wrong letter case.
- **What stops a collection.** A document that does not compile, or an embed whose source is gone, is an error on its line, with `@cudoment/cudoc` 1.10.1 or later.
- **Quick fixes.** When a near document name, variable or letter case exists, the light bulb offers it as a fix that replaces just the reference.
- **Translations.** With `check.translations` or `check.translationGroups` configured, missing translations and anchors that differ between languages are reported, and **cudoc: Open Translation**, also in the editor's context menu, opens the active document's counterpart beside it.
- **Your site's own rules.** The check options in your configuration, such as required titles, image alternative text, anchor patterns and embed policies, apply in the editor as they do in `cudoc check`.

The [diagnostic list](https://github.com/cudoment/cudoc/blob/main/docs/check.md#what-it-reports) names every code the server reports.

## Getting started

The extension starts once your project has cudoc installed and configured.

1. Run `npx @cudoment/cudoc init` in your site folder. On Docusaurus, Nextra, VitePress, Eleventy, Starlight and Next.js it writes `cudoc.config.mjs`, the configuration the language server reads.
2. Run the install command init prints for the packages your site still needs. The [host guides](https://github.com/cudoment/cudoc/blob/main/docs/README.md) show the same steps by hand.
3. Open the folder in VS Code and trust the workspace. Issues appear in the **Problems** panel and on their lines.

On a plain Markdown site without a generator, install `@cudoment/cudoc` and write a `cudoc.config.mjs` whose default export names `host: "markdown"` and your `sourceRoot`.

## Requirements

The extension starts a server only where all three hold:

| Requirement   | Detail                                                                                                                                         |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Package       | `@cudoment/cudoc` 1.2.0 or later installed in the project, resolvable from the configuration file's folder                                     |
| Configuration | A module whose default export is the collector's configuration, with `compiler` and `compilerId` unless `host` is `markdown`, `html` or `next` |
| Trust         | The workspace is trusted; in Restricted Mode the extension stays off, because the configuration imports and runs code                          |

A configuration that names neither `host` nor `compiler` starts nothing, because a check-only file reads the same as a plain Markdown site's. On a plain Markdown site, add `host: "markdown"`.

Node.js 22 or later runs the server. A folder without the configuration file gets no server and no notification; any other reason is written to the **cudoc** output channel and shown once as a notification.

The [guide](https://github.com/cudoment/cudoc/blob/main/docs/check.md#in-your-editor) says which configuration to give the server on each host. Every host guide's `cudoc.config.mjs` is that configuration.

## Settings

Both settings take effect at once; changing one restarts the servers.

| Setting            | Default            | Meaning                                                                          |
| ------------------ | ------------------ | -------------------------------------------------------------------------------- |
| `cudoc.configPath` | `cudoc.config.mjs` | The configuration module, relative to each workspace folder                      |
| `cudoc.nodePath`   | `node`             | The Node.js executable that loads the configuration and runs the language server |

The server runs in the configuration file's folder, so the configuration's relative paths, such as `sourceRoot` and `outDir`, resolve as they do in `cudoc collect`.

## Commands

Three commands are in the Command Palette under **cudoc**.

| Command                            | Effect                                                                                 |
| ---------------------------------- | -------------------------------------------------------------------------------------- |
| **cudoc: Restart Language Server** | Stops every server and starts them again from the settings                             |
| **cudoc: Open Translation**        | Opens the active document's translation beside it, or goes to the editor that shows it |
| **cudoc: Show Output**             | Shows the output channel with the server's log and its messages                        |

## Multi-root workspaces

Each workspace folder with the configuration file gets a server of its own, with its own installed `@cudoment/cudoc`. Folders without it are left alone. Restarts, folder changes and setting changes run one after another, so a folder never holds two servers.

## What it does not do

The check reads files from disk, so it runs on save rather than on every keystroke. It does not test whether external URLs respond, and it never edits a document on its own: a quick fix applies only when you choose it.

## More about cudoc

cudoc extends Markdown with embeds, variables and callouts, keeps them working on six static site generators, and exports the same documents to HTML, PDF and Word. The [documentation site](https://cudoment.github.io/cudoc/) covers the rest.

## License

MIT
