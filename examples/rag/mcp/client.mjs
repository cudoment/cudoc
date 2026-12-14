/**
 * Starts `server.mjs` as a child process the way an MCP client does, then
 * searches for a question and reads the first section it names.
 *
 *   node client.mjs [--chunks ../chunks.json] [question]
 */

import { parseArgs } from "node:util"

import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: { chunks: { type: "string", default: "../chunks.json" } },
})
const question =
  positionals[0] ?? "How many requests can a key send in a minute?"
const client = new Client({ name: "cudoc-example-client", version: "1.0.0" })
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: ["server.mjs", args.chunks],
    stderr: "ignore",
  }),
)

const { tools } = await client.listTools()
console.log(`tools: ${tools.map((tool) => tool.name).join(", ")}`)
const search = await client.callTool({
  name: "search_sections",
  arguments: { query: question },
})
const [first] = search.structuredContent.results
if (first) {
  console.log(`search_sections: ${first.id} (${first.source})`)
  const section = await client.callTool({
    name: "get_section",
    arguments: { id: first.id },
  })
  console.log(`get_section:\n${section.content[0].text}`)
} else console.log("search_sections: no section matches")
await client.close()
