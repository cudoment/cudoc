# Nextra

[English](./nextra.md) | **한국어** | [전체 가이드](./README.ko.md)

Nextra 사이트에 cudoc을 설정합니다. Markdown 문법 확장을 먼저 설정하고 문서 임베드를 추가합니다. HTML 내보내기도 선택해 설정할 수 있습니다.

**먼저 보기:** [Nextra 데모](https://cudoment.github.io/cudoc/demos/nextra/)는 공식 docs 스타터에 이 가이드의 설정을 더해 Nextra 4.6.0으로 빌드한 사이트입니다. [소스](../demos/nextra/next.config.mjs)도 확인할 수 있습니다. → [호스트별 데모](./README.ko.md#호스트별-데모)

단계를 차례대로 따라 합니다. 1단계부터 3단계는 Markdown 문법 확장을 켜고, 4단계부터 6단계는 다른 문서의 내용을 가져오는 문서 임베드를 추가합니다. 7단계는 선택 사항입니다.

## `cudoc init`으로 설정하기

사이트 폴더에서 `npx @cudoment/cudoc init`을 실행해 스타터를 설정합니다. `dev`와 `build` 값 전체가 기록한 Nextra 스타터 값과 같으면 갱신합니다. `cudoc.config.mjs`가 없으면 씁니다. 설치 명령과 고정 버전, 합칠 호스트 설정과 레이아웃 코드를 출력합니다.

`next`에 정확한 버전이나 `^` 또는 `~`가 붙은 세 자리 버전을 쓰면 init이 번들러 명령을 선택합니다. 그 밖의 표기에서는 두 스크립트를 유지하고 Next.js 15와 16용 명령을 출력합니다. Nextra를 Next.js 16에서 실행할 때는 두 명령에 `--webpack`을 붙입니다.

설정 계획은 `--dry-run`으로 확인합니다. Init이 예시나 에이전트 지침을 직접 추가하라고 안내하면 출력한 배치 절차를 따릅니다. → [자동 쓰기 조건](./api-reference/node.ko.md#cli)

### 첫 임베드 확인

출력한 설정을 적용합니다. Init이 예시 주소를 안내하면 `npm run dev`를 실행합니다. 공식 docs 스타터에서는 `/docs/cudoc-example`을 엽니다. `content/`를 사이트 루트에서 제공하면 `/cudoc-example`을 엽니다.

Init이 예시 문장을 인용하면 `Limits` 절을 고칩니다. 공식 스타터에서는 `src/content/cudoc-example/reference.md`를, 사이트 루트에 연결한 구성에서는 `content/cudoc-example/reference.md`를 편집합니다. 같은 페이지에서 변경 내용을 확인합니다.

예시 주소가 나오지 않으면 아래 절차에 따라 사이트 문서에서 임베드를 확인합니다.

## 1단계. 설치

<a id="1단계--설치"></a>cudoc, remark 어댑터, Nextra 어댑터를 설치합니다. 두 번째 줄은 `package.json`에 TypeScript가 없거나 TypeScript 7을 지정한 사이트에서 실행합니다.

```sh
npm install @cudoment/cudoc cudoc-remark cudoc-nextra
npm install --save-dev typescript@6
```

Nextra 4.6은 TypeScript 7로 빌드하지 못하며, cudoc 사용 여부와는 관계없습니다. 사이트가 TypeScript를 지정하지 않으면 npm이 Nextra의 `twoslash` 의존성의 피어로 TypeScript 7을 설치합니다([shuding/nextra#5046](https://github.com/shuding/nextra/issues/5046)). TypeScript 7로 빌드하는 Nextra 릴리스가 나오면 이 고정을 지웁니다.

cudoc이 검증했고 설치한 그대로 빌드되는 Nextra 4.6.0을 유지합니다. `npm ls nextra`가 4.6.1을 보여 주면 `npm install --save-exact nextra@4.6.0 nextra-theme-docs@4.6.0`을 실행합니다. 지금 npm이 설치하는 Nextra 4.6.1은 자체 범위로 설치되는 zod 4.4 이상과 함께 쓰면 cudoc 사용 여부와 관계없이 페이지를 하나도 빌드하지 못합니다([shuding/nextra#4989](https://github.com/shuding/nextra/issues/4989)). → [지원 버전](./README.ko.md#지원-버전)

아래 `overrides`에 `"zod": "4.3.6"`을 추가해도 4.6.1이 빌드됩니다. 두 방법 모두 [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)(high, 지나치게 큰 입력이 메모리를 고갈시킴)를 고친 zod 4.6.6보다 오래된 zod를 쓰며, 4.6.1은 zod 4.6.6과 함께 빌드되지 않습니다. `npm audit`는 이 권고를 4.3.6 고정에서만 보고하고, Nextra 4.6.0이 담은 zod 4.0 베타에서는 보고하지 않습니다.

보안 권고 두 건의 수정판을 `overrides`로 고정합니다. Next.js 15는 `postcss` 8.4.31을, Nextra의 수식 지원은 `@xmldom/xmldom` 0.9.10을 정확한 버전으로 고정하는데, `npm audit`은 두 패키지 모두에 보안 권고를 보고하지만 이렇게 고정되어 있으면 npm이 수정판을 고를 수 없습니다. [예제 사이트](../examples/nextra/package.json)는 수정판을 고정한 상태로 빌드를 확인했으므로, 같은 `overrides`를 `package.json`에 기존 항목과 함께 추가하고 다시 설치합니다.

```json
{
  "overrides": {
    "@xmldom/xmldom": "0.9.12",
    "postcss": "8.5.28"
  }
}
```

```sh
npm install
```

Next.js나 Nextra 릴리스가 수정판에 직접 의존하게 되면 해당 항목을 지웁니다. 항목이 아직 필요한지는 `npm audit`으로 확인할 수 있습니다.

`npm audit`은 Nextra 4.6이 받아들이는 릴리스로는 고칠 수 없는 두 패키지의 권고를 계속 보고합니다. 수식을 끄더라도 Nextra의 수식 지원이 설치하는 KaTeX와, `ts-morph` 아래의 `minimatch`입니다. 둘 다 빌드한 사이트의 독자가 보내는 입력을 다루지 않습니다. → [예제가 남겨 둔 권고](../examples/README.md)

## 2단계. remark 플러그인 등록

<a id="2단계--remark-플러그인-등록"></a>페이지 내용을 바꾸는 옵션은 `cudoc.config.mjs`에 둡니다. 사이트, 수집기, `cudoc check`, 편집기가 모두 이 파일을 읽습니다.

```js
// cudoc.config.mjs
export const documentOptions = { syntax: {} }
```

`next.config.mjs`에 아래를 병합하고, 사이트의 다른 설정은 그대로 둡니다.

```js
// next.config.mjs
import nextra from "nextra"
import { cudocRemarkPlugins } from "cudoc-nextra"
import { documentOptions } from "./cudoc.config.mjs"

const withNextra = nextra({
  mdxOptions: {
    format: "detect",
    remarkPlugins: cudocRemarkPlugins(documentOptions),
  },
})

export default withNextra({
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
})
```

기존 Nextra 테마 설정과 MDX 컴포넌트 매핑은 그대로 둡니다. Nextra는 설정된 remark 플러그인을 자체 제목 처리보다 먼저 실행하므로, Nextra가 목차를 만들 때 cudoc의 앵커가 이미 자리를 잡고 있습니다.

사이트는 webpack으로 실행합니다. `cudocRemarkPlugins`는 Nextra에 플러그인 함수를 넘기는데 Turbopack은 이를 직렬화하지 못하기 때문입니다. Next.js 15는 기본이 webpack입니다. Next.js 16은 따로 지정하지 않으면 Turbopack으로 빌드하므로, 이 단계부터 `next dev --webpack`과 `next build --webpack`으로 실행합니다. Next.js 15는 이 옵션을 받지 않습니다.

## 3단계. 스타일시트 가져오기

<a id="3단계--스타일시트-가져오기"></a>스타일시트는 루트 레이아웃에서 한 번만 가져옵니다.

```js
// app/layout.jsx — add at the top
import "@cudoment/cudoc/styles.css"
```

cudoc 컴포넌트 매핑은 필요 없습니다.

**문법 확장만 필요하면 여기서 멈추어도 됩니다.** 사이트를 실행하면 [Markdown 문법](./syntax.ko.md)의 기능들이 동작합니다. 문서 임베드가 필요하면 다음 단계를 따릅니다.

## 4단계. 임베드 플러그인과 라이브러리 로더 추가

<a id="4단계--임베드-플러그인과-라이브러리-로더-추가"></a>임베드 플러그인은 어댑터가 넣는 플러그인들 뒤에 붙이고, 라이브러리 로더는 같은 파일에 등록합니다. 둘을 모두 넣은 `next.config.mjs`는 다음과 같으며, 사이트의 다른 설정은 그대로 둡니다.

```js
// next.config.mjs
import nextra from "nextra"
import { cudocRemarkPlugins } from "cudoc-nextra"
import embed from "cudoc-remark/embed"
import { libraryLoader } from "cudoc-remark/loader"
import { documentOptions } from "./cudoc.config.mjs"

const withNextra = nextra({
  mdxOptions: {
    format: "detect",
    remarkPlugins: [
      ...cudocRemarkPlugins(documentOptions),
      [embed, { sourceRoot: "content", outDir: ".cudoc/documents" }],
    ],
  },
})

export default withNextra({
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  webpack(config) {
    config.module.rules.push({
      test: /\.mdx?$/,
      use: [libraryLoader(".cudoc/documents")],
    })
    return config
  },
})
```

임베드 플러그인은 페이지를 컴파일할 때 준비된 내용을 삽입합니다. 따라서 컴파일된 페이지는 `.cudoc/documents/embeds.json`에 의존합니다. 로더는 번들러가 이미 컴파일한 페이지에 재수집 결과를 전달합니다. 로더가 없으면 재수집 결과가 그 페이지에 반영되지 않습니다.

webpack 형태만 있습니다. 위와 같이 Nextra에 플러그인 함수를 넘기면 그 로더 옵션을 Turbopack이 직렬화할 수 없으므로, 이렇게 구성한 사이트는 2단계에서 설명한 대로 webpack으로 빌드하고 서비스합니다. [Next.js 가이드](./next.ko.md#5단계-임베드-플러그인과-라이브러리-로더-추가)의 Turbopack 규칙은 여기에 해당하지 않습니다. → [준비된 임베드 접합](./api-reference/adapters.ko.md#준비된-임베드-접합)

## 5단계. 수집기 추가

<a id="5단계--수집기-추가"></a>`cudoc.config.mjs`의 기본 내보내기에 수집기의 설정 전체를 둡니다. 그 컴파일러가 네이티브 플러그인 파이프라인과 함께 `nextra/compile`을 호출해서 결과 문서를 포착합니다.

```js
// cudoc.config.mjs
import { cudocRemarkPlugins } from "cudoc-nextra"
import { createCompilerCapture } from "cudoc-remark"

/** The options next.config.mjs passes to cudocRemarkPlugins. */
export const documentOptions = { syntax: {} }

export default {
  sourceRoot: "content",
  outDir: ".cudoc/documents",
  host: "nextra",
  // Change it whenever these settings or the Nextra version change.
  compilerId: "nextra-v1",
  ...documentOptions,
  async compiler(source, { filePath, options }) {
    // Loaded only when collection runs, not when next.config.mjs reads this.
    const { compileMdx } = await import("nextra/compile")
    const capture = createCompilerCapture()
    await compileMdx(source, {
      filePath,
      codeHighlight: false,
      mdxOptions: {
        format: options.format,
        remarkPlugins: [...cudocRemarkPlugins(documentOptions), capture.remark],
        rehypePlugins: [capture.rehype],
      },
    })
    return capture.read()
  },
  check: { assetDirs: ["public"] },
}
```

`cudoc collect --config cudoc.config.mjs`가 이 컴파일러를 실행합니다. 라이브러리와 준비된 임베드를 함께 출력하므로, 실행이 실패하면 이전 두 결과가 그대로 남습니다.

**수집과 렌더링은 반드시 일치해야 합니다.** `sourceRoot`, 문법 설정, 네이티브 컴파일러 옵션, 경로를 콘텐츠 설정에 맞추고, 관련 설정이나 의존성 버전이 바뀌면 `compilerId`를 바꿉니다. 사이트와 컴파일러가 이 모듈 하나에서 `documentOptions`를 가져오므로 문법 옵션은 구조상 일치합니다.

## 6단계. 빌드 전마다 수집 실행

<a id="6단계--빌드-전마다-수집-실행"></a>`package.json`에 스크립트를 추가합니다.

```json
{
  "scripts": {
    "collect": "cudoc collect --config cudoc.config.mjs",
    "check": "cudoc check --config cudoc.config.mjs",
    "dev": "cudoc dev --config cudoc.config.mjs -- next dev",
    "build": "npm run collect && npm run check && next build"
  }
}
```

위 명령은 Next.js 15 기준입니다. Next.js 16에서는 2단계에서 설명한 대로 `--` 뒤에 `next dev --webpack`을, 빌드에는 `next build --webpack`을 씁니다.

`cudoc check`는 `collect` 다음에 같은 설정으로 실행합니다. `collect`가 게시한 라이브러리를 읽기만 하고 수집은 하지 않습니다. `cudoc lsp`와 VS Code 확장도 이 설정을 읽고, 저장할 때마다 수집합니다.

`dev`는 `cudoc dev`를 실행합니다. `cudoc dev`는 수집하고, 첫 수집이 성공하면 Next.js를 시작하며, 바뀔 때마다 다시 수집합니다. 로더 규칙이 수집 결과를 개발 서버가 이미 컴파일한 페이지에도 전달하므로, 그 페이지들은 재시작 없이 새 내용을 보여 줍니다. → [CLI](./api-reference/node.ko.md#cli)

`cudoc check`는 깨진 링크, 앵커, 이미지, 임베드를 한 번에 전부 보고하고 종료 코드를 0이 아닌 값으로 냅니다. 사이트가 생성되기 전에 빌드가 멈춥니다. → [참조 검사](./check.ko.md)

## 7단계. HTML, PDF, Word로도 내보내기 (선택)

<a id="7단계--html-pdf-word로도-내보내기-선택"></a>`cudoc-export`를 설치하고 수집된 라이브러리를 HTML로 내보냅니다.

```sh
npm install cudoc-export
npx cudoc-export build content --library .cudoc/documents --out-dir shared-html \
  --links host --host-url https://docs.example.com/project/ --asset-dir public
```

소스 디렉터리는 `docs`가 아니라 `content`입니다. Nextra 빌드 결과와 수집 데이터는 변경되지 않습니다. → [내보내기](./export.ko.md)

같은 명령에 `--format pdf --format docx --granularity volume`을 추가하면 문서를 PDF 파일 하나와 Word 파일 하나로 묶습니다. 각 파일에는 표지와 목차가 포함되어 사이트와 함께 전달할 수 있습니다. PDF는 `npx cudoc-export install-browser`도 한 번 실행해야 합니다. → [기존 사이트와 함께 생성](./export.ko.md#기존-사이트와-함께-생성)

---

## 이제 쓸 수 있는 것

아래 표에서 문법 행은 3단계 뒤에, 임베드 행은 6단계 뒤에 동작합니다.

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

## Nextra에서 알아 둘 점

**네이티브 문법과 함께 쓰기.** Nextra의 `[#id]` 앵커와 정적 `<Callout>` 컴포넌트는 그대로 동작합니다. 임베드한 사본과 HTML 내보내기가 같은 의미를 갖도록 cudoc이 그것들까지 정규화하게 하려면 다음과 같이 설정합니다.

```js
cudocRemarkPlugins({ syntax: { headingAnchor: "both", callout: "both" } })
```

`both`를 켤 때는 수집기의 `documentOptions`도 함께 바꿔야 합니다. 지원하는 네이티브 형태는 [문법 가이드](./syntax.ko.md)에 정리되어 있습니다.

**목차는 Nextra가 계속 담당합니다.** 어댑터는 `host: "nextra"`를 설정하고, 정규화가 명시적 id를 각 제목에 붙이며, 목차는 Nextra에 맡깁니다. Nextra는 완성된 페이지로 목차를 만들므로 임베드로 들어온 제목도 목차에 들어갑니다.

**제목 id는 slug로 바뀝니다.** Nextra는 자체 `[#id]`를 포함한 모든 제목 id를 slugger에 통과시키므로, id는 이미 slug 형태일 때만 철자가 유지됩니다. `## 버전 (#v1.2)`은 `v12`로 렌더링됩니다. 앵커는 영문 소문자, 숫자, 하이픈으로 씁니다.

이 slugger는 id를 문서 순서대로 받습니다. 따라서 앞선 제목의 글자가 이미 만든 id를 뒤에서 명시하면(`## Setup` 다음 `## Intro (#setup)`) 여기와 Docusaurus에서는 명시한 쪽이 `setup-1`이 됩니다. VitePress, Eleventy, 독립 내보내기는 명시한 id에 `setup`을 남기고 앞의 제목에 번호를 붙입니다. 명시한 id를 가진 제목을 같은 id를 만들 글자의 제목보다 앞에 두면, slug 형태의 앵커는 모든 호스트에서 같게 해석됩니다.

**정적 컴포넌트는 문서 노드가 되고 동적 컴포넌트는 컴포넌트로 남습니다.** 정적 `<Callout>`은 이식 가능한 콜아웃으로 정규화되어 모든 호스트와 HTML 내보내기가 렌더링할 수 있습니다. 임베드된 절에 남은 컴포넌트는 복사본을 삽입하는 위치에서 Nextra의 컴포넌트 매핑으로 렌더링되며, HTML 내보내기에는 여전히 렌더러가 필요하고 `cudoc check`가 그 이름을 알려 줍니다.

**`.md`와 `.mdx`의 차이.** 직접 만든 React 컴포넌트는 `.mdx`에 작성합니다. `.md`는 Markdown으로 남아 `{value}`가 그대로 글자가 됩니다. → [`.md`와 `.mdx` 선택](./README.ko.md#md와-mdx-선택)

**폴더 색인 페이지의 링크.** Nextra는 `.md` 링크를 상대 주소로 두고, 브라우저는 이를 페이지 주소 기준으로 읽습니다. `/docs`에서 제공하는 `index.md` 같은 폴더 색인 페이지는 주소 끝에 빗금이 없어서, 그 페이지의 `[Errors](reference/errors.md)`는 `/reference/errors`를 엽니다. 이런 페이지는 경로로 링크하거나, [Nextra 데모](../demos/nextra/README.md)의 문서 경로처럼 상대 링크를 페이지 파일 기준으로 바꾸는 `a` 컴포넌트를 페이지에 넘깁니다.

**공식 docs 스타터에서 시작하기.** Nextra의 `examples/docs` 스타터는 페이지를 `src/content`에 두고 `/docs` 아래에서 제공하므로, 이 스타터로 만든 사이트는 위 단계에서 여섯 곳을 바꿉니다. [Nextra 데모](../demos/nextra/next.config.mjs)가 이렇게 설정한 스타터입니다.

| 위치                                          | 바꿀 점                                                                                                                                                                                                         |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cudoc.config.mjs`와 임베드 플러그인          | `sourceRoot: "src/content"`로 바꾸고, 수집기에 `routeBase: "/docs"`를 더해 임베드의 링크가 `contentDirBasePath`가 제공하는 페이지로 이어지게 합니다                                                             |
| `src/app/layout.jsx`                          | 3단계의 스타일시트 가져오기를 이 파일에 둡니다                                                                                                                                                                  |
| `package.json`                                | 스타터의 `dev` 스크립트는 `next --turbopack`을 실행해 플러그인에서 실패합니다. 6단계처럼 `next dev`로 씁니다                                                                                                    |
| `.gitignore`                                  | 수집한 라이브러리인 `.cudoc/`를 더합니다                                                                                                                                                                        |
| 스타터의 페이지                               | cudoc이 기본으로 표식을 읽으므로 `> [!NOTE]` 알림이 Nextra 자체 모양 대신 cudoc 콜아웃으로 나옵니다. `syntax: { callout: "host" }`는 이를 Nextra에 맡깁니다                                                     |
| `features/image.mdx`, `themes/docs/bleed.mdx` | 두 페이지는 `src/content` 밖의 `src/app/opengraph-image.png`를 상대 경로로 보여 주므로, `cudoc check`가 `missing-asset`을 보고하고 빌드를 멈춥니다. 그림을 `public/`에 복사하고 `/opengraph-image.png`로 씁니다 |

## 다음으로

이어서 읽을 문서는 임베드 가이드, 어댑터 내부 동작, 실행 가능한 예제입니다.

- [문서 임베드](./embedding.ko.md): 선택, 다중 소스, 갱신 규칙
- [어댑터 내부 동작](./api-reference/adapters.ko.md#docusaurus와-nextra): 순서, 캡처, 어댑터가 설정하는 값
- [실행 가능한 예제](../examples/nextra/next.config.mjs): 동작하는 사이트
