# cudoc

[![CI](https://img.shields.io/github/actions/workflow/status/cudoment/cudoc/ci.yml?branch=main&label=CI&logo=githubactions&logoColor=white)](https://github.com/cudoment/cudoc/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@cudoment/cudoc?logo=npm)](https://www.npmjs.com/package/@cudoment/cudoc)
[![npm downloads](https://img.shields.io/npm/dm/@cudoment/cudoc)](https://www.npmjs.com/package/@cudoment/cudoc)
[![Node.js](https://img.shields.io/node/v/@cudoment/cudoc?logo=nodedotjs&logoColor=white)](./docs/README.ko.md#지원-버전)
[![License](https://img.shields.io/npm/l/@cudoment/cudoc)](./LICENSE)
[![Hosts](https://img.shields.io/badge/hosts-Next.js%2C%20Docusaurus%2C%20Nextra%2C%20VitePress%2C%20Eleventy%2C%20Starlight-blue)](#사이트-생성기-고르기)
[![Export](https://img.shields.io/badge/export-HTML%2C%20PDF%2C%20Word-blue)](./docs/export.ko.md)

[English](./README.md) | **한국어**

**Markdown으로 절을 한 번만 쓰고, 필요한 페이지마다 재사용합니다. 깨진 곳은 빌드가 알려 줍니다.**

cudoc은 지금 쓰는 사이트 생성기 안에서 동작합니다. 임베드에 다른 문서의 절을 적으면, 빌드할 때 그 절의 실제 내용이 들어갑니다.

````md
```cudoc-embed
sources: [reference.md#limits]
```
````

- **복사하지 않고 재사용합니다.** `reference.md`를 고치면 `#limits`를 임베드한 모든 페이지가 따라 바뀝니다.
- **가져올 컴포넌트가 없습니다.** 작성자는 평범한 `.md`를 쓰고 아무것도 등록하지 않습니다.
- **깨진 곳을 알려 줍니다.** 제목을 바꾸면 `cudoc check`가 그 제목을 가리키던 링크와 임베드를 파일과 줄 번호로 보고합니다.

## 써 보기

[Playground](https://cudoment.github.io/cudoc/playground/)는 브라우저에서 바로 실행됩니다. 임베드나 병합 셀을 고치면 페이지가 함께 바뀝니다.

사이트에 cudoc을 추가하려면 사이트 폴더에서 다음 명령을 실행합니다.

```sh
npx @cudoment/cudoc init
```

`init`은 사이트 생성기를 찾아 빠진 설정 파일을 쓰고, 설치 명령부터 시작해 직접 할 일을 출력합니다. 바뀔 내용을 먼저 보려면 `--dry-run`을 붙입니다. → [CLI](./docs/api-reference/node.ko.md#cli)

## 사이트 생성기 고르기

각 가이드는 설치부터 첫 빌드까지 복사해서 쓸 수 있는 파일로 안내하며, 각 데모는 그 생성기가 빌드한 사이트입니다.

| 사이트 생성기  | 지원 버전          | 가이드                                              | 데모                                                        | cudoc 패키지                                    |
| -------------- | ------------------ | --------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------- |
| **Next.js**    | 16.4+              | [Next.js 설정](./docs/next.ko.md)                   | [데모](https://cudoment.github.io/cudoc/demos/next/)        | `@cudoment/cudoc cudoc-remark`                  |
| **Docusaurus** | 3.10+              | [Docusaurus 설정](./docs/docusaurus.ko.md)          | [데모](https://cudoment.github.io/cudoc/demos/docusaurus/)  | `@cudoment/cudoc cudoc-remark cudoc-docusaurus` |
| **Nextra**     | 4.6.0              | [Nextra 설정](./docs/nextra.ko.md)                  | [데모](https://cudoment.github.io/cudoc/demos/nextra/)      | `@cudoment/cudoc cudoc-remark cudoc-nextra`     |
| **VitePress**  | 1.6.4+, 2는 미지원 | [VitePress 설정](./docs/vitepress.ko.md)            | [데모](https://cudoment.github.io/cudoc/demos/vitepress/)   | `@cudoment/cudoc cudoc-vitepress`               |
| **Eleventy**   | 3.1+               | [Eleventy 설정](./docs/eleventy.ko.md)              | [데모](https://cudoment.github.io/cudoc/demos/eleventy/)    | `@cudoment/cudoc cudoc-eleventy`                |
| **Starlight**  | 0.43, Astro 7      | [Starlight 설정](./docs/starlight.ko.md)            | [데모](https://cudoment.github.io/cudoc/demos/starlight/)   | `@cudoment/cudoc cudoc-starlight`               |
| **없음**       | Node.js 22+        | [내보내기 시작하기](./docs/export-quickstart.ko.md) | [이 README](https://cudoment.github.io/cudoc/index.ko.html) | `@cudoment/cudoc cudoc-export`                  |

VitePress 2는 아직 알파 버전이라 지원하지 않으며, `npm install vitepress`는 1 버전을 설치합니다. Nextra는 webpack으로 빌드합니다. 모든 패키지는 ESM이고 Node.js 22 이상이 필요합니다. → [지원 버전](./docs/README.ko.md#지원-버전)

## 무엇을 얻게 되나

cudoc의 기능은 세 가지이며, 어느 것부터 시작해도 됩니다.

### 골라서 가져오는 임베드

임베드는 문서 전체, 절 하나, 폴더 하나를 가져오고, 가져온 내용을 요약하거나 바꿔 쓸 수 있습니다.

| 하고 싶은 것              | 쓰는 방법                                          |
| ------------------------- | -------------------------------------------------- |
| 한 절과 그 아래 절까지    | `sources: [reference.md#limits]`                   |
| 제목만 모은 요약 표       | `select: { depth: 2 }`와 `render: { type: table }` |
| 폴더를 접어 두는 트리     | `sources: [guides/]`와 `render: { type: tree }`    |
| 이 페이지에서만 바꿔 쓰기 | `replace: [{ find: "...", replace: "..." }]`       |

원본 문서는 바뀌지 않으며, 결과는 컴포넌트가 아니라 평범한 문서 내용입니다. → [문서 임베드](./docs/embedding.ko.md), [임베드와 공용 컴포넌트 비교](./docs/embedding.ko.md#임베드와-공용-컴포넌트-비교)

### 더 많이 담는 Markdown

확장 문법은 제목 앵커, 배지, 제목이 있는 콜아웃, 표 안의 목록과 셀 병합, 표 각주, 제목이 있는 코드 블록, 탭, 변수입니다.

```md
## 준비 사항 (#requirements) (@New)

> [!NOTE] 시작하기 전에
> 계정과 액세스 토큰을 준비하세요.
```

기존 페이지는 고치지 않아도 됩니다. 기능마다 생성기의 고유 문법을 함께 읽거나 끌 수 있습니다. → [Markdown 문법](./docs/syntax.ko.md)

### 원본 하나로 사이트와 납품 문서

`cudoc-export`는 같은 문서를 HTML, PDF 묶음, 편집할 수 있는 Word 파일로 만듭니다. PDF와 Word에는 표지와 목차, 쪽 번호가 들어갑니다.

예제 핸드북을 세 형식으로 볼 수 있습니다: [사이트](./examples/export/showcase-output/index.html), [PDF](./examples/export/showcase-output/northlight-handbook.pdf), [Word](./examples/export/showcase-output/northlight-handbook.docx). → [내보내기](./docs/export.ko.md)

## 검색과 코딩 에이전트

문서를 읽는 도구도 같은 원본 하나를 사용합니다.

- **검색과 RAG.** `cudoc dataset`은 컴파일한 문서를 JSON으로 쓰고, 예제가 이를 절마다 청크 하나로 나눕니다. 임베드는 원본을 가리키는 표시로 남으므로, 공유한 절은 한 번만 색인됩니다. → [검색 튜토리얼](./docs/rag.ko.md)
- **코딩 에이전트.** `cudoc check --format json`은 깨진 참조를 한 번에 모두 보고하고, `init --agents`는 검사 절차를 `AGENTS.md`에 씁니다. → [코딩 에이전트에게](./docs/check.ko.md#코딩-에이전트에게)
- **VS Code.** cudoc 확장은 저장할 때 같은 문제를 표시하고 수정안을 제공합니다. → [VS Code에서](./docs/check.ko.md#vs-code에서)

## 문서

이미 cudoc을 쓰는 사이트에서 글만 쓴다면 [Markdown 문법](./docs/syntax.ko.md)과 [문서 임베드](./docs/embedding.ko.md) 두 가지만 보면 됩니다.

이 README와 가이드는 cudoc이 직접 내보낸 [웹사이트](https://cudoment.github.io/cudoc/index.ko.html)로도 읽을 수 있습니다.

| 찾는 것                         | 문서                                              |
| ------------------------------- | ------------------------------------------------- |
| 작업별 전체 가이드              | [가이드](./docs/README.ko.md)                     |
| 깨진 링크, 앵커, 이미지, 임베드 | [참조 검사](./docs/check.ko.md)                   |
| 시그니처, 기본값, 패키지        | [API 레퍼런스](./docs/api-reference/README.ko.md) |
| 실행할 수 있는 사이트           | [예제](./examples/README.md)                      |
| 버전마다 바뀐 내용              | [릴리스 노트](./docs/release-notes.ko.md)         |

## 기여하기

문제 보고와 변경을 환영합니다. 문제를 보고하고 저장소를 빌드하고 시험하는 방법은 [CONTRIBUTING.ko.md](./CONTRIBUTING.ko.md)에 있습니다.

## 라이선스

cudoc은 [MIT 라이선스](./LICENSE)로 배포합니다.
