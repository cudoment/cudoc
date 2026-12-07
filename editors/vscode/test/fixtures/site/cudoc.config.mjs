// The site's collector configuration: cudoc's own Markdown compiler stands
// in for a host's.
import { compileDocument } from "@cudoment/cudoc/markdown"

export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  compilerId: "fixture-markdown",
  compiler: (source, context) => compileDocument(source, context.options),
  check: {
    translations: [{ code: "en" }, { code: "ko", suffix: ".ko" }],
  },
}
