import { collectDocuments } from "@cudoment/cudoc/node/watch"
import config from "./cudoc.config.mjs"

await collectDocuments(config)
