# VitePress

[English](./vitepress.md) | **한국어** | [전체 가이드](./README.ko.md)

VitePress 사이트에 cudoc을 설정합니다. Markdown 문법 확장을 먼저 설정하고 문서 임베드를 추가합니다. HTML 내보내기도 선택해 설정할 수 있습니다.

**먼저 보기:** [VitePress 데모](https://cudoment.github.io/cudoc/demos/vitepress/)는 `vitepress init` 기본 테마에 이 가이드의 설정을 더해 VitePress 1.6.4로 빌드한 사이트입니다. [소스](../demos/vitepress/docs/.vitepress/config.mjs)도 확인할 수 있습니다. → [호스트별 데모](./README.ko.md#호스트별-데모)

단계를 차례대로 따라 합니다. 1단계부터 3단계는 Markdown 문법 확장을 켜고, 4단계부터 6단계는 다른 문서의 내용을 가져오는 문서 임베드를 추가합니다. 7단계는 선택 사항입니다.

## `cudoc init`으로 설정하기

사이트 폴더에서 `npx @cudoment/cudoc init`을 실행해 스타터를 설정합니다. 기록한 VitePress 스타터에서는 빠진 `dev`와 `build`를 추가합니다. `cudoc.config.mjs`와 `markdown.mjs` 가운데 없는 파일을 씁니다. 설치 명령과 합칠 설정, 테마 코드를 출력합니다.

설정 계획은 `--dry-run`으로 확인합니다. Init이 예시나 에이전트 지침을 직접 추가하라고 안내하면 출력한 배치 절차를 따릅니다. → [자동 쓰기 조건](./api-reference/node.ko.md#cli)

### 첫 임베드 확인

출력한 설정을 적용합니다. Init이 예시 주소를 안내하면 `npm run dev`를 실행합니다. `/cudoc-example/`을 엽니다.

Init이 예시 문장을 인용하면 `docs/cudoc-example/reference.md`의 `Limits` 절을 고칩니다. 서버는 수집할 때마다 다시 시작하므로 페이지를 새로 고쳐 변경 내용을 확인합니다.

예시 주소가 나오지 않으면 아래 절차에 따라 사이트 문서에서 임베드를 확인합니다.

## 1단계. 설치

<a id="1단계--설치"></a>코어 패키지와 VitePress 어댑터를 설치합니다.

```sh
npm install @cudoment/cudoc cudoc-vitepress
```

cudoc은 `npm install vitepress`가 설치하는 VitePress 1을 지원합니다. vitepress.dev의 시작 안내가 설치하는 VitePress 2 알파(`vitepress@next`)는 아직 지원하지 않으며, npm이 그 옆에 `cudoc-vitepress`를 설치하기를 거부합니다. → [지원 버전](./README.ko.md#지원-버전)

VitePress는 remark가 아니라 markdown-it을 쓰므로 `cudoc-remark`를 사용하지 않습니다. 공용 markdown-it 계층인 `cudoc-markdown-it`은 `cudoc-vitepress`와 함께 설치됩니다.

## 2단계. Markdown 옵션을 공용 모듈에 두기

<a id="2단계--markdown-옵션을-공용-모듈에-두기"></a>Markdown 옵션은 사이트와 수집기가 함께 가져오는 모듈 하나에 두어, 두 곳이 같은 옵션으로 Markdown을 렌더링하게 합니다. 두 번째 파일은 `docs/.vitepress/config.mjs`에 병합하고, 사이트의 제목, 테마 설정, 다른 설정은 그대로 둡니다.

```js
// markdown.mjs
import cudoc from "cudoc-vitepress"

export const syntax = { headingAnchor: "both", callout: "cudoc" }

/** The `markdown` options of the site, and of the collector's renderer. */
export const markdown = (library) => ({
  config(md) {
    md.use(cudoc, { syntax, library })
  },
})
```

```js
// docs/.vitepress/config.mjs
import { defineConfig } from "vitepress"
import { markdown } from "../../markdown.mjs"

export default defineConfig({
  markdown: markdown(),
})
```

`callout: "cudoc"`은 VitePress 컨테이너를 VitePress가 그리는 그대로 두고, `> [!NOTE]`는 cudoc 콜아웃으로 바꿉니다. 제목 없는 `::: info`는 INFO 제목을, `::: danger`는 DANGER를 유지하고 `::: details`는 상자를 유지합니다. 대신 cudoc이 이 컨테이너를 읽지 않으므로 임베드와 내보내기에서는 콜아웃으로 옮겨지지 않습니다. `callout: "both"`는 이 컨테이너를 콜아웃으로 읽고 cudoc 콜아웃으로 그리므로 `info`는 NOTE, `danger`는 CAUTION이 되며 `details`는 상자를 유지합니다. `headingAnchor: "both"`는 VitePress 사이트에 대개 있는 `{#id}` 앵커를 cudoc 앵커와 함께 읽습니다.

## 3단계. 스타일시트 가져오기

<a id="3단계--스타일시트-가져오기"></a>스타일시트는 테마 진입점에서 가져옵니다. `docs/.vitepress/theme/index.js`를 만들거나 기존 파일을 확장합니다.

```js
// docs/.vitepress/theme/index.js
import DefaultTheme from "vitepress/theme"
import "@cudoment/cudoc/styles.css"
export default DefaultTheme
```

**문법 확장만 필요하면 여기서 멈추어도 됩니다.** 사이트를 실행하면 [Markdown 문법](./syntax.ko.md)의 기능들이 동작합니다. 문서 임베드가 필요하면 다음 단계를 따릅니다.

## 4단계. 수집기 추가

<a id="4단계--수집기-추가"></a>`cudoc.config.mjs`의 기본 내보내기에 수집기의 설정 전체를 둡니다. 수집기, `cudoc check`, 편집기가 모두 이 파일을 읽습니다. 컴파일러는 사이트와 같은 옵션으로 실제 VitePress 렌더러를 만들며, `sourceRoot`와 렌더러의 디렉터리는 `vitepress build`에 넘기는 디렉터리인 `docs`입니다.

```js
// cudoc.config.mjs
import path from "node:path"
import { createMarkdownRenderer } from "vitepress"
import { createDocumentCompiler } from "cudoc-vitepress"
import { markdown, syntax } from "./markdown.mjs"

// The renderer the site builds with, made when collection first needs it. It
// needs no library: collection resolves embeds from the documents it collects.
let compile
export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  host: "vitepress",
  routeSuffix: ".html",
  syntax,
  async compiler(source, context) {
    compile ??= createDocumentCompiler(
      await createMarkdownRenderer(path.resolve("docs"), markdown()),
    )
    return compile(source, context)
  },
  // Change it whenever markdown.mjs or the VitePress version changes.
  compilerId: "vitepress-v1",
  // VitePress serves root-relative images from `public`.
  check: { assetDirs: ["docs/public"] },
}
```

`cudoc collect --config cudoc.config.mjs`가 이 컴파일러를 실행합니다. 라이브러리와 준비된 임베드를 함께 출력하므로, 실행이 실패하면 이전 두 결과가 그대로 남습니다.

## 5단계. 렌더러에 라이브러리 연결

<a id="5단계--렌더러에-라이브러리-연결"></a>`docs/.vitepress/config.mjs`에서 `loadLibrary(".cudoc/documents")`를 `markdown()`에 넘기고, 사이트의 다른 설정은 그대로 둡니다.

```js
// docs/.vitepress/config.mjs
import { defineConfig } from "vitepress"
import { loadLibrary } from "@cudoment/cudoc/node/library"
import { markdown } from "../../markdown.mjs"

export default defineConfig({
  markdown: markdown(loadLibrary(".cudoc/documents")),
})
```

**수집과 렌더링은 모든 Markdown 옵션에서 일치해야 합니다.** 두 곳 모두 `markdown.mjs`에서 옵션을 가져오므로 구조상 자연히 일치합니다. 이 구조를 유지하고, 관련 설정이 바뀌면 `compilerId`를 바꿉니다.

## 6단계. 빌드 전마다 수집 실행

<a id="6단계--빌드-전마다-수집-실행"></a>`package.json`에 스크립트를 추가합니다.

```json
{
  "scripts": {
    "collect": "cudoc collect --config cudoc.config.mjs",
    "check": "cudoc check --config cudoc.config.mjs",
    "dev": "cudoc dev --config cudoc.config.mjs --restart -- vitepress dev docs",
    "build": "npm run collect && npm run check && vitepress build docs"
  }
}
```

사이트는 `vitepress init`이 만드는 `docs:dev`, `docs:build`가 아니라 이 스크립트로 실행합니다. 그 두 스크립트는 수집 없이 VitePress를 시작하므로, 첫 실행이 `.cudoc/documents/manifest.json`의 `ENOENT`로 멈춥니다. 수집기는 실행할 때마다 `.cudoc/`를 다시 쓰므로 이 폴더를 `.gitignore`에 추가합니다.

`cudoc check`는 `collect` 다음에 같은 설정으로 실행합니다. `collect`가 게시한 라이브러리를 읽기만 하고 수집은 하지 않습니다. `cudoc lsp`와 VS Code 확장도 이 설정을 읽고, 저장할 때마다 수집합니다.

원본 문서를 고치면 `dev`가 다시 수집하고 서버를 재시작하며, 그다음에 페이지를 새로 고칩니다. `cudoc dev --restart`는 무언가 바뀐 수집이 성공할 때마다 이 일을 합니다. 명령과 그 아래 프로세스를 멈추고, 모두 끝나기를 기다린 뒤 다시 시작합니다. 재시작이 필요한 이유는 플러그인이 설정을 평가할 때 불러온 라이브러리를 계속 들고 있어서, 다시 불러오기 전까지는 원문이 오래되었다고 보고하기 때문입니다. 수집이 실패하면 재시작하지 않고 서버는 마지막 성공 라이브러리를 그대로 씁니다. → [참조 검사](./check.ko.md)

Alpine Linux의 BusyBox `ps`는 프로세스가 시작된 시각을 알려 주지 않아서, 재시작은 이전 서버가 끝났는지 확인할 수 없습니다. 그래서 서버를 멈추고 `dev`를 종료 코드 1로 끝냅니다. 이 환경에서는 스크립트에서 `--restart`를 빼고, 수집이 끝나면 서버를 직접 다시 시작해야 합니다. `--init` 없는 `docker run`처럼 PID 1이 고아 프로세스를 거두지 않는 컨테이너에서는 `--init`이나 tini로 실행해야 하는데, 거두지 않은 프로세스는 살아 있는 것으로 보여 재시작이 실패하기 때문입니다. → [CLI](./api-reference/node.ko.md#cli)

## 7단계. HTML, PDF, Word로도 내보내기 (선택)

<a id="7단계--html-pdf-word로도-내보내기-선택"></a>`cudoc-export`를 설치하고 수집된 라이브러리를 HTML로 내보냅니다.

```sh
npm install cudoc-export
npx cudoc-export build docs --library .cudoc/documents --out-dir shared-html \
  --links host --host-url https://docs.example.com/project/ --asset-dir docs/public
```

VitePress 빌드 결과와 수집 데이터는 변경되지 않습니다. → [내보내기](./export.ko.md)

같은 명령에 `--format pdf --format docx --granularity volume`을 추가하면 문서를 PDF 파일 하나와 Word 파일 하나로 묶습니다. 각 파일에는 표지와 목차가 포함되어 사이트와 함께 전달할 수 있습니다. PDF는 `npx cudoc-export install-browser`도 한 번 실행해야 합니다. → [기존 사이트와 함께 생성](./export.ko.md#기존-사이트와-함께-생성)

---

## 이제 쓸 수 있는 것

아래 표에서 문법 행은 3단계 뒤에, 임베드 행은 6단계 뒤에 동작합니다.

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

## VitePress에서 알아 둘 점

**경로에 `.html`이 붙습니다.** 수집기는 VitePress의 기본값 `cleanUrls: false`에 맞춰 `routeSuffix: ".html"`을 씁니다. URL 동작이나 `base`, 리라이트, 커스텀 경로를 바꾸면 수집 경로도 바꿔야 합니다.

**리라이트한 페이지도 임베드를 유지합니다.** 문서는 `rewrites`나 동적 라우트가 다른 경로로 제공하더라도 읽어 들인 파일 기준으로 식별되므로, 경로가 바뀐 페이지도 수집된 문서 기준으로 임베드를 해석합니다. 다만 그 문서로 가는 링크는 수집된 경로를 쓰므로, 리라이트하는 경로는 수집기의 `routes`로 알려야 합니다.

**include하는 페이지에는 임베드를 넣지 않습니다.** `<!--@include: ...-->`로 다른 파일을 끌어오는 페이지도 평소처럼 렌더링되지만, 임베드까지 있으면 그 사실을 알리는 오류와 함께 렌더링이 멈춥니다. 수집은 include한 내용 없이 파일을 읽으므로 임베드를 페이지와 대응시킬 수 없기 때문입니다. 임베드는 아무것도 include하지 않는 페이지에 둡니다.

**VitePress의 렌더링은 그대로 유지됩니다.** cudoc은 자신이 정규화하는 부분만 바꾸고, 나머지는 VitePress가 렌더링하는 그대로 나옵니다.

- 코드 블록의 문법 강조, 줄 번호, 복사 버튼이 그대로 동작하고, `<<<` 스니펫 import도 파일 내용을 보여 줍니다. 사본과 내보낸 파일에는 그 페이지를 수집한 때의 파일 내용이 들어갑니다.
- `<script setup>`과 `<style>` 블록은 여전히 페이지 컴포넌트로 들어갑니다.
- `[[toc]]`, `::: code-group`, `::: raw`, 이모지는 VitePress가 렌더링하는 그대로 나옵니다. 다만 `syntax.tabs`가 호스트 문법을 받으면 코드 그룹은 cudoc 탭 그룹이 됩니다.

컨테이너 안의 내용은 cudoc이 그대로 읽으므로, 코드 그룹이나 `::: raw` 안의 제목 앵커와 임베드도 밖에서와 똑같이 동작합니다.

**목차와 임베드된 제목.** 기본 테마의 개요는 브라우저에서 렌더링된 제목으로 만들어지므로 임베드로 들어온 제목도 나열합니다. 페이지 안의 `[[toc]]`는 VitePress 자체 토큰으로 렌더링되므로 페이지 자신의 제목만 나열합니다.

**빌드 중 경고.** 등록하지 않은 콜아웃 타입이나 id가 같은 두 제목 같은 진단은 VitePress가 페이지를 렌더링할 때 페이지와 줄을 알리는 경고로 출력됩니다. 플러그인이 수집한 라이브러리를 가지고 있으면 줄은 파일 첫 줄부터, 그렇지 않으면 frontmatter 다음 줄부터 셉니다. 직접 처리하려면 플러그인 옵션에 `onDiagnostic(diagnostic, documentId)`를 넘깁니다. → [markdown-it 내부 동작](./api-reference/adapters.ko.md#markdown-it)

**Markdown만 다룹니다.** `.md`를 작성합니다. React `.mdx`는 처리되지 않습니다. → [`.md`와 `.mdx` 선택](./README.ko.md#md와-mdx-선택)

**정적 마크업은 정규화되고 동적 Vue는 되지 않습니다.** `syntax`의 `badge`가 `"host"`나 `"both"`이면 정적 `<Badge type="tip" text="1.0" />`은 `text` 속성을 읽어 cudoc 배지가 됩니다. Vue 바인딩을 담은 배지는 컴포넌트가 실행되기 전까지 글자를 알 수 없으므로 원시 HTML로 남습니다. 임의의 Vue 표현식과 커스텀 플러그인 토큰이 임베드를 거쳐 옮겨 가는 것은 보장되지 않습니다.

**Eleventy와 공유합니다.** 이 어댑터와 [Eleventy 어댑터](./eleventy.ko.md)는 모두 `cudoc-markdown-it` 위에 있습니다. 두 호스트가 같은 코드로 실제 네이티브 토큰 스트림을 변환하므로 제목과 목차 연동이 동일하게 동작합니다.

## 다음으로

이어서 읽을 문서는 임베드 가이드, markdown-it 내부 동작, 실행 가능한 예제입니다.

- [문서 임베드](./embedding.ko.md): 선택, 다중 소스, 갱신 규칙
- [markdown-it 내부 동작](./api-reference/adapters.ko.md#markdown-it): 토큰 변환과 호스트 정의
- [실행 가능한 예제](../examples/vitepress/docs/.vitepress/config.mjs): 동작하는 사이트
