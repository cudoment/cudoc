# Docusaurus

[English](./docusaurus.md) | **한국어** | [전체 가이드](./README.ko.md)

Docusaurus 사이트에 cudoc을 설정합니다. Markdown 문법 확장을 먼저 설정하고 문서 임베드를 추가합니다. HTML 내보내기도 선택해 설정할 수 있습니다.

**먼저 보기:** [Docusaurus 데모](https://cudoment.github.io/cudoc/demos/docusaurus/)는 공식 classic 스타터에 이 가이드의 설정을 더해 Docusaurus 3.10.2로 빌드한 사이트입니다. [소스](../demos/docusaurus/docusaurus.config.js)도 확인할 수 있습니다. → [호스트별 데모](./README.ko.md#호스트별-데모)

단계를 차례대로 따라 합니다. 1단계부터 3단계는 Markdown 문법 확장을 켜고, 4단계부터 6단계는 다른 문서의 내용을 가져오는 문서 임베드를 추가합니다. 7단계는 선택 사항입니다.

## `cudoc init`으로 설정하기

사이트 폴더에서 `npx @cudoment/cudoc init`을 실행해 스타터를 설정합니다. `start`와 `build` 값 전체가 기록한 Docusaurus 스타터 값과 같으면 갱신합니다. `cudoc.config.mjs`가 없으면 씁니다. 설치 명령과 고정 버전, 합칠 호스트 설정과 스타일시트 코드를 출력합니다.

기록한 classic 스타터 설정이나 출력한 병합본에 `future.v4` 플래그를 유지한 설정이면 init이 수집 템플릿의 MDX 1 호환을 끕니다. 호환 설정을 확인할 수 없으면 호스트 설정은 그대로 두고 사이트에 맞게 수집 설정을 조정하라고 안내합니다.

설정 계획은 `--dry-run`으로 확인합니다. Init이 예시나 에이전트 지침을 직접 추가하라고 안내하면 출력한 배치 절차를 따릅니다. → [자동 쓰기 조건](./api-reference/node.ko.md#cli)

### 첫 임베드 확인

출력한 설정을 적용합니다. Init이 예시 주소를 안내하면 `npm run start`를 실행합니다. `/docs/cudoc-example/`을 엽니다.

Init이 예시 문장을 인용하면 `docs/cudoc-example/reference.md`의 `Limits` 절을 고칩니다. 같은 페이지에서 변경 내용을 확인합니다.

예시 주소가 나오지 않으면 아래 절차에 따라 사이트 문서에서 임베드를 확인합니다.

## 1단계. 설치

<a id="1단계--설치"></a>cudoc, remark 어댑터, Docusaurus 어댑터를 설치합니다.

```sh
npm install @cudoment/cudoc cudoc-remark cudoc-docusaurus
```

Docusaurus 3.10은 `npm audit`이 보안 권고를 보고하는 패키지 네 개에 의존하며, Docusaurus가 선언한 버전 범위로는 npm이 수정판을 고를 수 없습니다.

| 패키지                      | Docusaurus 3.10이 쓰는 곳   |
| --------------------------- | --------------------------- |
| `serialize-javascript` 6    | webpack 플러그인            |
| `uuid` 8                    | 개발 서버                   |
| `postcss-selector-parser` 6 | CSS 압축기                  |
| `tinypool` 1                | 작업자 스레드의 페이지 빌드 |

[예제 사이트](../examples/docusaurus/package.json)는 수정판을 고정한 상태로 빌드와 개발 서버 실행을 확인했으므로, 같은 `overrides`를 `package.json`에 기존 항목과 함께 추가하고 다시 설치합니다.

```json
{
  "overrides": {
    "postcss-selector-parser": "7.1.8",
    "serialize-javascript": "7.1.3",
    "tinypool": "2.2.0",
    "uuid": "11.1.1"
  }
}
```

```sh
npm install
```

Docusaurus 릴리스가 수정판에 직접 의존하게 되면 해당 항목을 지웁니다. 항목이 아직 필요한지는 `npm audit`으로 확인할 수 있습니다.

`npm audit`은 개발 서버가 `sockjs`를 거쳐 쓰는 `websocket-driver`의 권고를 계속 보고하며, 수정판을 받아들이는 `sockjs` 릴리스는 없습니다. 이 코드는 `docusaurus start`만 실행하고, 빌드와 빌드한 사이트는 실행하지 않습니다. → [예제가 남겨 둔 권고](../examples/README.md)

## 2단계. remark 플러그인 등록

<a id="2단계--remark-플러그인-등록"></a>페이지 내용을 바꾸는 옵션은 `cudoc.config.mjs`에 둡니다. 사이트, 수집기, `cudoc check`, 편집기가 모두 이 파일을 읽습니다.

```js
// cudoc.config.mjs
export const documentOptions = { syntax: {} }
```

`docusaurus.config.mjs`에 아래를 병합하고, 사이트의 다른 설정은 그대로 둡니다.

```js
// docusaurus.config.mjs
import { cudocParseFrontMatter, cudocRemarkPlugins } from "cudoc-docusaurus"
import { documentOptions } from "./cudoc.config.mjs"

export default {
  // Your site's own settings stay as they are.
  title: "My docs",
  url: "https://docs.example.com",
  baseUrl: "/",
  markdown: {
    format: "detect",
    parseFrontMatter: cudocParseFrontMatter(documentOptions),
  },
  presets: [
    [
      "classic",
      {
        docs: {
          path: "docs",
          routeBasePath: "docs",
          beforeDefaultRemarkPlugins: cudocRemarkPlugins(documentOptions),
        },
        theme: { customCss: "./src/css/custom.css" },
      },
    ],
  ],
}
```

`remarkPlugins`가 아니라 반드시 `beforeDefaultRemarkPlugins`여야 합니다. cudoc이 제목 앵커를 배정하고 나면 Docusaurus가 그 뒤에 자체 제목 id와 목차를 만들므로, cudoc을 나중에 실행하면 둘이 서로 어긋난 채로 남습니다.

`parseFrontMatter`는 cudoc의 제목 표식을 뺀 페이지 글을 Docusaurus에 넘깁니다. Docusaurus는 페이지 제목과 설명을 파일에서 직접 읽으므로, 이 훅이 없으면 `# Features (#features)`의 페이지 제목이 "Features (#features)"가 됩니다. → [Docusaurus와 Nextra](./api-reference/adapters.ko.md#docusaurus와-nextra)

## 3단계. 스타일시트 가져오기

<a id="3단계--스타일시트-가져오기"></a>스타일시트는 사용자 정의 CSS의 맨 위에서 한 번만 가져옵니다.

```css
/* src/css/custom.css — add at the top */
@import "@cudoment/cudoc/styles.css";
```

콜아웃, 배지, 코드 제목, 탭, 표 주석, 문서 트리에 스타일을 입힙니다. 자체 텍스트 색상을 지정하지 않으므로 사이트의 라이트/다크 테마를 그대로 따릅니다.

**문법 확장만 필요하면 여기서 멈추어도 됩니다.** 사이트를 실행하면 [Markdown 문법](./syntax.ko.md)의 기능들이 동작합니다. 문서 임베드가 필요하면 다음 단계를 따릅니다.

## 4단계. 임베드 플러그인과 라이브러리 로더 추가

<a id="4단계--임베드-플러그인과-라이브러리-로더-추가"></a>임베드 플러그인은 같은 `docs` 옵션의 `remarkPlugins`에 넣어 Docusaurus 자체 처리 뒤에 실행되게 합니다. 로더는 사이트에 직접 만드는 작은 플러그인에 넣습니다. 둘을 모두 넣은 설정은 다음과 같으며, 사이트의 다른 설정은 그대로 둡니다.

```js
// docusaurus.config.mjs
import path from "node:path"
import { cudocParseFrontMatter, cudocRemarkPlugins } from "cudoc-docusaurus"
import embed from "cudoc-remark/embed"
import { libraryLoader } from "cudoc-remark/loader"
import { documentOptions } from "./cudoc.config.mjs"

export default {
  // Your site's own settings stay as they are.
  title: "My docs",
  url: "https://docs.example.com",
  baseUrl: "/",
  markdown: {
    format: "detect",
    parseFrontMatter: cudocParseFrontMatter(documentOptions),
  },
  presets: [
    [
      "classic",
      {
        docs: {
          path: "docs",
          routeBasePath: "docs",
          beforeDefaultRemarkPlugins: cudocRemarkPlugins(documentOptions),
          remarkPlugins: [
            [embed, { sourceRoot: "docs", outDir: ".cudoc/documents" }],
          ],
        },
        theme: { customCss: "./src/css/custom.css" },
      },
    ],
  ],
  plugins: [
    () => ({
      name: "cudoc-library",
      configureWebpack: () => ({
        module: {
          rules: [
            {
              test: /\.mdx?$/,
              include: [path.resolve("docs")],
              use: [libraryLoader(".cudoc/documents")],
            },
          ],
        },
      }),
    }),
  ],
}
```

임베드 플러그인은 페이지를 컴파일할 때 준비된 내용을 삽입하므로 컴파일된 페이지가 `.cudoc/documents/embeds.json`에 의존합니다. 로더는 원본 파일을 바꾸지 않고 컴파일 입력에 보이지 않는 참조 정의 한 줄을 추가합니다. 재수집 결과가 개발 서버와 빌드 캐시에서 이미 컴파일한 페이지에도 반영됩니다.

규칙의 `include`에 콘텐츠 디렉터리를 꼭 적어야 합니다. Docusaurus는 `.mdx`에 맞는 모든 규칙의 `include`를 모아 대체 MDX 로더를 구성하는데, `include`가 없는 규칙이 있으면 잘못된 webpack 설정이라며 빌드가 멈춥니다. Docusaurus는 설정 파일을 CommonJS로 불러오므로 경로는 `import.meta`가 아니라 작업 디렉터리 기준으로 구합니다.

## 5단계. 수집기 추가

<a id="5단계--수집기-추가"></a>`cudoc.config.mjs`의 기본 내보내기에 수집기의 설정 전체를 둡니다. 그 컴파일러가 실제 Docusaurus MDX 프로세서를 실행해서 Docusaurus가 각 문서에 가하는 변환을 그대로 포착합니다.

```js
// cudoc.config.mjs
import path from "node:path"
import { createRequire } from "node:module"
import { cudocRemarkPlugins } from "cudoc-docusaurus"
import { createCompilerCapture } from "cudoc-remark"

/** The options docusaurus.config.mjs passes to cudocRemarkPlugins. */
export const documentOptions = { syntax: {} }

// Docusaurus's own MDX processor, the one @docusaurus/core depends on. It
// is not a public entry point, and is loaded only when collection runs.
const processor = () =>
  createRequire(
    createRequire(import.meta.url).resolve("@docusaurus/core/package.json"),
  )("@docusaurus/mdx-loader/lib/processor.js")

export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  routeBase: "/docs",
  host: "docusaurus",
  // Change it whenever these settings or the Docusaurus version change.
  compilerId: "docusaurus-v1",
  ...documentOptions,
  async compiler(source, { filePath, options }) {
    // An image named through Docusaurus's `@site` alias is recorded at the
    // address the site serves it from, which the check and the export find.
    const capture = createCompilerCapture({ aliases: { "@site/static/": "/" } })
    const compile = await processor().createProcessorUncached({
      format: options.format,
      options: {
        siteDir: process.cwd(),
        // The site's `staticDirectories`, where `/img/…` images resolve.
        staticDirs: [path.resolve("static")],
        admonitions: true,
        removeContentTitle: false,
        // The `markdown` settings of docusaurus.config.mjs, with Docusaurus's
        // defaults for anything the site does not set.
        markdownConfig: {
          anchors: { maintainCase: false },
          hooks: {
            onBrokenMarkdownLinks: "warn",
            onBrokenMarkdownImages: "throw",
          },
          mdx1Compat: { comments: true, admonitions: true, headingIds: true },
          emoji: true,
          mermaid: false,
        },
        beforeDefaultRemarkPlugins: [
          ...cudocRemarkPlugins(documentOptions),
          capture.remark,
        ],
        rehypePlugins: [capture.rehype],
      },
    })
    await compile.process({
      content: source,
      filePath,
      frontMatter: {},
      compilerName: "server",
    })
    return capture.read()
  },
  check: { assetDirs: ["static"] },
}
```

`sourceRoot`, `outDir`, `routeBase`는 사이트에 맞게 설정합니다. `cudoc collect --config cudoc.config.mjs`가 이 컴파일러를 실행합니다. 라이브러리와 준비된 임베드를 함께 출력하므로, 실행이 실패하면 이전 두 결과가 그대로 남습니다.

**수집과 렌더링은 같은 문법 옵션과 네이티브 Markdown 설정을 써야 합니다.** 사이트와 컴파일러가 이 모듈 하나에서 `documentOptions`를 가져오므로 문법 옵션은 구조상 일치합니다. 컴파일러의 `markdownConfig`는 사이트의 `markdown` 설정과 맞춰 둡니다. 공식 스타터의 `future: { v4: true }`는 `mdx1Compat` 옵션을 모두 끄므로, 이런 사이트에서는 세 값을 모두 `false`로 둡니다. → [컴파일러 캡처](./api-reference/adapters.ko.md#컴파일러-캡처)

정적 디렉터리는 네 곳에 적으며, 그래야 `@site/static/img/logo.png`로 쓴 이미지를 `/img/logo.png`로 검사하고 내보냅니다.

- 컴파일러의 `staticDirs`에 정적 디렉터리를 모두 적습니다.
- `aliases`에서 `@site/` 뒤에 각 디렉터리를 붙인 접두어를 Docusaurus가 그 파일을 서비스하는 주소인 `/`로 연결합니다.
- `check.assetDirs`에 각 디렉터리를 적습니다.
- 내보내기마다 `--asset-dir`에 각 디렉터리를 적습니다.

> 컴파일러는 공개 API가 아닌 Docusaurus 내부 프로세서 모듈 `@docusaurus/mdx-loader/lib/processor.js`를 읽습니다. Docusaurus를 올릴 때 다시 확인해야 하며, 검증한 버전은 [지원 버전](./README.ko.md#지원-버전)에 있습니다.

## 6단계. 빌드 전마다 수집 실행

<a id="6단계--빌드-전마다-수집-실행"></a>`package.json`에 스크립트를 추가합니다.

```json
{
  "scripts": {
    "collect": "cudoc collect --config cudoc.config.mjs",
    "check": "cudoc check --config cudoc.config.mjs",
    "start": "cudoc dev --config cudoc.config.mjs -- docusaurus start",
    "build": "npm run collect && npm run check && docusaurus build"
  }
}
```

`cudoc check`는 `collect`가 게시한 라이브러리를 읽기만 하고 수집은 하지 않으므로 `collect` 다음에 같은 설정으로 실행합니다. `cudoc lsp`와 VS Code 확장도 이 설정을 읽고, 저장할 때마다 수집합니다. → [참조 검사](./check.ko.md)

`start`는 `cudoc dev`를 실행합니다. `cudoc dev`는 수집하고, 첫 수집이 성공하면 Docusaurus를 시작하며, 바뀔 때마다 다시 수집합니다. 라이브러리 로더가 수집 결과를 개발 서버가 컴파일한 페이지에 전달하므로, 바뀐 절을 임베드한 페이지는 재시작 없이 새 내용을 보여 줍니다. → [CLI](./api-reference/node.ko.md#cli)

`cudoc check`는 깨진 링크, 앵커, 이미지, 임베드를 한 번에 전부 보고하고 종료 코드를 0이 아닌 값으로 내므로, 깨진 참조가 있으면 사이트가 생성되기 전에 빌드가 멈춥니다. → [참조 검사](./check.ko.md)

## 7단계. HTML, PDF, Word로도 내보내기 (선택)

<a id="7단계--html-pdf-word로도-내보내기-선택"></a>방금 수집한 라이브러리를 재사용해 전달용 HTML 묶음을 만듭니다.

```sh
npm install cudoc-export
npx cudoc-export build docs --library .cudoc/documents --out-dir shared-html \
  --links host --host-url https://docs.example.com/project/ --asset-dir static
```

Docusaurus 빌드 결과와 수집 데이터는 변경되지 않습니다. → [내보내기](./export.ko.md)

같은 명령에 `--format pdf --format docx --granularity volume`을 추가하면 문서를 PDF 파일 하나와 Word 파일 하나로 묶습니다. 각 파일에는 표지와 목차가 포함되어 사이트와 함께 전달할 수 있습니다. PDF는 `npx cudoc-export install-browser`도 한 번 실행해야 합니다. → [기존 사이트와 함께 생성](./export.ko.md#기존-사이트와-함께-생성)

---

## 이제 쓸 수 있는 것

1단계부터 3단계까지 설정한 문법 확장은 앞의 여덟 항목에서 확인합니다. 4단계부터 6단계까지 추가한 임베드 형태는 뒤의 다섯 항목에서 확인합니다. 각 항목은 해당 레퍼런스로 이어집니다.

| 기능                | 예시                             | 자세히                                          |
| ------------------- | -------------------------------- | ----------------------------------------------- |
| 명시적 제목 앵커    | `## 한도 (#limits)`              | [문법](./syntax.ko.md#앵커와-배지)              |
| 제목 배지           | `## 한도 (#limits) (@New)`       | [문법](./syntax.ko.md#앵커와-배지)              |
| 제목이 있는 콜아웃  | `> [!NOTE] 시작하기 전에`        | [문법](./syntax.ko.md#콜아웃)                   |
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

## Docusaurus에서 알아 둘 점

**네이티브 문법과 함께 쓰기.** Docusaurus의 admonition과 `{#id}` 제목 id는 그대로 동작합니다. 임베드한 사본과 HTML 출력이 같은 의미를 갖도록 cudoc이 그것들까지 정규화하게 하려면 다음과 같이 설정합니다.

```js
cudocRemarkPlugins({ syntax: { headingAnchor: "both", callout: "both" } })
```

지원하는 네이티브 형태는 [문법 가이드](./syntax.ko.md)에 정리되어 있습니다.

**네이티브 형태 두 가지는 사이트에서만 동작합니다.** Docusaurus는 `:::note 제목`과 `.mdx`의 `{#id}`를 컴파일러가 읽기 전에 바꿔 쓰고, 수집은 파일을 쓴 그대로 읽습니다. 페이지는 둘 다 제대로 그립니다. 그 절의 사본과 내보낸 파일에는 `:::note 제목`이 글자로 나오고, `.mdx`의 `{#id}` 제목은 수집을 멈춥니다. 양쪽에서 동작하는 `:::note[제목]`과 `## 한도 (#limits)`로 써야 합니다.

**제목 id는 쓴 그대로 유지됩니다.** 어댑터는 Docusaurus의 slugger가 바꿀 제목 id를 제목 끝의 `{#id}`로 Docusaurus에 넘기고, Docusaurus는 이 값을 다시 slug로 바꾸지 않고 그대로 쓰므로, `## 버전 (#v1.2)`은 페이지에서도 목차에서도 `v1.2`로 남습니다. 그 밖의 id는 제목에 그대로 두며, slugger는 이 id를 바꾸지 않고, 뒤에 오는 제목의 글자가 같은 값으로 slug되면 번호를 붙여 구분합니다.

순서가 반대이면 호스트마다 달라집니다. 앞선 제목의 글자가 이미 만든 id를 뒤에서 명시하면(`## Setup` 다음 `## Intro (#setup)`) 여기와 Nextra에서는 명시한 쪽이 `setup-1`이 되지만, VitePress, Eleventy, 독립 내보내기는 명시한 id에 `setup`을 남기고 앞의 제목에 번호를 붙입니다. 명시한 id를 가진 제목을 앞에 쓰거나, 다른 제목에도 id를 직접 지정합니다.

페이지의 `#` 제목은 항상 id를 제목에 둡니다. Docusaurus가 `{#id}`를 떼어 내기 전에 그 글자에서 페이지 제목을 읽기 때문입니다. 그 제목에는 slug 형태의 id를 써야 하며, `(#v1.0)` 같은 id는 거기서 `v10`이 됩니다. Docusaurus 테마는 `#` 제목을 id 없이 그리므로, 그 id 대신 페이지 자체로 링크해야 합니다.

임베드로 들어온 제목은 페이지의 앵커가 되지만 목차 항목은 되지 않습니다. Docusaurus가 임베드 플러그인이 실행되기 전에 목차를 만들기 때문입니다.

**형식 자동 판별.** `markdown: { format: "detect" }`는 `.md`를 평범한 Markdown으로 두어 `{value}`가 그대로 글자로 남게 하고, `.mdx`는 MDX로 다룹니다. 직접 만든 React 컴포넌트는 `.mdx`에 작성합니다. → [`.md`와 `.mdx` 선택](./README.ko.md#md와-mdx-선택)

Docusaurus 기본값 `format: "mdx"`를 그대로 쓰는 사이트는 `.md`도 MDX로 컴파일합니다. `cudoc.config.mjs`에 `markdownFormat: "mdx"`를 지정하면 수집도 `.md`를 MDX로 컴파일하고 검사도 그렇게 읽습니다. → [수집](./api-reference/node.ko.md#수집)

**테마 플러그인 불필요.** 이 구성에는 cudoc 테마 플러그인도, 컴포넌트 등록도 필요 없습니다. 작성자는 Markdown만 씁니다.

**커스텀 슬러그.** 문서 id와 URL이 다르면 수집기에 `routes`를 넘기고, 컴파일에 영향을 주는 설정을 바꾸면 `compilerId`를 올립니다. Docusaurus의 기본 동작으로 달라지는 파일 이름은 셋입니다. `01-intro.md`는 `/docs/intro`로, `api/README.md`와 `api/api.md`는 `/docs/api/`로 제공됩니다. `routes`를 주지 않으면 임베드한 사본의 링크가 사이트에 없는 주소를 가리키고, 빌드가 깨진 링크로 알립니다.

## 다음으로

이어서 읽을 문서는 임베드 가이드, 어댑터 내부 동작, 실행 가능한 예제입니다.

- [문서 임베드](./embedding.ko.md): 선택, 다중 소스, 갱신 규칙
- [어댑터 내부 동작](./api-reference/adapters.ko.md#docusaurus와-nextra): 순서, 캡처, 어댑터가 설정하는 값
- [실행 가능한 예제](../examples/docusaurus/docusaurus.config.mjs): 동작하는 사이트
