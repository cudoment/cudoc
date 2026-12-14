# AST 데이터셋

[English](./dataset.md) | **한국어** | [전체 가이드](./README.ko.md)

`cudoc dataset`은 컴파일한 문서를 필터링한 사본을 AST JSON과 manifest로 만들어 인덱싱이나 다른 후속 소비자에게 제공합니다.

데이터셋 생성은 Markdown이 아닌 AST JSON을 읽으며 입력을 수정하지 않습니다. 검색 엔진이나 링크 감시 기능을 만들지는 않습니다.

## 먼저 문서 수집

[문서 수집](./embedding.ko.md#문서-수집-설정)을 완료합니다. 데이터셋 입력은 AST 파일이 있는 `.cudoc/documents/documents`이며, manifest와 원문 스냅샷이 함께 있는 라이브러리 루트가 아닙니다.

`dataset.config.mjs`를 작성합니다.

```js
export default {
  inputDir: ".cudoc/documents/documents",
  outDir: ".cudoc/dataset",
  excludeNodeTypes: ["code"],
  excludeComponents: ["InternalNote"],
  stripProperties: ["position"],
  projectionId: "search-v1",
}
```

다음 명령을 실행합니다.

```sh
npx cudoc dataset --config dataset.config.mjs
```

후속 소비자에서는 `.cudoc/dataset/documents/`의 필터링된 AST와 `.cudoc/dataset/manifest.json`의 문서 목록을 읽습니다. 출력 디렉터리는 입력과 분리한 전용 디렉터리를 씁니다.

## 포함할 콘텐츠 선택

`dataset.config.mjs`의 옵션으로 문서를 고르고, 노드를 제거하고, 필터링 정책의 이름을 정합니다.

| 옵션                                  | 동작                                                               |
| ------------------------------------- | ------------------------------------------------------------------ |
| `documents: ["guide/start"]`          | 확장자 없는 상대 문서 ID로 선택                                    |
| `library: ".cudoc/documents"`         | AST를 복사해 온 라이브러리에서 루트 기준 경로와 비공개 문서를 읽음 |
| `scopes: ["en", "ko"]`                | scope 조각으로 선택                                                |
| `excludeNodeTypes: ["code"]`          | 일치하는 노드와 하위 트리를 재귀적으로 제거                        |
| `excludeComponents: ["InternalNote"]` | 해당 이름의 MDX JSX 컴포넌트 노드 제거                             |
| `stripProperties: ["position"]`       | 지정한 속성을 재귀적으로 제거                                      |
| `projectionId: "search-v1"`           | 소비자가 사용하는 필터링 정책 식별                                 |
| `embeds: "expand"`                    | 호스트 빌드처럼 임베드를 모두 끼움(기본값 `"keep"`은 그대로 둠)    |

기본값 `embeds: "keep"`에서 AST는 수집한 문서 그대로이며 임베드를 펼치지 않습니다. 임베드는 `lang: "cudoc-embed"`인 `code` 노드로 남고 그 값이 원본을 가리키므로, 임베드로 공유한 사실은 그 사실을 가진 문서에 한 번만 들어 있습니다. 독자가 보는 페이지 모습이 필요한 소비자는 블록의 `sources`를 따라가 해당 절을 읽습니다. `excludeNodeTypes: ["code"]`를 쓰면 다른 코드 블록과 함께 이 블록도 제거됩니다.

`embeds: "expand"`를 쓰면 각 페이지는 독자가 보는 모습이 되고, 블록마다 라이브러리의 `embeds.json`에서 끼운 내용이 들어갑니다. 그래서 데이터셋에는 라이브러리와 `cudoc collect`가 쓰는 준비된 임베드가 필요하며, 둘 중 하나라도 없으면 실패합니다. 비공개 문서는 빠지지만, 그 문서를 복사한 공개 페이지에는 복사한 내용이 들어갑니다. → [데이터셋](./api-reference/node.ko.md#데이터셋)

데이터셋은 기본으로 `private` 패턴으로 수집한 문서만 제외하며, 그 문서를 `documents`로 지정하면 오류입니다. `documents`와 `scopes`를 함께 지정하면 모두 일치해야 합니다. 문서의 scope는 루트 기준 경로 다음의 첫 조각이므로 기준 경로 `docs`, `terms`로 수집한 `docs/ko/guide`와 `terms/ko/token`은 모두 `ko`에 속합니다. 두 규칙은 `inputDir`가 속한 라이브러리를 읽고, AST를 그 밖으로 복사했다면 `library`로 지정한 라이브러리를 읽습니다. 라이브러리가 없는 AST 디렉터리에서는 scope가 첫 경로 조각이고 비공개 문서는 없습니다.

`type`과 `children`은 제거할 수 없으며, 이미 Markdown 노드로 정규화된 컴포넌트는 원래 JSX 이름으로 선택되지 않습니다.

따로 지정하지 않으면 버전 정보가 있는 AST를 요구합니다. 버전 없는 AST 모음을 의도적으로 읽을 때만 `requireVersion: false`를 씁니다. 구조 검증은 유지됩니다.

`docs` 호스트 프로필의 표 컴포넌트로 쓴 문서라면 `@cudoment/cudoc/dataset`의 `docsDatasetProjection`을 설정에 펼쳐 넣습니다. 이 프리셋은 `Table`을 제외합니다. 표의 자식 컴포넌트인 `TableHeader`, `TableBody`, `TableRow`, `TableHead`와 `TableCell`도 제외합니다. `DocDataEmbed`는 제외하고 일반 Markdown 표는 유지합니다.

출력 디렉터리의 내용은 모든 파일을 쓴 뒤에야 교체하므로, 실패한 실행은 이전에 출력한 데이터셋을 그대로 남깁니다. manifest가 있는지가 아니라 명령이 성공했는지를 확인합니다.

코드 호출과 manifest는 [데이터셋 API](./api-reference/node.ko.md#데이터셋), 메모리에서의 변환은 [projectAst](./api-reference/document.ko.md#필터링)를 참고합니다.

## 청크로 나누는 색인의 임베드

`embeds`는 한 문서가 다른 문서에서 임베드한 사실이 데이터셋에 한 번만 나올지, 두 문서에 모두 나올지를 정합니다. `## Limits (#limits)` 절이 있는 `reference.md`와 그 절을 임베드하는 `guide.md`를 예로 듭니다.

````md
# Guide

Before you start, know the limits.

```cudoc-embed
sources: [reference.md#limits]
```
````

`"keep"`이면 `guide.json`은 블록 자체로 끝나고, 제한에 관한 문장은 `reference.json`에만 있습니다. 아래 예시는 `guide.json` 루트의 자식 일부를 보여 줍니다.

```json
[
  {
    "type": "heading",
    "depth": 1,
    "children": [{ "type": "text", "value": "Guide" }]
  },
  {
    "type": "paragraph",
    "children": [
      { "type": "text", "value": "Before you start, know the limits." }
    ]
  },
  {
    "type": "code",
    "lang": "cudoc-embed",
    "value": "sources: [reference.md#limits]"
  }
]
```

`"expand"`이면 사본이 블록의 자리를 차지하고, 최상위에 끼운 노드마다 `data.cudoc.embedded`가 붙으며 그 `render`는 `section`, `table`, `tree` 가운데 하나입니다.

```json
[
  {
    "type": "heading",
    "depth": 1,
    "children": [{ "type": "text", "value": "Guide" }]
  },
  {
    "type": "paragraph",
    "children": [
      { "type": "text", "value": "Before you start, know the limits." }
    ]
  },
  {
    "type": "heading",
    "depth": 2,
    "data": {
      "hProperties": { "id": "embed-1-1-limits" },
      "cudoc": {
        "kind": "heading",
        "explicitId": true,
        "embedded": { "render": "section" }
      }
    },
    "children": [{ "type": "text", "value": "Limits" }]
  },
  {
    "type": "paragraph",
    "data": { "cudoc": { "embedded": { "render": "section" } } },
    "children": [
      { "type": "text", "value": "Each key may send sixty requests a minute." }
    ]
  }
]
```

cudoc은 문서를 청크로 나누지 않으며, 청크는 소비자가 나눕니다. 아래 선택도 소비자의 몫입니다.

| 선택               | 할 일                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| 사실마다 청크 하나 | `"keep"`을 쓰고, 청크가 원본 절을 가리켜야 하면 블록의 `sources`를 그 절로 해석합니다                                    |
| 독자가 보는 페이지 | `"expand"`를 쓰고, 검색이 같은 글을 두 번 돌려주면 안 될 때 `data.cudoc.embedded`가 있는 노드를 빼거나 가중치를 낮춥니다 |
| 청크가 끝나는 곳   | 제목에서 나눕니다. 복사한 절은 자기 제목으로 시작하므로, 제목에서 나누면 사본이 온전히 남습니다                          |
| 파생 표와 트리     | `render`가 `table`이나 `tree`인 노드는 작성한 글이 아니라 다른 절의 제목과 셀로 만든 것이라 흔히 뺍니다                  |

### 예제로 청크 나누기

[RAG 예제](../examples/rag/package.json)는 [`chunk.mjs`](../examples/rag/chunk.mjs)에서 Node와 `@cudoment/cudoc`만으로 데이터셋을 제목마다 나눕니다. 다음 규칙을 따릅니다.

| 경우                      | 규칙                                                                                                                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 첫 제목 앞의 글           | 맨 앞 `#` 제목 아래 글과 함께 첫 청크가 되며, 그 제목은 맨 위에 있거나 Docusaurus가 감싼 `header` 요소 안에 있고, ID는 문서 ID입니다                                                                                 |
| 중첩된 제목               | 청크는 깊이와 상관없이 다음 제목에서 끝나므로, 부모 절과 자식 절에 같은 문장이 없습니다                                                                                                                              |
| 인용문이나 목록 안의 제목 | 수집이 절로 만들고 임베드가 가리킬 수 있으므로 이 제목도 청크를 엽니다                                                                                                                                               |
| 제목의 앵커               | `@cudoment/cudoc/query`의 `getHeadingAnchorId`로 원본 제목의 ID를 읽습니다. `Anchor` 컴포넌트에 저장한 ID도 읽습니다. API가 ID를 반환하지 않으면 제목 글로 ID를 만듭니다. 만든 ID가 다른 ID와 겹치면 번호를 붙입니다 |
| `"keep"`의 임베드 블록    | 글을 더하지 않고 선택한 원본 청크의 ID를 `embeds`에 넣습니다                                                                                                                                                         |
| `"expand"`의 복사한 노드  | `data.cudoc.embedded`로 알아보고 하위 트리와 함께 뺍니다                                                                                                                                                             |
| 일반 코드 블록            | 본문과 남은 언어 표기를 유지하며, 본문의 어느 백틱 연속열보다 긴 펜스로 감쌉니다                                                                                                                                     |

두 모드 모두 투영 전 AST가 청크 경계와 ID, `embeds`를 정합니다. 청커는 이 AST에서 제목, 앵커, 임베드 블록과 복사 표식을 읽습니다. 투영한 노드는 `text`를 만드는 데만 씁니다. 지운 하위 트리에 제목이나 청크 본문 전체가 있어도 그 글만 빠집니다.

`"keep"`에서 청커는 임베드의 원본 경로와 선택 옵션으로 `replace` 적용 전의 수집 AST에서 절을 찾습니다. 앵커가 없는 하위 절도 포함하며, `includeChildren: false`로 범위를 좁힐 수 있습니다. 표는 각 행의 원본 절을, 트리는 나열한 문서의 도입부 청크를 가리킵니다.

`"expand"`에서 청커는 호스트 빌드처럼 `expandPreparedEmbeds`로 준비된 블록을 끼우고, 복사 표식이 있는 하위 트리를 건너뜁니다. 두 모드 모두 원본을 다시 투영한 결과와 데이터셋 AST를 비교합니다.

임베드 블록마다 준비된 블록이 있어야 하며, 청커는 블록의 원래 번호와 본문으로 `embeds.json`에서 이 블록을 찾습니다. 이 파일은 `readPreparedEmbeds`가 확인하듯 라이브러리와 문서의 원본 스냅샷에 맞아야 합니다. 수집은 모든 블록의 모든 원본을 해석해야 이 파일을 쓰므로, 준비된 블록만으로 해석 성공을 알 수 있어 청커는 `provenance`를 읽지 않습니다. `embeds.json`이 없거나 오래되었거나, 블록이 없거나, 투영 결과가 다르면 출력 파일을 쓰기 전에 멈추므로 기존 청크가 남습니다. → [준비된 임베드](./api-reference/node.ko.md#준비된-임베드)

도입부 청크의 ID는 문서 ID이고, 절 청크의 ID는 `reference#limits`처럼 문서 ID에 `#`과 앵커를 붙인 값입니다. `embeds`의 ID도 같은 규칙을 따릅니다. 수집이 `#`이 든 문서 ID를 거부하므로, 청크 ID의 첫 번째 `#`이 언제나 문서와 앵커를 나눕니다. → [수집](./api-reference/node.ko.md#수집)

`examples/rag`에서 `npm run build`를 실행하면 수집하고 데이터셋을 쓴 뒤 `chunk.mjs`를 실행합니다. 제한에 관한 문장은 `reference#limits`에 한 번만 나옵니다.

````json
[
  {
    "id": "guide",
    "text": "Guide\n\nBefore you start, know the limits.",
    "source": "docs/guide.md",
    "embeds": ["reference#limits", "reference#retry"]
  },
  {
    "id": "guide#first-request",
    "text": "First request\n\nSend one request and read the JSON it returns.",
    "source": "docs/guide.md"
  },
  {
    "id": "reference",
    "text": "Reference\n\nThe service answers every request with JSON.",
    "source": "docs/reference.md"
  },
  {
    "id": "reference#limits",
    "text": "Limits\n\nEach key may send sixty requests a minute.",
    "source": "docs/reference.md"
  },
  {
    "id": "reference#retry",
    "text": "Retry\n\nWait until the minute ends, then send the request again.\n\n```sh\ncurl --retry 3 https://api.example.com/v1/items\n```",
    "source": "docs/reference.md"
  },
  {
    "id": "reference#errors",
    "text": "Errors\n\nA failed request returns a status code and a message.",
    "source": "docs/reference.md"
  }
]
````

`npm run build:expand`는 `"expand"` 데이터셋으로 `chunks.expand.json`도 쓰며, 그 청크는 `embeds`만 빼고 같습니다. 세 검색기가 cudoc을 링크하지 않고 `chunks.json`을 읽습니다. → [검색 튜토리얼](./rag.ko.md)
