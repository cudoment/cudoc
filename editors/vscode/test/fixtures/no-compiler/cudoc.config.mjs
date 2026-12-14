// A configuration that names a host whose collection needs the site's
// compiler, and no compiler.
export default {
  sourceRoot: "docs",
  host: "docusaurus",
  check: { ignore: ["unused-asset"] },
}
