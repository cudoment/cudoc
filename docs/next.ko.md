# Next.js

[English](./next.md) | **한국어** | [전체 가이드](./README.ko.md)

Next.js App Router 사이트에 cudoc을 설정합니다. Markdown 문법 확장을 먼저 켜고, 그다음 문서 임베드를 더하며, 마지막의 HTML 내보내기는 선택 사항입니다.

**먼저 보기:** [Next.js 데모](https://cudoment.github.io/cudoc/demos/next/)는 `create-next-app` 스타터에 이 가이드의 설정을 더해 Next.js 16.4.6으로 빌드한 사이트이며, [소스](../demos/next/next.config.ts)도 함께 볼 수 있습니다. → [호스트별 데모](./README.ko.md#호스트별-데모)

단계는 순서대로 따릅니다. 1–4단계는 Markdown 문법 확장을 켜고, 5–6단계는 한 문서가 다른 문서를 재사용하게 하는 문서 임베드를 더하며, 7단계와 8단계는 선택 사항입니다.

이 가이드는 이미 App Router를 쓰는 애플리케이션을 전제로 합니다. `@next/mdx` 버전은 Next.js 버전에 맞춥니다.

`@next/mdx`는 로더이지 형식 제한이 아닙니다. 아래 설정은 `.md`와 `.mdx`를 함께 컴파일하며, `.md`만 쓰는 구성도 그대로 지원합니다. → [`.md`와 `.mdx` 선택](./README.ko.md#md와-mdx-선택)

## `cudoc init`으로 설정하기

사이트 폴더에서 `npx @cudoment/cudoc init`을 실행해 스타터를 설정합니다. `dev`와 `build` 값 전체가 기록한 Next.js 스타터 값과 같으면 갱신합니다. `cudoc.config.mjs`가 없으면 쓰고, 설치 명령과 합칠 Next.js 설정을 출력합니다. 경로를 정할 수 있으면 예시 페이지를 출력합니다.

`create-next-app` 16.4.6의 기본 App Router 스타터를 쓰면 병합할 `next.config.ts`를 출력합니다. 이 병합본은 스타터의 두 캐시 옵션과 Tailwind 규칙을 유지합니다. `next.config.mts`처럼 기록하지 않은 파일 이름을 쓰면 수동 설정을 안내합니다.

`next`에 정확한 버전이나 `^` 또는 `~`가 붙은 세 자리 버전을 쓰면 init이 스타터 스크립트를 갱신할 수 있습니다. 그 밖의 표기에서는 두 스크립트를 유지하고 Next.js 15와 16용 예를 출력합니다.

설정 계획은 `--dry-run`으로 확인합니다. Init이 예시나 에이전트 지침을 직접 추가하라고 안내하면 출력한 배치 절차를 따릅니다. → [자동 쓰기 조건](./api-reference/node.ko.md#cli)

자동 배치에서 init은 `/cudoc-example`에 `docs/cudoc-example/index.md`를 가져오는 App Router 페이지의 코드를 출력합니다.

### 첫 임베드 확인

출력한 설정을 적용하고 init이 예시 페이지 코드를 출력하면 추가합니다. Init이 예시 주소를 안내하면 `npm run dev`를 실행합니다. `/cudoc-example`을 엽니다.

Init이 예시 문장을 인용하면 `docs/cudoc-example/reference.md`의 `Limits` 절을 고칩니다. 같은 페이지에서 변경 내용을 확인합니다.

예시 주소가 나오지 않으면 아래 절차에 따라 사이트 문서에서 임베드를 확인합니다.

## 1단계 — 설치

cudoc, remark 어댑터, `remark-gfm`, `@next/mdx`, 그리고 `@next/mdx`에 필요한 패키지 두 개를 설치합니다.

```sh
npm install @cudoment/cudoc cudoc-remark remark-gfm @next/mdx @mdx-js/loader @mdx-js/react
```

## 2단계 — remark 플러그인 등록

`next.config.mjs`에 아래를 병합하고, 사이트의 다른 설정은 그대로 둡니다.

```js
// next.config.mjs
import createMDX from "@next/mdx"

const withMDX = createMDX({
  extension: /\.mdx?$/,
  options: {
    format: "detect",
    remarkPlugins: [
      ["remark-gfm"],
      ["cudoc-remark", { host: "next", syntax: {} }],
    ],
  },
})

export default withMDX({
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
})
```

**플러그인 이름은 문자열로, 옵션은 JSON으로 직렬화할 수 있게 유지해야 합니다.** Turbopack이 워커 경계를 넘겨 전달하기 때문에 함수 참조는 살아남지 못합니다. 이 형태는 webpack에서도 그대로 동작합니다.

## 3단계 — `mdx-components.jsx` 준비

Next.js가 이 파일을 요구합니다. 이미 있으면 기존 매핑을 그대로 두고 아무것도 더하지 않습니다.

```jsx
// mdx-components.jsx
export function useMDXComponents(components) {
  return { ...components }
}
```

cudoc의 앵커, 배지, 표 컴포넌트를 등록할 필요는 없습니다.

## 4단계 — 스타일시트 가져오기

스타일시트는 루트 레이아웃에서 한 번만 가져옵니다.

```js
// app/layout.jsx — add at the top
import "@cudoment/cudoc/styles.css"
```

문서는 `docs/` 아래에 작성하고 기존 MDX 라우팅으로 렌더링합니다. 예를 들어 `app/guide/page.jsx`가 `../../docs/guide.md`를 가져오는 식입니다.

**문법 확장만 필요하면 여기서 멈추어도 됩니다.** 앱을 실행하면 [Markdown 문법](./syntax.ko.md)의 기능들이 동작합니다. 문서 임베드가 필요하면 계속 진행합니다.

## 5단계 — 임베드 플러그인과 라이브러리 로더 추가

임베드 플러그인은 같은 `remarkPlugins` 배열에서 `cudoc-remark` 뒤에 붙이고, 통과형 로더는 두 번들러 모두에 같은 파일을 대상으로 등록합니다. 둘을 모두 넣은 `next.config.mjs`는 다음과 같으며, 사이트의 다른 설정은 그대로 둡니다.

```js
// next.config.mjs
import createMDX from "@next/mdx"
import { libraryLoader } from "cudoc-remark/loader"

const withMDX = createMDX({
  extension: /\.mdx?$/,
  options: {
    format: "detect",
    remarkPlugins: [
      ["remark-gfm"],
      ["cudoc-remark", { host: "next", syntax: {} }],
      [
        "cudoc-remark/embed",
        { sourceRoot: "docs", outDir: ".cudoc/documents" },
      ],
    ],
  },
})

const library = libraryLoader(".cudoc/documents")

export default withMDX({
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  webpack(config) {
    config.module.rules.push({ test: /\.mdx?$/, use: [library] })
    return config
  },
  turbopack: { rules: { "*.{md,mdx}": { loaders: [library] } } },
})
```

수집에 `roots`를 썼다면 임베드 플러그인에도 `sourceRoot` 대신 같은 목록을 넘겨야 파일이 수집 당시의 ID로 이어집니다.

임베드 플러그인은 각 임베드의 준비된 내용을 페이지가 컴파일될 때 접합하므로, 임베드된 절 안의 컴포넌트도 다른 컴포넌트와 같이 `mdx-components.jsx`를 거쳐 렌더링됩니다. 그만큼 컴파일된 페이지가 `.cudoc/documents/embeds.json`에 의존하게 되는데, 번들러는 그것을 볼 수 없습니다.

로더는 번들러가 그 의존성을 보게 합니다. 파일은 그대로 두고, 번들러가 컴파일하는 내용에 라이브러리 해시를 담은 보이지 않는 참조 정의 한 줄을 더합니다. 그래서 라이브러리가 바뀌면 페이지가 바뀐 것으로 개발 서버와 두 번들러의 빌드 캐시가 인식하고, `cudoc collect`가 이미 컴파일된 페이지에도 닿습니다. → [준비된 임베드 접합](./api-reference/adapters.ko.md#준비된-임베드-접합)

## 6단계 — 빌드 전마다 수집 실행

수집 설정 파일을 만듭니다. `host: "next"`를 지정하면 수집이 `cudoc-remark`가 컴파일하는 방식 그대로 문서를 읽으며, `syntax`는 `next.config.mjs`의 옵션과 같게 유지해야 합니다. `check.assetDirs`는 `/img/logo.png` 같은 루트 기준 이미지가 어디에 있는지 `cudoc check`에 알려 줍니다.

```js
// cudoc.config.mjs
export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  host: "next",
  syntax: {},
  check: { assetDirs: ["public"] },
}
```

그다음 `package.json`에 스크립트를 추가합니다.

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

수집은 Next.js보다 먼저 돌아야 합니다. `cudoc dev`는 먼저 수집하고, 성공하면 `next dev`를 시작한 뒤 `docs/` 아래가 바뀔 때마다 다시 수집합니다. 앞 단계의 로더 규칙이 그 결과를 개발 서버가 이미 컴파일한 페이지에도 전달합니다. 첫 수집이 실패하면 `next dev`를 시작하지 않으며, 이후의 실패는 마지막 성공 라이브러리를 그대로 둡니다. → [수집 설정](./embedding.ko.md#문서-수집-설정), [CLI](./api-reference/node.ko.md#cli)

임베드 플러그인은 런타임 컴포넌트를 생성하지 않으며, 작성자가 Markdown에 import를 쓸 일은 없습니다. 7단계의 그림만 import를 더하며, 그 import는 플러그인이 씁니다.

**수집된 경로는 App Router 경로에 맞춥니다.** `/help/guide`에서 제공되는 `guide.md`라면 `routes: { guide: "/help/guide" }`가 필요합니다. `basePath`를 쓰는 사이트는 모든 경로를 그 아래에서 제공하는데, Markdown 링크는 Next.js가 접두사를 붙이지 않는 평범한 `<a>`로 렌더링됩니다. 그래서 [예제](../examples/next-mdx/mdx-components.jsx)처럼 `mdx-components.jsx`에서 `a`를 접두사를 붙여 주는 `next/link`로 연결합니다.

## 7단계 — `.md` 링크와 그림을 사이트가 제공하는 주소로 바꾸기 (선택)

임베드 플러그인에 `localLinks: true`를 주면 `[Limits](reference.md#limits)`와 `![Flow](./assets/flow.png)`를 쓴 그대로 둬도 열립니다. `@next/mdx`는 두 주소를 바꾸지 않고, 사이트는 두 파일 모두 제공하지 않습니다. 옵션을 켜면 `next.config.mjs`는 다음과 같습니다.

```js
// next.config.mjs
import createMDX from "@next/mdx"
import { libraryLoader } from "cudoc-remark/loader"

const withMDX = createMDX({
  extension: /\.mdx?$/,
  options: {
    format: "detect",
    remarkPlugins: [
      ["remark-gfm"],
      ["cudoc-remark", { host: "next", syntax: {} }],
      [
        "cudoc-remark/embed",
        { sourceRoot: "docs", outDir: ".cudoc/documents", localLinks: true },
      ],
    ],
  },
})

const library = libraryLoader(".cudoc/documents")

export default withMDX({
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  webpack(config) {
    config.module.rules.push({ test: /\.mdx?$/, use: [library] })
    return config
  },
  turbopack: { rules: { "*.{md,mdx}": { loaders: [library] } } },
})
```

수집한 문서로 거는 상대 링크는 라이브러리에 있는 그 문서의 경로(여기서는 `/reference#limits`)가 되며, 쿼리와 프래그먼트는 그대로 남습니다. 상대 경로 그림은 import가 되고, Turbopack과 webpack 모두 이를 `/_next/static/media/` 아래에서 제공합니다. 임베드로 들어온 링크는 이미 경로를 담고 있어 그림만 바뀝니다. → [준비된 임베드 접합](./api-reference/adapters.ko.md#준비된-임베드-접합)

## 8단계 — HTML, PDF, Word로도 내보내기 (선택)

방금 수집한 라이브러리를 재사용해 전달용 HTML 묶음을 만듭니다.

```sh
npm install cudoc-export
npx cudoc-export build docs --library .cudoc/documents --out-dir shared-html \
  --links host --host-url https://docs.example.com/project/ --asset-dir public
```

Next.js 빌드 결과와 수집 데이터는 변경되지 않습니다. → [내보내기](./export.ko.md)

같은 명령에 `--format pdf --format docx --granularity volume`을 더하면, 사이트와 함께 넘길 수 있도록 이 문서들을 표지와 목차가 있는 PDF 파일 하나와 Word 파일 하나로 묶습니다. PDF는 `npx cudoc-export install-browser`도 한 번 실행해야 합니다. → [기존 사이트와 함께 생성](./export.ko.md#기존-사이트와-함께-생성)

---

## 이제 쓸 수 있는 것

앞의 여덟 줄은 1–4단계가 켜는 문법 확장이고 뒤의 다섯 줄은 5–6단계가 더하는 임베드 형태이며, 각 줄은 해당 레퍼런스로 이어집니다.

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

## Next.js에서 알아 둘 점

**두 번들러 모두 지원.** 위의 문자열 지정자 형태는 Turbopack과 webpack 양쪽에서 빌드됩니다. [실행 가능한 예제](../examples/README.md)가 둘 다 검증합니다.

**`.md`와 `.mdx`의 차이.** `format: "detect"`는 `.md`를 평범한 Markdown으로 두어 `{value}`가 그대로 글자로 남게 하고, `.mdx`는 직접 만든 React 컴포넌트를 위한 MDX로 다룹니다. → [`.md`와 `.mdx` 선택](./README.ko.md#md와-mdx-선택)

**MDX 목차 (선택).** remark 옵션에 `toc: true`를 더하면 컴파일된 `.mdx` 모듈이 두 단계 개요인 `toc` 바인딩을 내보냅니다. 평범한 `.md`는 ESM export를 받지 않습니다. 개요는 임베드 플러그인이 실행되기 전에 수집되므로, 임베드로 들어온 제목은 페이지의 앵커가 되지만 개요 항목은 되지 않습니다. → [목차 레퍼런스](./api-reference/adapters.ko.md#remark)

**7단계 없이는 `.md` 파일로 거는 링크가 쓴 그대로 남습니다.** Next.js는 `app/` 아래 파일로 페이지 경로를 정하고 `@next/mdx`는 링크 주소를 바꾸지 않으므로, `[Limits](reference.md#limits)`는 사이트가 제공하지 않는 파일을 가리킵니다. `localLinks`를 켜거나(7단계), 문서와 `linkReferences` 모두 `/reference#limits`처럼 경로로 링크해야 합니다.

**직접 구성한 remark 파이프라인.** 기본 수집기는 위의 표준 cudoc/GFM 구성을 전제로 합니다. 파이프라인이 다르다면 수집과 소스 치환에 반드시 그 컴파일러를 써야 합니다. → [컴파일러 캡처](./api-reference/adapters.ko.md#컴파일러-캡처)

**구문 색과 강조 줄.** `@next/mdx`에는 구문 강조기가 없어 코드 블록이 평범한 글자로 나옵니다. `rehype-pretty-code` 같은 rehype 강조기를 remark 플러그인처럼 문자열 이름으로 `rehypePlugins`에 더합니다. cudoc은 메타에서 `title="…"`을 떼고 `{…}`는 남기며, `rehype-pretty-code`가 그 줄을 강조 줄로 표시합니다.

**`create-next-app`에서 시작하기.** 스타터의 기본값인 `src/` 아래 TypeScript와 Tailwind CSS 4에서는 위 단계에서 일곱 곳을 바꿉니다. [Next.js 데모](../demos/next/next.config.ts)가 이렇게 설정한 스타터입니다.

| 위치                     | 바꿀 점                                                                                                                                                                                                                                                                             |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `next.config.ts`         | 2, 5, 7단계의 설정을 TypeScript로 이 파일에 둡니다                                                                                                                                                                                                                                  |
| `src/mdx-components.tsx` | `src/`가 있는 프로젝트에서는 Next.js가 이 파일을 `src/`에서 읽습니다                                                                                                                                                                                                                |
| `src/app/layout.tsx`     | 4단계의 스타일시트 가져오기를 이 파일에 둡니다                                                                                                                                                                                                                                      |
| `turbopack.rules`        | Tailwind를 실행하는 스타터의 `*.css` 규칙 옆에 `*.{md,mdx}` 규칙을 더합니다. 객체를 통째로 바꾸면 모든 페이지에서 Tailwind가 빠집니다                                                                                                                                               |
| Markdown 스타일          | Tailwind의 기본 스타일이 모든 요소를 초기화해 Markdown 페이지가 평범한 글자로 나옵니다. Next.js MDX 가이드의 권장대로 `@tailwindcss/typography`의 `prose`로 감쌉니다. 이 플러그인은 보안 권고가 있는 `postcss-selector-parser` 6.0.10을 고정하므로 `overrides`로 6.1.6을 고정합니다 |
| `next build --webpack`   | 스타터는 Turbopack에만 Tailwind를 연결합니다. webpack에서는 데모의 `webpack` 함수처럼 Next.js의 CSS 규칙에 `@tailwindcss/webpack`을 더합니다                                                                                                                                        |
| `cacheComponents`        | Turbopack으로 서버용 빌드를 하면 스타터의 두 옵션을 유지합니다. 정적 내보내기(`output: "export"`)를 쓰면 `cacheComponents`와 `partialPrefetching`을 모두 끕니다                                                                                                                     |

## 다음으로

이어서 읽을 문서는 임베드 가이드, 어댑터 내부 동작, 실행 가능한 예제입니다.

- [문서 임베드](./embedding.ko.md): 선택, 다중 소스, 갱신 규칙
- [어댑터 내부 동작](./api-reference/adapters.ko.md#remark): 플러그인 순서와 진입점
- [실행 가능한 예제](../examples/README.md): 두 번들러에서의 App Router 연결
