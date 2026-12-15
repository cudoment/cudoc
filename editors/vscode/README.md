# cudoc for VS Code

This extension shows cudoc's reference check in the editor: broken links, anchors, images, embeds and variables, with the likely correction as a quick fix.

It is a client for `cudoc lsp`, the language server of [`@cudoment/cudoc`](https://www.npmjs.com/package/@cudoment/cudoc). It runs the server your workspace has installed, so the check always matches the cudoc version and the host compiler your site builds with.

## What it does

The server collects and checks your documentation when the editor opens it, when you save, and when a file changes on disk, as a checkout does.

- **Diagnostics.** Each issue appears on its line in its file, as an error or a warning.
- **Quick fixes.** A near document name, variable or letter case is offered as a fix that replaces just the reference.
- **Translations.** With `check.translations` or `check.translationGroups` configured, **cudoc: Open Translation** opens a counterpart from the same group beside the document.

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

| Command                            | Effect                                                          |
| ---------------------------------- | --------------------------------------------------------------- |
| **cudoc: Restart Language Server** | Stops every server and starts them again from the settings      |
| **cudoc: Open Translation**        | Opens the active document's translation beside it               |
| **cudoc: Show Output**             | Shows the output channel with the server's log and its messages |

## Multi-root workspaces

Each workspace folder with the configuration file gets a server of its own, with its own installed `@cudoment/cudoc`. Folders without it are left alone. Restarts, folder changes and setting changes run one after another, so a folder never holds two servers.

## License

MIT
