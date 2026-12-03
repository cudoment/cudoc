# Starlight

[English](./starlight.md) | **한국어** | [전체 가이드](./README.ko.md)

Starlight 사이트에 cudoc을 설정합니다. Markdown 확장을 먼저 켜고, 문서 임베딩을 더한 뒤, 끝으로 HTML 내보내기를 선택해 씁니다.

**먼저 보기:** [Starlight 데모](https://cudoment.github.io/cudoc/demos/starlight/)는 공식 Starlight 스타터에 이 가이드의 설정을 더해 Astro 7.4.14 위의 Starlight 0.43.2로 빌드한 사이트이며, [소스](../demos/starlight/astro.config.mjs)도 함께 볼 수 있습니다. → [호스트별 데모](./README.ko.md#호스트별-데모)

단계를 차례대로 따라 합니다. 1~~4단계는 Markdown 확장을 켜고, 5~~6단계는 한 문서가 다른 문서를 재사용하는 문서 임베딩을 더하며, 7단계는 선택 사항입니다.

## 1단계 — 설치

코어 패키지, Starlight 어댑터, Astro의 remark 기반 Markdown 처리기를 설치합니다:

```sh
npm install @cudoment/cudoc cudoc-starlight @astrojs/markdown-remark
```

cudoc은 Astro 7 위의 Starlight 0.43을 지원합니다. → [지원 버전](./README.ko.md#지원-버전)

## 2단계 — cudoc 옵션을 모듈 하나에 두기

cudoc 옵션은 `cudoc.config.mjs`에 둡니다. 사이트, 수집기, `cudoc check`, 편집기가 모두 이 파일을 읽습니다. 기본 내보내기는 컴파일러를 포함한 수집기의 설정 전체입니다:

```js
// cudoc.config.mjs
import { createStarlightCompiler } from "cudoc-starlight"

/** The options that change what a page says, given to the site and the collector alike. */
export const documentOptions = {
  syntax: { headingAnchor: "both", callout: "cudoc" },
}

export default {
  sourceRoot: "src/content/docs",
  outDir: ".cudoc/documents",
  // Starlight serves each page as a directory, such as /guides/setup/.
  routeSuffix: "/",
  host: "starlight",
  ...documentOptions,
  compiler: createStarlightCompiler(documentOptions),
  // Change it whenever these options or the Starlight version change.
  compilerId: "starlight-v1",
  check: { assetDirs: ["public"] },
}
```

## 3단계 — unified 처리기로 바꾸고 통합 추가

다음 내용을 `astro.config.mjs`에 합칩니다. 사이드바와 그 밖의 Starlight 설정은 그대로 둡니다:

```js
// astro.config.mjs
import { defineConfig } from "astro/config"
import starlight from "@astrojs/starlight"
import { unified } from "@astrojs/markdown-remark"
import cudocStarlight from "cudoc-starlight"
import { documentOptions } from "./cudoc.config.mjs"

export default defineConfig({
  markdown: { processor: unified() },
  integrations: [
    starlight({
      title: "My Docs",
      customCss: ["@cudoment/cudoc/styles.css", "./src/styles/tables.css"],
    }),
    cudocStarlight(documentOptions),
  ],
})
```

Astro 7은 사이트가 다른 처리기를 고르지 않으면 `satteri()` 처리기로 Markdown을 컴파일하며, cudoc 같은 remark 플러그인은 `unified()`에서만 실행됩니다. Starlight는 두 처리기를 모두 지원하고, 사이트가 `satteri()`를 그대로 두면 통합이 그 이유를 알리며 빌드를 멈춥니다.

## 4단계 — 스타일시트 추가

위의 `customCss`가 콜아웃, 탭, 표 셀 목록을 그리는 cudoc 스타일시트를 불러옵니다. 코드 제목과 강조 줄은 Starlight가 직접 그립니다.

Starlight는 표의 각 행 아래에만 선을 그어서, 여러 행을 병합한 셀은 양옆 경계가 없습니다. `customCss`가 가리키는 두 번째 스타일시트를 만듭니다:

```css
/* src/styles/tables.css */
/* Starlight draws a line under each table row only. A cell merged across
   rows also takes a line at each side, so where it ends shows. */
.sl-markdown-content td[rowspan] {
  border-inline: 1px solid var(--sl-color-gray-5);
  padding-inline: 1rem;
}
```

**문법 확장만 필요하면 여기서 멈춥니다.** 사이트를 실행하면 [Markdown 문법](./syntax.ko.md)의 기능이 동작합니다. 문서 임베딩이 필요하면 계속 진행합니다.

## 5단계 — 수집기 추가

사이트 루트에 `collect.mjs`를 만듭니다. [`collectDocuments`](./api-reference/node.ko.md#감시)는 2단계의 설정을 읽어 라이브러리와 미리 준비한 임베드를 함께 쓰며, 실패한 실행은 이전 한 쌍을 그대로 둡니다.

```js
// collect.mjs
import { collectDocuments } from "@cudoment/cudoc/node/watch"
import config from "./cudoc.config.mjs"

await collectDocuments(config)
```

컴파일러는 `.md`와 `.mdx`를 Astro의 `unified()` 렌더러로 렌더링합니다. 사이트가 자신의 `unified()`에 `remarkPlugins`, `gfm`, `smartypants`를 주면 `createStarlightCompiler`에도 같은 값을 줘야 합니다. 셋 모두 수집이 보관하는 내용을 바꾸기 때문입니다. → [Starlight 어댑터](./api-reference/adapters.ko.md#starlight)

## 6단계 — 빌드 전마다 수집 실행

`package.json`에 스크립트를 추가합니다:

```json
{
  "scripts": {
    "collect": "node collect.mjs",
    "check": "cudoc check --config cudoc.config.mjs",
    "dev": "npm run collect && astro dev",
    "build": "npm run collect && npm run check && astro build"
  }
}
```

`cudoc check`는 수집기가 게시한 라이브러리를 읽고, `check.assetDirs`는 Starlight가 루트 기준 그림을 제공하는 `public`을 가리킵니다. → [참조 검사](./check.ko.md)

원본 문서를 고친 뒤에는 수집을 다시 실행합니다. 통합이 라이브러리 파일을 감시하므로 개발 서버가 다시 시작되고, 그 문서를 임베드한 모든 페이지에 새 내용이 나타납니다.

## 7단계 — HTML로도 내보내기 (선택)

`cudoc-export`를 설치하고 수집한 라이브러리를 HTML로 내보냅니다:

```sh
npm install cudoc-export
npx cudoc-export build src/content/docs --library .cudoc/documents --out-dir shared-html \
  --links host --host-url https://docs.example.com/ --asset-dir public
```

Starlight 빌드와 수집한 데이터는 바뀌지 않습니다. → [내보내기](./export.ko.md)

---

## 이제 쓸 수 있는 것

아래 표에서 문법 행은 4단계 이후에, 임베딩 행은 6단계 이후에 동작합니다:

| 기능                 | 예시                               | 자세히                                          |
| -------------------- | ---------------------------------- | ----------------------------------------------- |
| 명시적 제목 앵커     | `## Limits (#limits)`              | [문법](./syntax.ko.md#앵커와-배지)              |
| 제목 배지            | `## Limits (#limits) (@New)`       | [문법](./syntax.ko.md#앵커와-배지)              |
| 제목 있는 콜아웃     | `> [!NOTE] Before you start`       | [문법](./syntax.ko.md#콜아웃)                   |
| 표 셀 안의 중첩 목록 | `- Account<br />-- Verified email` | [문법](./syntax.ko.md#표-셀-내부-목록)          |
| 병합한 표 셀         | 셀에 `^^`나 `>>`만 적기            | [문법](./syntax.ko.md#표-셀-병합)               |
| 코드 제목과 강조 줄  | ` ```js title="retry.js" {2} `     | [문법](./syntax.ko.md#코드-블록-제목과-강조-줄) |
| 탭                   | `> [!TAB] npm`                     | [문법](./syntax.ko.md#탭)                       |
| 변수                 | `(=version)`                       | [문법](./syntax.ko.md#변수)                     |
| 문서 전체 임베드     | `sources: [reference.md]`          | [임베딩](./embedding.ko.md#섹션-가져오기)       |
| 절 하나 임베드       | `sources: [reference.md#limits]`   | [임베딩](./embedding.ko.md#섹션-가져오기)       |
| 제목 요약 표         | `select: { depth: 2 }`             | [임베딩](./embedding.ko.md#제목-요약-표-만들기) |
| 문서 트리            | `render: { type: tree }`           | [임베딩](./embedding.ko.md#문서-트리-그리기)    |
| 복사본의 글자 바꾸기 | `replace: [{ find, replace }]`     | [임베딩](./embedding.ko.md#찾기와-바꾸기)       |

## Starlight에서 알아 둘 점

**asides는 Starlight의 것으로 남습니다.** `callout: "cudoc"`에서는 `:::note[제목]` aside를 Starlight가 렌더링하는 그대로 둡니다. `host`나 `both`는 네 가지 aside를 콜아웃으로도 읽어 `> [!NOTE]`처럼 임베드하고 내보내며, 이때 aside는 cudoc 콜아웃으로 렌더링됩니다.

**cudoc이 모든 제목 id를 정합니다.** Astro는 remark 다음 단계에서야 제목에 id를 붙이고 페이지가 지정한 id를 기록하지 않으므로, 뒤의 제목이 같은 id를 받을 수 있습니다. cudoc이 같은 slugger로 모든 id를 먼저 정하고, Starlight의 목차는 그 id로 연결합니다.

**링크는 Markdown 파일을 가리킵니다.** Astro는 `reference.md`를 가리키는 링크를 그대로 두며, 사이트는 그 파일을 제공하지 않습니다. 통합은 수집한 `.md`나 `.mdx` 파일을 가리키는 상대 링크를 그 페이지의 수집 경로로 바꾸므로, `[Limits](reference.md#limits)`는 `/reference/#limits`를 엽니다. 아직 수집하지 않은 사이트에서는 이런 링크가 그대로 남습니다. 임베드, 요약 표, 트리도 같은 경로로 연결하며, `routeSuffix: "/"`가 그 경로를 Starlight가 제공하는 주소로 맞춥니다.

**처리하지 않은 디렉티브는 글자로 남습니다.** Starlight는 `:name`을 텍스트 디렉티브로 읽고, 처리한 플러그인이 없으면 글자로 되돌리므로 `12:00:30`의 `:30`이 그대로 남습니다. 수집기도 같게 처리하므로 검사와 내보내기도 사이트에 보이는 글자를 봅니다.

**코드 블록은 Expressive Code가 그립니다.** Starlight가 `title="…"`과 `{2}`를 직접 읽으므로, 코드 제목과 강조 줄이 Starlight의 틀, 복사 버튼, 테마를 그대로 유지합니다.

**MDX 컴포넌트는 사이트의 것으로 남습니다.** `.mdx` 페이지는 `<Card>` 같은 Starlight 컴포넌트를 쓸 수 있습니다. 컴포넌트는 사이트에서 렌더링되며, 내보내기가 그런 컴포넌트에 닿으면 `no portable renderer for <이름>`으로 멈춥니다. → [`.md`와 `.mdx` 고르기](./README.ko.md#md와-mdx-선택)

## 다음으로

임베딩 가이드, 어댑터 레퍼런스, 실행 가능한 예제로 이어집니다:

- [문서 임베딩](./embedding.ko.md): 선택, 여러 원본, 갱신 규칙
- [Starlight 어댑터](./api-reference/adapters.ko.md#starlight): 통합과 컴파일러
- [실행 가능한 예제](../examples/starlight/astro.config.mjs): 동작하는 사이트
