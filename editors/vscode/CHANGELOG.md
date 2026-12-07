# Changelog

## 1.2.0

The first release: a client for `cudoc lsp` from `@cudoment/cudoc` 1.2.0 or later.

- Runs the language server the workspace has installed, from the folder of `cudoc.configPath`, one per workspace folder that has the configuration.
- Starts only in a trusted workspace, and only when the configuration names a `compiler`; says why in the **cudoc** output channel and one notification otherwise.
- Shows the reference check's diagnostics and quick fixes, and checks again after a save or a change on disk.
- Adds **cudoc: Restart Language Server**, **cudoc: Open Translation** and **cudoc: Show Output**.
