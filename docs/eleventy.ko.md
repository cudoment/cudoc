# Eleventy

[English](./eleventy.md) | **한국어** | [전체 가이드](./README.ko.md)

Eleventy 사이트에 cudoc을 설정합니다. Markdown 문법 확장을 먼저 설정하고 문서 임베드를 추가합니다. HTML 내보내기도 선택해 설정할 수 있습니다.

**먼저 보기:** [Eleventy 데모](https://cudoment.github.io/cudoc/demos/eleventy/)는 `eleventy-base-blog` 스타터에 이 가이드의 설정을 더해 Eleventy 3.2.0으로 빌드한 사이트입니다. [소스](../demos/eleventy/eleventy.config.js)도 확인할 수 있습니다. → [호스트별 데모](./README.ko.md#호스트별-데모)

단계를 차례대로 따라 합니다. 1단계부터 4단계는 Markdown 문법 확장을 켜고, 5단계부터 7단계는 다른 문서의 내용을 가져오는 문서 임베드를 추가합니다. 8단계는 선택 사항입니다.

## `cudoc init`으로 설정하기

사이트 폴더에서 `npx @cudoment/cudoc init`을 실행해 스타터를 설정합니다. `dev`가 없으면 추가하고, `build` 값 전체가 기록한 Eleventy 스타터 값과 같으면 갱신합니다. `cudoc.config.mjs`와 `markdown.mjs` 가운데 없는 파일을 씁니다. 설치 명령과 합칠 Eleventy 설정을 출력합니다.

Init은 인식한 `eleventy-base-blog` 스타터의 입력 폴더와 수집 루트를 `content`로 유지합니다. 기존 홈페이지를 보존하는 병합본을 출력하고, 이름이 비어 있으면 `content/cudoc-example/`에 예시를 씁니다.

설정 계획은 `--dry-run`으로 확인합니다. 빈 사이트 가이드의 `eleventy.config.mjs`를 쓰면 init은 예시와 요청받은 에이전트 지침을 수동 배치용으로 출력합니다. 출력한 배치 절차를 따릅니다. → [자동 쓰기 조건](./api-reference/node.ko.md#cli)

### 첫 임베드 확인

출력한 설정을 적용합니다. Init이 예시 주소를 안내하면 `npm run dev`를 실행합니다. `/cudoc-example/`을 엽니다.

Init이 예시 문장을 인용하면 `content/cudoc-example/reference.md`의 `Limits` 절을 고칩니다. 서버는 수집할 때마다 다시 시작하므로 페이지를 새로 고쳐 변경 내용을 확인합니다.

예시 주소가 나오지 않으면 아래 절차에 따라 사이트 문서에서 임베드를 확인합니다.

## 1단계. 설치

<a id="1단계--설치"></a>코어 패키지, Eleventy 어댑터, 그리고 markdown-it 플러그인 세 개를 설치합니다.

```sh
npm install @cudoment/cudoc cudoc-eleventy markdown-it-attrs markdown-it-anchor markdown-it-container
```

Eleventy는 remark가 아니라 markdown-it을 쓰므로 `cudoc-remark`를 사용하지 않습니다. 공용 markdown-it 계층인 `cudoc-markdown-it`은 `cudoc-eleventy`와 함께 설치됩니다. 다음 단계에서 `markdown-it-*` 플러그인 세 개를 등록해 네이티브 문법을 지원합니다.

## 2단계. 공용 모듈에서 렌더러 만들기

<a id="2단계--공용-모듈에서-렌더러-만들기"></a>markdown-it 인스턴스는 설정 파일과 수집기가 함께 가져다 쓸 모듈에서 한 번만 만듭니다. Eleventy가 그 인스턴스를 소유하기 때문입니다.

```js
// markdown.mjs
import attrs from "markdown-it-attrs"
import anchor from "markdown-it-anchor"
import container from "markdown-it-container"
import { createMarkdownRenderer } from "cudoc-eleventy"

export const syntax = { headingAnchor: "both", callout: "both" }

export const createRenderer = (library) =>
  createMarkdownRenderer({ syntax, library }, (md) => {
    md.use(attrs, { allowedAttributes: ["id"] })
    md.use(anchor, { permalink: anchor.permalink.linkInsideHeader() })
    for (const type of ["warning", "tip", "info", "danger", "details"])
      md.use(container, type)
  })
```

네이티브 문법은 **직접 등록한** 플러그인에서 나옵니다. `markdown-it-container`를 등록하기 전까지 `callout: "host"`는 정규화할 대상이 없고, `headingAnchor: "host"`에는 `markdown-it-attrs`가 필요합니다.

## 3단계. 설정 파일에 연결

<a id="3단계--설정-파일에-연결"></a>빈 사이트는 아래 내용으로 `eleventy.config.mjs`를 만듭니다. 이 설정은 `docs`에서 Markdown을 읽습니다.

```js
// eleventy.config.mjs
import { createRenderer } from "./markdown.mjs"

export default function (eleventyConfig) {
  eleventyConfig.setLibrary("md", createRenderer())
  eleventyConfig.addPassthroughCopy({
    "node_modules/@cudoment/cudoc/styles.css": "cudoc.css",
  })
  return {
    dir: { input: "docs", output: "_site" },
    markdownTemplateEngine: false,
  }
}
```

> **이 중 두 가지는 취향이 아니라 필수입니다.**
>
> `markdownTemplateEngine: false`는 markdown-it이 보기 전에 Liquid가 Markdown을 다시 쓰는 것을 막습니다. cudoc은 토큰 스트림에서 소스 위치를 읽기 때문에, 다른 엔진이 이미 렌더링한 소스를 감지하면 어댑터가 오류를 냅니다.
>
> `anchor.permalink.linkInsideHeader()`는 퍼머링크를 제목 **안쪽에** 넣고, cudoc은 그 기본 클래스 `header-anchor`로 퍼머링크를 제목 글자와 구별합니다. 제목을 감싸는 형태의 퍼머링크는 제목 글자 전체를 링크 안에 넣어 버려서, cudoc의 `(#id)` 앵커가 제목의 일부로 남지 못합니다.

기존 사이트는 설정 파일을 유지합니다. 파일 맨 위에 import를 추가하고 설정 함수 첫머리에 두 호출을 넣습니다. 기존 플러그인과 필터는 유지합니다. `config` 객체를 내보내면 그 객체에 `markdownTemplateEngine: false`를 설정하고, 없으면 반환 객체에 설정합니다. 기존 `dir` 설정은 유지합니다.

`eleventy-base-blog`는 `eleventy.config.js`를 편집하고, 이 파일이 내보내는 `config`의 `dir.input: "content"`를 유지합니다. `content/index.njk`를 홈페이지로 유지합니다. 이름이 비어 있으면 `content/cudoc-example/`에 Markdown 예시를 둡니다.

## 4단계. 레이아웃에서 스타일시트 연결

<a id="4단계--레이아웃에서-스타일시트-연결"></a>3단계에서 복사되는 `/cudoc.css`를 레이아웃에서 연결합니다. Eleventy에는 기본 테마가 없으므로 스타일시트와 탐색은 레이아웃에 둡니다.

이 스타일시트는 시스템이 다크 모드를 선호하면 콜아웃, 코드 제목, 탭을 어둡게 그리며 글자색은 페이지에 맡깁니다. 따라서 늘 밝게 표시하는 레이아웃은 `<html>`에 `light` 클래스를 주고, 시스템 설정을 따르는 레이아웃은 `<meta name="color-scheme" content="light dark">`를 선언합니다.

표와 코드의 모양도 사이트가 정합니다. 테두리가 없으면 병합한 칸의 경계가 보이지 않으므로, 사이트의 스타일시트에서 표에 테두리를 줍니다.

```css
/* Borders that show where a merged cell ends */
table {
  border-collapse: collapse;
}
th,
td {
  border: 1px solid #c0c0c0;
  padding: 0.25em 0.5em;
}
```

코드 블록의 색은 강조기의 테마에서 오므로, 모든 페이지가 쓰는 레이아웃에서 테마를 불러옵니다. `eleventy-base-blog`는 Prism 테마를 글 레이아웃에서만 불러옵니다.

**문법 확장만 필요하면 여기서 멈추어도 됩니다.** 사이트를 빌드하면 [Markdown 문법](./syntax.ko.md)의 기능들이 동작합니다. 문서 임베드가 필요하면 다음 단계를 따릅니다.

## 5단계. 수집기 추가

<a id="5단계--수집기-추가"></a>`cudoc.config.mjs`의 기본 내보내기에 수집기의 설정 전체를 둡니다. 수집기, `cudoc check`, 편집기가 모두 이 파일을 읽습니다. 컴파일러는 사이트가 쓰는 `markdown.mjs`의 렌더러로 만든 `createDocumentCompiler`입니다.

```js
// cudoc.config.mjs
import { createDocumentCompiler } from "cudoc-eleventy"
import { createRenderer, syntax } from "./markdown.mjs"

// The renderer the site builds with. It needs no library: collection
// resolves embeds from the documents it collects.
export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  host: "eleventy",
  // Eleventy writes directory URLs, so `reference.md` is served at `/reference/`.
  routeSuffix: "/",
  syntax,
  compiler: createDocumentCompiler(createRenderer()),
  // Change it whenever markdown.mjs or the Eleventy version changes.
  compilerId: "eleventy-v1",
}
```

`sourceRoot`를 사이트의 `dir.input`에 맞춥니다. `eleventy-base-blog`는 `"content"`를 씁니다. 고정 스타터의 두 페이지는 JavaScript front matter를 씁니다. `exclude: ["./about.md", "blog/fifthpost.md"]`를 추가해 수집에서만 제외합니다.

`cudoc collect --config cudoc.config.mjs`가 이 컴파일러를 실행합니다. 라이브러리와 준비된 임베드를 함께 출력하므로, 실행이 실패하면 이전 두 결과가 그대로 남습니다.

## 6단계. 렌더러에 라이브러리 연결

<a id="6단계--렌더러에-라이브러리-연결"></a>렌더러에서 수집한 라이브러리를 불러옵니다. 빈 사이트는 3단계의 `eleventy.config.mjs` 전체를 아래 파일로 바꿉니다.

```js
// eleventy.config.mjs
import { loadLibrary } from "@cudoment/cudoc/node/library"
import { createRenderer } from "./markdown.mjs"

export default function (eleventyConfig) {
  eleventyConfig.setLibrary(
    "md",
    createRenderer(loadLibrary(".cudoc/documents")),
  )
  eleventyConfig.addPassthroughCopy({
    "node_modules/@cudoment/cudoc/styles.css": "cudoc.css",
  })
  return {
    dir: { input: "docs", output: "_site" },
    markdownTemplateEngine: false,
  }
}
```

기존 사이트는 3단계에서 편집한 파일에 `loadLibrary` import를 추가합니다. 기존 `setLibrary` 호출 안에서 `createRenderer()`에 `loadLibrary(".cudoc/documents")`를 넘깁니다.

**수집과 렌더링은 모든 Markdown 옵션에서 일치해야 합니다.** 수집기와 렌더러는 모두 `markdown.mjs`의 옵션을 쓰므로 설정이 일치합니다. 이 구조를 유지하고 관련 설정이 바뀌면 `compilerId`를 바꿉니다.

## 7단계. 빌드 전마다 수집 실행

<a id="7단계--빌드-전마다-수집-실행"></a>`package.json`에 스크립트를 추가합니다.

```json
{
  "scripts": {
    "collect": "cudoc collect --config cudoc.config.mjs",
    "check": "cudoc check --config cudoc.config.mjs",
    "dev": "cudoc dev --config cudoc.config.mjs --restart -- eleventy --serve",
    "build": "npm run collect && npm run check && eleventy"
  }
}
```

사이트는 전에 Eleventy를 시작하던 스크립트가 아니라 이 스크립트로 실행합니다. `eleventy-base-blog`의 `start`와 나머지 스크립트는 수집 없이 Eleventy를 실행하므로, 그 스크립트의 첫 실행이 `.cudoc/documents/manifest.json`의 `ENOENT`로 멈춥니다. 수집기는 실행할 때마다 `.cudoc/`를 다시 쓰므로 이 폴더를 `.gitignore`에 추가합니다.

`cudoc check`는 `collect` 다음에 같은 설정으로 실행합니다. `collect`가 게시한 라이브러리를 읽기만 하고 수집은 하지 않습니다. `cudoc lsp`와 VS Code 확장도 이 설정을 읽고, 저장할 때마다 수집합니다.

`/img/logo.png` 같은 루트 기준 이미지는 수집 루트 아래에서 찾습니다. passthrough가 그 밖의 디렉터리에서 이미지를 복사한다면 `cudoc.config.mjs`의 `check: { assetDirs: [...] }`에, 8단계에서는 `--asset-dir`로 그 디렉터리를 적습니다.

원본 문서를 고치면 `dev`가 다시 수집하고 서버를 재시작하며, 그다음에 페이지를 새로 고칩니다. `cudoc dev --restart`는 무언가 바뀐 수집이 성공할 때마다 이 일을 합니다. 명령과 그 아래 프로세스를 멈추고, 모두 끝나기를 기다린 뒤 다시 시작합니다. 재시작이 필요한 이유는 플러그인이 설정을 평가할 때 불러온 라이브러리를 계속 들고 있어서, 다시 불러오기 전까지는 원문이 오래되었다고 보고하기 때문입니다. 수집이 실패하면 재시작하지 않고 서버는 마지막 성공 라이브러리를 그대로 씁니다. → [참조 검사](./check.ko.md)

Alpine Linux의 BusyBox `ps`는 프로세스가 시작된 시각을 알려 주지 않아서, 재시작은 이전 서버가 끝났는지 확인할 수 없습니다. 그래서 서버를 멈추고 `dev`를 종료 코드 1로 끝냅니다. 이 환경에서는 스크립트에서 `--restart`를 빼고, 수집이 끝나면 서버를 직접 다시 시작해야 합니다. `--init` 없는 `docker run`처럼 PID 1이 고아 프로세스를 거두지 않는 컨테이너에서는 `--init`이나 tini로 실행해야 하는데, 거두지 않은 프로세스는 살아 있는 것으로 보여 재시작이 실패하기 때문입니다. → [CLI](./api-reference/node.ko.md#cli)

frontmatter는 변경으로 치지 않습니다. Eleventy는 frontmatter를 뺀 페이지를 렌더러에 넘기며, frontmatter 뒤의 본문이 수집한 내용과 같으면 최신 상태로 봅니다.

## 8단계. HTML, PDF, Word로도 내보내기 (선택)

<a id="8단계--html-pdf-word로도-내보내기-선택"></a>`cudoc-export`를 설치하고 수집된 라이브러리를 HTML로 내보냅니다.

```sh
npm install cudoc-export
npx cudoc-export build docs --library .cudoc/documents --out-dir shared-html \
  --links host --host-url https://docs.example.com/project/
```

입력 인자로 수집 루트를 지정합니다. `eleventy-base-blog`는 `content`를 씁니다.

Eleventy 빌드 결과와 수집 데이터는 변경되지 않습니다. → [내보내기](./export.ko.md)

같은 명령에 `--format pdf --format docx --granularity volume`을 추가하면 문서를 PDF 파일 하나와 Word 파일 하나로 묶습니다. 각 파일에는 표지와 목차가 포함되어 사이트와 함께 전달할 수 있습니다. PDF는 `npx cudoc-export install-browser`도 한 번 실행해야 합니다. → [기존 사이트와 함께 생성](./export.ko.md#기존-사이트와-함께-생성)

---

## 이제 쓸 수 있는 것

아래 표에서 문법 행은 4단계 뒤에, 임베드 행은 7단계 뒤에 동작합니다.

| 기능                | 예시                             | 자세히                                          |
| ------------------- | -------------------------------- | ----------------------------------------------- |
| 명시적 제목 앵커    | `## 한도 (#limits)`              | [문법](./syntax.ko.md#앵커와-배지)              |
| 네이티브 제목 앵커  | `## 한도 {#limits}`              | [문법](./syntax.ko.md#앵커와-배지)              |
| 제목 배지           | `## 한도 (#limits) (@New)`       | [문법](./syntax.ko.md#앵커와-배지)              |
| 제목이 있는 콜아웃  | `> [!NOTE] 시작하기 전에`        | [문법](./syntax.ko.md#콜아웃)                   |
| 네이티브 컨테이너   | `::: warning 제목`               | [문법](./syntax.ko.md#콜아웃)                   |
| 표 셀 안 중첩 목록  | `- 계정<br />-- 이메일 인증`     | [문법](./syntax.ko.md#표-셀-내부-목록)          |
| 표 셀 병합          | 셀에 `^^`나 `>>`만 쓰기          | [문법](./syntax.ko.md#표-셀-병합)               |
| 코드 제목과 강조 줄 | ` ```js title="retry.js" {2} `   | [문법](./syntax.ko.md#코드-블록-제목과-강조-줄) |
| 탭                  | `> [!TAB] npm`                   | [문법](./syntax.ko.md#탭)                       |
| 변수                | `(=version)`                     | [문법](./syntax.ko.md#변수)                     |
| 문서 전체 임베드    | `sources: [reference.md]`        | [임베드](./embedding.ko.md#섹션-가져오기)       |
| 한 절 임베드        | `sources: [reference.md#limits]` | [임베드](./embedding.ko.md#섹션-가져오기)       |
| 제목 요약 표        | `select: { depth: 2 }`           | [임베드](./embedding.ko.md#제목-요약-표-만들기) |
| 문서 트리           | `render: { type: tree }`         | [임베드](./embedding.ko.md#문서-트리-그리기)    |
| 사본의 문구 치환    | `replace: [{ find, replace }]`   | [임베드](./embedding.ko.md#찾기와-바꾸기)       |

`details` 컨테이너는 펼침 동작을 그대로 유지합니다.

## Eleventy에서 알아 둘 점

**경로가 디렉터리 URL입니다.** 수집기는 Eleventy의 기본값에 맞춰 `routeSuffix: "/"`를 쓰므로 `reference.md`는 `/reference/`로, 폴더와 이름이 같은 `api/api.md`는 `/api/`로 수집됩니다. `permalink`나 출력 확장자를 바꾸면 수집 경로도 바꿔야 합니다. `pathPrefix`도 마찬가지이지만, Eleventy의 `HtmlBasePlugin`을 추가했다면 바꾸지 않습니다. 이 플러그인이 임베드가 그리는 링크를 포함해 빌드된 페이지의 모든 루트 기준 주소 앞에 접두사를 붙이기 때문입니다.

**`.md` 파일로 거는 링크에는 플러그인이 필요합니다.** Eleventy는 링크 주소를 쓴 그대로 두므로 `[Limits](reference.md#limits)`는 사이트가 제공하지 않는 파일을 가리킵니다. `eleventy-base-blog`가 추가하는 Eleventy의 `InputPathToUrlTransformPlugin`은 이런 링크를 페이지 URL로 바꿉니다. 이 플러그인이 없으면 문서와 `linkReferences` 모두 `/reference/#limits`처럼 페이지 URL로 링크합니다. 임베드가 그리는 링크는 이미 수집된 경로를 씁니다.

**제목 앵커는 하나만 둡니다.** `eleventy-base-blog`의 `<heading-anchors>` 요소처럼 제목 앵커를 직접 추가하는 레이아웃은 2단계의 퍼머링크 옆에 링크를 하나 더 붙입니다. 그 요소를 레이아웃에서 빼고, cudoc이 읽는 `markdown-it-anchor`를 남깁니다.

**gitignore된 입력.** Eleventy는 기본 설정에서 gitignore된 파일을 건너뜁니다. 이 저장소 예제의 동기화된 픽스처처럼 문서가 gitignore 대상이라면 `eleventyConfig.setUseGitIgnore(false)`를 추가합니다.

**Markdown만 다룹니다.** `.md`를 작성합니다. React `.mdx`는 처리되지 않습니다. → [`.md`와 `.mdx` 선택](./README.ko.md#md와-mdx-선택)

**frontmatter는 YAML이나 JSON으로 작성합니다.** 수집기는 Eleventy의 기본 frontmatter 옵션과 같은 방식으로 frontmatter를 분리합니다. 기본 형식인 YAML과 `---json`을 읽습니다. JavaScript frontmatter(`---js`)는 코드를 실행해야 하므로 수집기가 파일 경로를 알리고 실패합니다. 그런 페이지의 frontmatter는 YAML로 작성합니다.

`setFrontMatterParsingOptions`는 기본값으로 둡니다. 요약(excerpt)이나 다른 구분자를 지정하면 Eleventy가 렌더링하는 본문이 바뀌어 수집 결과와 일치하지 않습니다. 다른 기본 언어를 지정하면 언어를 표기하지 않은 frontmatter를 Eleventy는 지정한 언어로 읽지만 수집기는 YAML로 읽습니다. → [markdown-it 내부 동작](./api-reference/adapters.ko.md#markdown-it)

**사이트 플러그인의 렌더링은 그대로 유지됩니다.** 코드 블록은 사이트가 등록한 fence 렌더러를 거칩니다. 사이트 자체의 `::: demo`처럼 이름이 콜아웃 타입이 아닌 `markdown-it-container`는 그 플러그인이 렌더링하는 대로 열리고 닫힙니다. 그 안의 내용은 cudoc이 페이지의 나머지와 똑같이 읽으므로 안에 둔 제목 앵커와 임베드도 동작합니다. cudoc은 자신이 정규화하는 부분만 바꿉니다.

**목차와 임베드된 제목.** Eleventy에는 자체 목차가 없습니다. markdown-it 플러그인으로 만드는 목차는 토큰을 읽으므로 페이지 자신의 제목만 나열합니다. Eleventy transform처럼 렌더링된 HTML로 만드는 목차에는 임베드로 들어온 제목도 나열합니다.

**빌드 중 경고.** 등록하지 않은 콜아웃 타입이나 id가 같은 두 제목 같은 진단은 Eleventy가 페이지를 렌더링할 때 페이지와 줄을 알리는 경고로 출력됩니다. 렌더러가 수집한 라이브러리를 가지고 있으면 줄은 파일 첫 줄부터, 그렇지 않으면 frontmatter 다음 줄부터 셉니다. 직접 처리하려면 렌더러 옵션에 `onDiagnostic(diagnostic, documentId)`를 넘깁니다. → [markdown-it 내부 동작](./api-reference/adapters.ko.md#markdown-it)

**VitePress와 공유합니다.** 이 어댑터와 [VitePress 어댑터](./vitepress.ko.md)는 모두 `cudoc-markdown-it` 위에 있습니다. 두 호스트가 같은 코드로 실제 네이티브 토큰 스트림을 변환하므로 제목과 목차 연동이 동일하게 동작합니다.

## 다음으로

이어서 읽을 문서는 임베드 가이드, markdown-it 내부 동작, 실행 가능한 예제입니다.

- [문서 임베드](./embedding.ko.md): 선택, 다중 소스, 갱신 규칙
- [markdown-it 내부 동작](./api-reference/adapters.ko.md#markdown-it): 토큰 변환과 호스트 정의
- [실행 가능한 예제](../examples/eleventy/eleventy.config.mjs): 동작하는 사이트
