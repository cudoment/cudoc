"""Ranks the chunks chunk.mjs wrote with LlamaIndex's BM25 retriever.

    uv run query.py [--chunks ../chunks.json] [--json] [question ...]

Each chunk becomes one TextNode with the chunk id as its node id, so the
retriever indexes the sections as cudoc split them and splits nothing again.
BM25 needs no model, no key and no network.
"""

import argparse
import json
from pathlib import Path

from llama_index.core.schema import TextNode
from llama_index.retrievers.bm25 import BM25Retriever

QUESTIONS = [
    "How many requests can a key send in a minute?",
    "What does a failed request return?",
]

parser = argparse.ArgumentParser()
parser.add_argument("--chunks", default="../chunks.json")
parser.add_argument("--json", action="store_true")
parser.add_argument("question", nargs="*")
args = parser.parse_args()

chunks = json.loads(Path(args.chunks).read_text(encoding="utf-8"))
nodes = [
    TextNode(id_=chunk["id"], text=chunk["text"], metadata={"source": chunk["source"]})
    for chunk in chunks
]
retriever = BM25Retriever.from_defaults(nodes=nodes, similarity_top_k=3)

answers = []
for question in args.question or QUESTIONS:
    found = retriever.retrieve(question)
    answers.append(
        {
            "question": question,
            "results": [
                {
                    "id": hit.node.node_id,
                    "source": hit.node.metadata["source"],
                    "text": hit.node.get_content(),
                }
                for hit in found
            ],
        }
    )

if args.json:
    print(json.dumps(answers, indent=2))
else:
    for answer in answers:
        print(answer["question"])
        for rank, hit in enumerate(answer["results"], start=1):
            print(f"  {rank}. {hit['id']} ({hit['source']})")
