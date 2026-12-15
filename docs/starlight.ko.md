# Starlight

[English](./starlight.md) | **한국어** | [전체 가이드](./README.ko.md)

Starlight 사이트에 cudoc을 설정합니다. Markdown 문법 확장을 먼저 설정하고 문서 임베드를 추가합니다. HTML 내보내기도 선택해 설정할 수 있습니다.

**먼저 보기:** [Starlight 데모](https://cudoment.github.io/cudoc/demos/starlight/)는 공식 Starlight 스타터에 이 가이드의 설정을 더해 Astro 7.5.0 위의 Starlight 0.43.2로 빌드한 사이트입니다. [소스](../demos/starlight/astro.config.mjs)도 확인할 수 있습니다. → [호스트별 데모](./README.ko.md#호스트별-데모)

단계를 차례대로 따라 합니다. 1단계부터 4단계는 Markdown 확장을 켜고, 5단계부터 6단계는 다른 문서의 내용을 가져오는 문서 임베드를 추가합니다. 7단계는 선택 사항입니다.

## `cudoc init`으로 설정하기

사이트 폴더에서 `npx @cudoment/cudoc init`을 실행해 스타터를 설정합니다. `dev`와 `build` 값 전체가 기록한 Starlight 스타터 값과 같으면 갱신합니다. `cudoc.config.mjs`와 `src/styles/tables.css` 가운데 없는 파일을 씁니다. 설치 명령과 합칠 Astro 설정을 출력합니다.

자동 배치에는 `src/content.config.ts`에 스타터나 가이드의 로더 설정이 있어야 합니다. 로더가 이전 경로인 `src/content/config.ts`에만 있으면 수동 배치를 안내하고 첫 임베드 주소를 생략합니다.

설정 계획은 `--dry-run`으로 확인합니다. Init이 예시나 에이전트 지침을 직접 추가하라고 안내하면 출력한 배치 절차를 따릅니다. 사이트 안의 `cudoc example.md` 같은 항목도 예시 이름과 충돌할 수 있습니다. → [자동 쓰기 조건](./api-reference/node.ko.md#cli)

### 첫 임베드 확인

출력한 설정을 적용합니다. Init이 예시 주소를 안내하면 `npm run dev`를 실행합니다. `/cudoc-example/`을 엽니다.

Init이 예시 문장을 인용하면 `src/content/docs/cudoc-example/reference.md`의 `Limits` 절을 고칩니다. 같은 페이지에서 변경 내용을 확인합니다.

예시 주소가 나오지 않으면 아래 절차에 따라 사이트 문서에서 임베드를 확인합니다.

## 1단계. 설치

<a id="1단계--설치"></a>코어 패키지, Starlight 어댑터, Astro의 remark 기반 Markdown 처리기를 설치합니다:

```sh
npm install @cudoment/cudoc cudoc-starlight @astrojs/markdown-remark
```

cudoc은 Astro 7 위의 Starlight 0.43을 지원합니다. → [지원 버전](./README.ko.md#지원-버전)

## 2단계. cudoc 옵션을 모듈 하나에 두기

<a id="2단계--cudoc-옵션을-모듈-하나에-두기"></a>cudoc 옵션은 `cudoc.config.mjs`에 둡니다. 사이트, 수집기, `cudoc check`, 편집기가 모두 이 파일을 읽습니다. 기본 내보내기는 컴파일러를 포함한 수집기의 설정 전체입니다:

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

## 3단계. unified 처리기로 바꾸고 통합 추가

<a id="3단계--unified-처리기로-바꾸고-통합-추가"></a>다음 내용을 `astro.config.mjs`에 합칩니다. 사이드바와 그 밖의 Starlight 설정은 그대로 둡니다:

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

## 4단계. 스타일시트 추가

<a id="4단계--스타일시트-추가"></a>위의 `customCss`가 콜아웃, 탭, 표 셀 목록을 그리는 cudoc 스타일시트를 불러옵니다. 코드 제목과 강조 줄은 Starlight가 직접 그립니다.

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

**문법 확장만 필요하면 여기서 멈춥니다.** 사이트를 실행하면 [Markdown 문법](./syntax.ko.md)의 기능이 동작합니다. 문서 임베드가 필요하면 다음 단계를 따릅니다.

## 5단계. 수집기 추가

<a id="5단계--수집기-추가"></a>`cudoc collect --config cudoc.config.mjs`는 2단계의 설정으로 수집합니다. 라이브러리와 미리 준비한 임베드를 함께 기록합니다. 수집에 실패하면 이전 결과 두 개를 그대로 유지합니다.

컴파일러는 `.md`와 `.mdx`를 Astro의 `unified()` 렌더러로 렌더링합니다. 사이트가 자신의 `unified()`에 `remarkPlugins`, `gfm`, `smartypants`를 주면 `createStarlightCompiler`에도 같은 값을 줘야 합니다. 세 옵션 모두 수집기가 저장하는 내용에 영향을 주기 때문입니다. → [Starlight 어댑터](./api-reference/adapters.ko.md#starlight)

## 6단계. 빌드 전마다 수집 실행

<a id="6단계--빌드-전마다-수집-실행"></a>`package.json`에 스크립트를 추가합니다:

```json
{
  "scripts": {
    "collect": "cudoc collect --config cudoc.config.mjs",
    "check": "cudoc check --config cudoc.config.mjs",
    "dev": "cudoc dev --config cudoc.config.mjs -- astro dev",
    "build": "npm run collect && npm run check && astro build"
  }
}
```

`cudoc check`는 `collect`가 게시한 라이브러리를 읽고, `check.assetDirs`는 Starlight가 루트 기준 이미지을 제공하는 `public`을 가리킵니다. → [참조 검사](./check.ko.md)

`dev`는 `cudoc dev`를 실행합니다. `cudoc dev`는 수집하고, 첫 수집이 성공하면 Astro를 시작하며, 바뀔 때마다 다시 수집합니다. 통합이 라이브러리 파일을 감시하므로, 직접 재시작하지 않아도 바뀐 문서를 임베드한 모든 페이지에 새 내용이 나타납니다. → [CLI](./api-reference/node.ko.md#cli)

## 7단계. HTML, PDF, Word로도 내보내기 (선택)

<a id="7단계--html-pdf-word로도-내보내기-선택"></a>`cudoc-export`를 설치하고 수집한 라이브러리를 HTML로 내보냅니다:

```sh
npm install cudoc-export
npx cudoc-export build src/content/docs --library .cudoc/documents --out-dir shared-html \
  --links host --host-url https://docs.example.com/ --asset-dir public
```

Starlight 빌드와 수집한 데이터는 바뀌지 않습니다. → [내보내기](./export.ko.md)

같은 명령에 `--format pdf --format docx --granularity volume`을 추가하면 문서를 PDF 파일 하나와 Word 파일 하나로 묶습니다. 각 파일에는 표지와 목차가 포함되어 사이트와 함께 전달할 수 있습니다. PDF는 `npx cudoc-export install-browser`도 한 번 실행해야 합니다. → [기존 사이트와 함께 생성](./export.ko.md#기존-사이트와-함께-생성)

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

**코딩 에이전트가 실행할 때는 Astro를 전경에서 실행해야 합니다.** Astro 7은 코딩 에이전트를 감지하면 개발 서버를 백그라운드 프로세스로 띄우고 `astro dev`를 바로 종료합니다. 그러면 `cudoc dev`도 종료되어 수집을 멈춥니다. 에이전트는 `--` 뒤에 `astro dev --ignore-lock`을 지정해 Astro를 전경에서 실행합니다.

**cudoc이 모든 제목 id를 정합니다.** Astro는 remark 다음 단계에서야 제목에 id를 붙이고 페이지가 지정한 id를 기록하지 않으므로, 뒤의 제목이 같은 id를 받을 수 있습니다. cudoc이 같은 slugger로 모든 id를 먼저 정하고, Starlight의 목차는 그 id로 연결합니다.

**링크는 Markdown 파일을 가리킵니다.** Astro는 `reference.md`를 가리키는 링크를 그대로 두며, 사이트는 그 파일을 제공하지 않습니다. 통합은 수집한 `.md`나 `.mdx` 파일을 가리키는 상대 링크를 그 페이지의 수집 경로로 바꾸므로, `[Limits](reference.md#limits)`는 `/reference/#limits`를 엽니다. 아직 수집하지 않은 사이트에서는 이런 링크가 그대로 남습니다. 임베드, 요약 표, 트리도 같은 경로로 연결하며, `routeSuffix: "/"`가 그 경로를 Starlight가 제공하는 주소로 맞춥니다.

**처리하지 않은 디렉티브는 글자로 남습니다.** Starlight는 `:name`을 텍스트 디렉티브로 읽고, 처리한 플러그인이 없으면 글자로 되돌리므로 `12:00:30`의 `:30`이 그대로 남습니다. 수집기도 같게 처리하므로 검사와 내보내기도 사이트에 보이는 글자를 봅니다.

**코드 블록은 Expressive Code가 그립니다.** Starlight가 `title="…"`과 `{2}`를 직접 읽으므로, 코드 제목과 강조 줄이 Starlight의 틀, 복사 버튼, 테마를 그대로 유지합니다.

**MDX 컴포넌트는 사이트의 것으로 남습니다.** `.mdx` 페이지는 `<Card>` 같은 Starlight 컴포넌트를 쓸 수 있습니다. 컴포넌트는 사이트에서 렌더링되며, 내보내기 중 해당 컴포넌트를 만나면 `no portable renderer for <이름>`으로 멈춥니다. → [`.md`와 `.mdx` 고르기](./README.ko.md#md와-mdx-선택)

## 다음으로

임베딩 가이드, 어댑터 레퍼런스, 실행 가능한 예제로 이어집니다:

- [문서 임베딩](./embedding.ko.md): 선택, 여러 원본, 갱신 규칙
- [Starlight 어댑터](./api-reference/adapters.ko.md#starlight): 통합과 컴파일러
- [실행 가능한 예제](../examples/starlight/astro.config.mjs): 동작하는 사이트
