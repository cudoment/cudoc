/**
 * A read-only MCP server over the chunks `chunk.mjs` wrote.
 *
 *   node server.mjs ../chunks.json
 *
 * It speaks MCP over stdio, so stdout carries protocol messages only and
 * every log line goes to stderr. Two tools read the one chunks file given at
 * start: `search_sections` ranks sections by the words they share with the
 * query, and `get_section` returns one section by its id.
 */

import fs from "node:fs"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { z } from "zod"

const file = process.argv[2]
if (!file) {
  console.error("usage: node server.mjs <chunks.json>")
  process.exit(1)
}
const chunks = JSON.parse(fs.readFileSync(file, "utf8"))
const byId = new Map(chunks.map((chunk) => [chunk.id, chunk]))

const STOP = new Set(
  "a an and are can do does how i in is it of on or the then to what when".split(
    " ",
  ),
)
const words = (text) =>
  new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
      .filter((word) => !STOP.has(word))
      .map((word) => (word.length > 3 ? word.replace(/s$/, "") : word)),
  )

/** The share of the query's words a section contains. */
const score = (query, chunk) => {
  const wanted = words(query)
  const have = words(chunk.text)
  let shared = 0
  for (const word of wanted) if (have.has(word)) shared++
  return wanted.size ? shared / wanted.size : 0
}

const server = new McpServer({ name: "cudoc-sections", version: "1.0.0" })

server.registerTool(
  "search_sections",
  {
    title: "Search sections",
    description:
      "Find documentation sections that share words with the query. Returns up to five section ids with their source file and score.",
    inputSchema: { query: z.string().min(1) },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ query }) => {
    const results = chunks
      .map((chunk) => ({
        id: chunk.id,
        source: chunk.source,
        score: Number(score(query, chunk).toFixed(3)),
      }))
      .filter((result) => result.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
    return {
      content: [{ type: "text", text: JSON.stringify(results, null, 2) }],
      structuredContent: { results },
    }
  },
)

server.registerTool(
  "get_section",
  {
    title: "Get section",
    description:
      "Return one documentation section by the exact id from search_sections.",
    inputSchema: { id: z.string() },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ id }) => {
    const chunk = byId.get(id)
    if (!chunk)
      return {
        isError: true,
        content: [{ type: "text", text: `No section with id ${id}` }],
      }
    return {
      content: [{ type: "text", text: chunk.text }],
      structuredContent: chunk,
    }
  },
)

await server.connect(new StdioServerTransport())
console.error(`cudoc-sections: ${chunks.length} sections from ${file}`)
