/**
 * Loads the chunks `chunk.mjs` wrote into a LangChain in-memory vector store
 * and asks it two questions.
 *
 *   node query.mjs [--chunks ../chunks.json] [--json] [question]
 *
 * The embedding is word hashing defined here, so the example runs with no
 * model, no key and no network. A real embedding model replaces
 * `WordHashEmbeddings` and nothing else.
 */

import fs from "node:fs"
import { parseArgs } from "node:util"
import { Document } from "@langchain/core/documents"
import { Embeddings } from "@langchain/core/embeddings"
import { MemoryVectorStore } from "@langchain/classic/vectorstores/memory"

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    chunks: { type: "string", default: "../chunks.json" },
    json: { type: "boolean", default: false },
  },
})

const STOP = new Set(
  "a an and are can do does how i in is it of on or the then to what when".split(
    " ",
  ),
)

/** Lowercase words without stop words, a plural `s` taken off. */
const words = (text) =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((word) => !STOP.has(word))
    .map((word) => (word.length > 3 ? word.replace(/s$/, "") : word))

/** Each word adds one to the dimension its hash picks; the vector is unit length. */
class WordHashEmbeddings extends Embeddings {
  constructor(dimensions = 512) {
    super({})
    this.dimensions = dimensions
  }

  vector(text) {
    const vector = new Array(this.dimensions).fill(0)
    for (const word of words(text)) {
      let hash = 2166136261
      for (const char of word)
        hash = Math.imul(hash ^ char.codePointAt(0), 16777619)
      vector[(hash >>> 0) % this.dimensions] += 1
    }
    const length = Math.hypot(...vector) || 1
    return vector.map((value) => value / length)
  }

  async embedDocuments(texts) {
    return texts.map((text) => this.vector(text))
  }

  async embedQuery(text) {
    return this.vector(text)
  }
}

const chunks = JSON.parse(fs.readFileSync(args.chunks, "utf8"))
const store = await MemoryVectorStore.fromDocuments(
  chunks.map(
    (chunk) =>
      new Document({
        id: chunk.id,
        pageContent: chunk.text,
        metadata: { id: chunk.id, source: chunk.source },
      }),
  ),
  new WordHashEmbeddings(),
)

const questions = positionals.length
  ? positionals
  : [
      "How many requests can a key send in a minute?",
      "What does a failed request return?",
    ]

const answers = []
for (const question of questions) {
  const found = await store.similaritySearch(question, 3)
  answers.push({
    question,
    results: found.map((doc) => ({
      id: doc.metadata.id,
      source: doc.metadata.source,
      text: doc.pageContent,
    })),
  })
}

if (args.json) console.log(JSON.stringify(answers, null, 2))
else
  for (const { question, results } of answers) {
    console.log(question)
    for (const [rank, result] of results.entries())
      console.log(`  ${rank + 1}. ${result.id} (${result.source})`)
  }
