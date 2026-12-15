# 검색 튜토리얼

[English](./rag.md) | **한국어** | [전체 가이드](./README.ko.md)

LangChain, LlamaIndex, MCP 서버는 같은 `chunks.json`을 읽고 해당 사실을 담은 절의 ID를 반환합니다.

세 튜토리얼은 cudoc을 링크하거나 모델을 호출하지 않으며 키도 필요하지 않습니다. 각 튜토리얼은 자체 lockfile로 설치하고 청크 파일만 읽으므로, 설치 후에는 네트워크 없이 실행할 수 있습니다.

## 청크 만들기

튜토리얼은 [RAG 예제](../examples/rag/package.json)가 두 문서에서 만든 `chunks.json`을 읽습니다. 예제는 저장소의 패키지를 링크하므로, 처음 두 명령으로 저장소 루트에서 패키지를 설치하고 빌드합니다. 이 페이지의 명령 블록은 모두 저장소 루트에서 시작합니다. → [청크로 나누는 색인의 임베드](./dataset.ko.md#청크로-나누는-색인의-임베드)

```sh
npm ci
npm run build
cd examples/rag
npm ci
npm run build
```

`guide.md`는 `reference.md`의 limits 절을 임베드하지만 제한을 설명하는 문장은 청크 하나에만 있습니다. 따라서 제한에 관한 질문에는 해당 문장이 있는 `reference#limits` 절을 먼저 반환해야 합니다.

## LangChain

[이 튜토리얼](../examples/rag/langchain/query.mjs)은 청크마다 `Document`를 만들어 LangChain의 `MemoryVectorStore`에 넣습니다. 임베딩은 파일 안에 정의한 단어 해싱입니다.

```sh
cd examples/rag/langchain
npm ci
npm start
```

제한에 관한 질문을 먼저 두고, 두 질문마다 가장 가까운 절 세 개를 출력합니다.

```text
How many requests can a key send in a minute?
  1. reference#limits (docs/reference.md)
  2. guide#first-request (docs/guide.md)
  3. reference#retry (docs/reference.md)
What does a failed request return?
  1. reference#errors (docs/reference.md)
  2. guide#first-request (docs/guide.md)
  3. reference (docs/reference.md)
```

실제 임베딩 모델을 쓰려면 `WordHashEmbeddings`를 해당 모델의 LangChain `Embeddings` 클래스로 바꾸고, 저장소와 청크는 유지합니다.

## 복사본과 임베드 비교

문장을 복사해 붙여 넣으면 여러 청크에 같은 문장이 들어갑니다. 검색 결과에서 복사본은 원본 절과 동점이 되거나 원본보다 앞에 나올 수 있습니다. `copied/` 폴더는 같은 두 문서를 담되, 가이드가 limits 절을 임베드하지 않고 붙여 넣었습니다. `npm run build:copied`는 이 폴더를 `chunks.copied.json`으로 청킹합니다.

```sh
cd examples/rag
npm run build:copied
cd langchain
node query.mjs --chunks ../chunks.copied.json
```

붙여 넣은 복사본인 `guide#limits`는 `reference#limits`와 본문이 같으므로 둘은 동점입니다. 이 순서에서는 복사본이 먼저 표시됩니다. 어느 쪽이 먼저 표시되든 같은 문장이 검색 결과 세 자리 중 두 자리를 차지합니다.

```text
How many requests can a key send in a minute?
  1. guide#limits (copied/guide.md)
  2. reference#limits (copied/reference.md)
  3. guide#first-request (copied/guide.md)
What does a failed request return?
  1. reference#errors (copied/reference.md)
  2. guide#first-request (copied/guide.md)
  3. reference (copied/reference.md)
```

| 말뭉치                      | 청크 수 | "sixty requests a minute"가 든 청크 |
| --------------------------- | ------- | ----------------------------------- |
| `docs/`, 임베드             | 6       | `reference#limits`                  |
| `copied/`, 손으로 붙여 넣음 | 8       | `guide#limits`, `reference#limits`  |

이 예제는 임베드한 절만 비교합니다. 누군가 다른 곳에 다시 타이핑한 문장은 두 번째 사본으로 남으며, `cudoc check`도 이를 찾지 않습니다.

## LlamaIndex

[이 튜토리얼](../examples/rag/llamaindex/query.py)은 청크마다 `TextNode` 하나를 만들어 `BM25Retriever`에 넘기므로 청크를 다시 나누지 않습니다. [uv](https://docs.astral.sh/uv/)가 필요하며, `uv.lock`이 모든 Python 패키지의 버전을 고정합니다.

```sh
cd examples/rag/llamaindex
uv sync --locked
uv run query.py
```

같은 두 질문마다 BM25 점수가 가장 높은 절 세 개를 출력합니다.

```text
How many requests can a key send in a minute?
  1. reference#limits (docs/reference.md)
  2. reference#retry (docs/reference.md)
  3. guide#first-request (docs/guide.md)
What does a failed request return?
  1. reference#errors (docs/reference.md)
  2. guide#first-request (docs/guide.md)
  3. reference (docs/reference.md)
```

의미로 순위를 매기려면 BM25 검색기 대신 같은 노드로 임베딩 모델을 쓰는 `VectorStoreIndex`를 만듭니다.

## MCP 서버

[이 서버](../examples/rag/mcp/server.mjs)는 읽기 전용 도구 두 개로 stdio에서 청크를 제공합니다. `search_sections(query)`는 질의와 겹치는 단어로 절의 순위를 매기고, `get_section(id)`는 절 하나를 반환합니다. 표준 출력에는 프로토콜 메시지만 씁니다.

```sh
cd examples/rag/mcp
npm ci
npm start
```

`npm start`는 [`client.mjs`](../examples/rag/mcp/client.mjs)를 실행합니다. 이 스크립트는 서버를 자식 프로세스로 띄워 검색하고, 첫 결과를 읽습니다.

```text
tools: search_sections, get_section
search_sections: reference#limits (docs/reference.md)
get_section:
Limits

Each key may send sixty requests a minute.
```

MCP 클라이언트에는 서버를 `node server.mjs <chunks.json>` 명령으로 등록하며, 경로는 절대 경로로 씁니다. 의미로 검색하려면 `search_sections`가 겹치는 단어 대신 임베딩 모델의 벡터로 점수를 매깁니다.

## 내 문서로 청킹하기

`chunk.mjs`는 `@cudoment/cudoc`만 import하므로, 여섯 호스트 어디서든 이 저장소 없이 사이트의 수집 결과를 청킹합니다. `cudoc init`이나 호스트 가이드가 쓴 `cudoc.config.mjs` 옆에 이 파일을 복사하고, 데이터셋 설정을 추가합니다.

```js
// dataset.config.mjs
export default {
  inputDir: ".cudoc/documents/documents",
  outDir: ".cudoc/dataset",
}
```

그다음 문서를 수집하고 데이터셋을 생성한 뒤 청크로 나눕니다. 세 튜토리얼은 생성된 `chunks.json`을 읽습니다.

```sh
npx cudoc collect --config cudoc.config.mjs
npx cudoc dataset --config dataset.config.mjs
node chunk.mjs
```

`chunk.mjs`는 `cudoc.config.mjs`의 루트와 라이브러리 매니페스트의 원본 경로로 각 청크의 원본 파일 이름을 정합니다. 다른 설정 파일은 `--collection`으로 지정합니다.

두 모드 모두 수집한 AST와 라이브러리 매니페스트를 보관합니다. 임베드가 있는 문서는 `embeds.json`과 `sources/`의 원본 스냅샷도 보관하며, 청커는 임베드마다 이 스냅샷에 맞는 `embeds.json`에서 준비된 블록을 찾습니다. `"keep"`에서 청커는 원본 AST에서 임베드가 선택한 청크 ID를 읽습니다. 투영한 AST는 `text`에만 씁니다. → [예제로 청크 나누기](./dataset.ko.md#예제로-청크-나누기)
