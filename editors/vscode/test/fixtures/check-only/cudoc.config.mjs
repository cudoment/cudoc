// A configuration that only sets up the check, as a site whose own script
// collects gives `cudoc check`: it names neither a host nor a compiler.
export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  check: { ignore: ["unused-asset"] },
}
