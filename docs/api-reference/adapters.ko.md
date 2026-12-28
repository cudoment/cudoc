# 어댑터 API와 파이프라인

[English](./adapters.md) | **한국어** | [API 레퍼런스](./README.ko.md)

remark와 markdown-it 어댑터, 컴파일러 캡처, 임베드 접합, 호스트 패키지, `cudoc-export`의 시그니처와 계약을 설명합니다.

## remark

`cudoc-remark`와 `cudoc-remark/prepare`의 기본 export인 `cudocPrepare`는 `CudocRemarkOptions`를 받는 unified 플러그인입니다. 소스: [prepare.ts](../../packages/cudoc-remark/src/prepare.ts), [options.ts](../../packages/cudoc-remark/src/options.ts).

권장 옵션은 `DocumentOptions`의 `syntax`, `host`, `format`, `calloutTypes`, `components`, `headingIds`, `tableColumnWidths`, `ignoreDiagnostics`, `variables`, `linkReferences`에 `tableColumnLayout`, `toc`, `transforms`, `tabElements`, `calloutElement`를 더한 구성입니다. `tabElements`는 MDX 호스트에서 탭을 그릴 사이트 컴포넌트를 지정하며 `resolveTabElements`로 검증합니다. `calloutElement`는 콜아웃을 그릴 컴포넌트를 지정하며, `docs` 호스트의 기본값은 `Infobox`이고 `resolveCalloutElement`로 검증합니다. 옵션을 생략하거나 `syntax: {}`를 전달하면 컴포넌트 없는 기본 설정을 사용합니다. → [표현](./document.ko.md#표현)

플러그인은 `componentUrlAttributes`도 받으므로 사이트에서 플러그인과 수집기에 같은 옵션을 전달할 수 있습니다. 이 옵션은 임베드와 `cudoc check`만 읽습니다. → [문서 옵션](./document.ko.md#문서-옵션)

`tableColumnWidths`는 `tableColumnLayout`과 같은 검증을 거쳐 그보다 먼저 실행됩니다. `ignoreDiagnostics`, `variables`, `linkReferences`는 `normalizeDocument`에 그대로 전달하며, 먼저 `resolveVariables`와 `resolveLinkReferences`로 검증합니다([문서 옵션](./document.ko.md#문서-옵션)).

플러그인은 자체 파서를 들여오지 않습니다. Markdown과 MDX는 호스트의 프로세서가 파싱하고, GFM은 호스트 또는 `remark-gfm`으로 설치합니다. 플러그인은 frontmatter 파싱만 설치합니다. Docusaurus가 자체 `remark-directive`를 등록하며, 다른 메이저 버전을 한 번 더 등록하면 `16:9[link](…)` 같은 글을 directive로 읽기 때문입니다.

플러그인은 다섯 단계로 실행됩니다.

1. 옵션을 해석하고 알 수 없는 최상위 키를 거부합니다.
2. `cudoc-remark/loader`가 덧붙인 `[cudoc-library]` 링크 참조 정의를 제거하므로, 이 정의는 렌더링된 페이지에도 내보낸 트리에도 남지 않습니다.
3. 기본 설정에서는 소스와 함께 `normalizeDocument`를 호출하되 frontmatter는 쓴 그대로 두고, 진단은 VFile에 추가합니다. 이어서 설정한 호스트, 파일 형식, `tabElements`, `calloutElement`로 페이지를 [표현](./document.ko.md#표현)하고, 임베드 플러그인이 같은 파일에 끼워 넣는 내용에 쓰도록 그 대상을 `file.data.cudocPresentation`에 보관합니다. 이 단계는 파일 경로가 없거나 `format: "md"`를 명시해도 적용합니다.
4. 정규화 후 순회에서 사용자 `transforms.pre`/`post`를 실행합니다. 여기서 pre/post는 순회 진입, 종료를 뜻하며 내장 정규화 전, 후가 아닙니다.
5. 선택적 TOC를 수집하고 적용 형식이 `mdx`일 때만 ESM export를 추가합니다. 명시한 `format`은 파일 확장자보다 우선합니다.

플러그인은 YAML frontmatter 파싱(remark-frontmatter)을 켭니다. 그래서 `@next/mdx`처럼 frontmatter를 직접 파싱하지 않는 호스트도 이를 구분선과 제목으로 읽지 않습니다. `yaml` 노드는 호스트의 페이지 메타데이터(Nextra)나 remark-mdx-frontmatter처럼 뒤에 오는 플러그인을 위해 트리에 남습니다. 이 노드를 그리는 것은 없습니다.

`headingMetadata`, 최상위 `badge`, 최상위 `tableCellList`를 명시한 MDX 파이프라인만 하위 수준의 이름 있는 컴포넌트 변환을 선택합니다. 각 옵션이 자기 기능을 맡으므로, 같은 기능(`headingAnchor`, `badge`, `tableCellList`)을 `syntax`에서도 지정하면 오류가 발생하며, 그 밖의 기능은 `syntax`로 고를 수 있습니다. 세 옵션을 하나도 지정하지 않은 파이프라인은 `syntax`의 내용과 관계없이 공통 정규화를 씁니다.

Markdown 파일은 항상 공통 정규화를 사용하므로 컴포넌트 전용 옵션 대신 `syntax`로 기능을 설정합니다. 컴포넌트 파이프라인의 `.mdx` 페이지는 컴포넌트 변환에 맡기므로 문법 기능과 `variables`, `linkReferences`가 적용되지 않습니다. 기본 작성 환경에는 `Anchor`나 `Badge` 등록이 필요하지 않습니다. 하위 변환 테스트는 명시적으로 해당 경로를 선택하고, 기본 렌더링은 컴포넌트 provider 없이 검증합니다.

`toc` 기본값은 false이며, `toc: true`이면 `{ titleDepth: 1, depths: [2,3], exportName: "toc" }`를 사용합니다. titleDepth는 false가 가능하고 수집 깊이는 1~6 중 한두 항목을 지정합니다. `Toc`는 `{ title: string | null, headings: { id, text, children: { id, text }[] }[] }`이고, 링크 가능한 제목만 수집합니다. 추가 옵션으로 앵커 이름과 배지 구분자를 조정합니다. Docusaurus, Nextra는 목차를 호스트가 소유하므로 `toc`를 거부합니다.

지원 함수로 `getFileSource(file) → string | null`, `resolveOptions(options?)`, `buildTransforms(resolved) → {pre, post}`를 제공합니다. `buildTransforms`는 이름 있는 컴포넌트 변환 순서를 구성하며 `normalizeDocument`를 대체하지 않습니다.

### remark 진입점

`cudoc-remark`의 각 하위 경로는 어댑터의 한 부분을 내보냅니다.

| Import                             | Export, 역할                                                                                                                                                                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cudoc-remark`                     | 기본, 이름 export `cudocPrepare`, 옵션 타입, 해석, 변환, TOC 도우미, 제목 ID 반영, 호스트 팩토리, `createCompilerCapture`, `CompilerCaptureOptions`                                                                      |
| `cudoc-remark/prepare`             | 준비 플러그인, 변환, 소스 도우미                                                                                                                                                                                         |
| `cudoc-remark/heading-ids`         | 기본, 이름 export `promoteAnchorIds`; 설정된 앵커 ID를 제목 HTML 데이터로 복사                                                                                                                                           |
| `cudoc-remark/host-plugins`        | `createHostPlugins`, `HostPluginOptions`                                                                                                                                                                                 |
| `cudoc-remark/badge`               | 배지 변환, 해석, 기본값                                                                                                                                                                                                  |
| `cudoc-remark/table-cell-list`     | 셀 목록 변환과 파싱. `@cudoment/cudoc/transforms/table-cell-list`를 다시 내보냅니다                                                                                                                                      |
| `cudoc-remark/table-column-layout` | 배치 변환, 옵션, 표 생성, 분할. `@cudoment/cudoc/transforms/table-column-layout`을 다시 내보냅니다                                                                                                                       |
| `cudoc-remark/toc`                 | `createToc`, `resolveTocOptions`, `collectHeadingToc`, `addTocExport`, TOC 타입, 기본 export 이름                                                                                                                        |
| `cudoc-remark/embed`               | 준비된 임베드 접합 플러그인(`localLinks` 포함), `restoreExpressions`                                                                                                                                                     |
| `cudoc-remark/loader`              | 문서를 준비된 라이브러리에 묶는 번들러 로더(기본 export). `libraryLoader`, `libraryFingerprint`, `stripLibraryMarker`, `hasEmbedFence`, `hasLocalLink`, `LIBRARY_LOADER`, `LIBRARY_MARKER_LABEL`, `LibraryLoaderOptions` |
| `cudoc-remark/components`          | 하위 컴포넌트 출력용 `Anchor`, `Badge`, `cudocComponents`                                                                                                                                                                |

변환 함수는 프로세스 안에서 실행할 수 있지만 함수 옵션은 JSON 전용 번들러 worker 경계를 통과하지 못합니다. Next.js Turbopack에는 패키지 이름 문자열과 직렬화 가능한 옵션을 전달합니다.

## 컴파일러 캡처

`cudoc-remark`에서 가져오는 `createCompilerCapture`는 한 번의 컴파일에서 라이브러리에 저장할 트리를 기록합니다. 소스: [capture.ts](../../packages/cudoc-remark/src/capture.ts).

```ts
createCompilerCapture(options?: CompilerCaptureOptions): {
  remark: Plugin<[], Root>
  rehype: Plugin
  read(): CompiledDocument
}
```

컴파일마다 캡처 객체를 하나 생성합니다. remark 플러그인은 현재 트리 참조와 그 시점의 `yaml` 노드를 보관합니다. Nextra가 이 노드를 `metadata` export로 바꾸듯 뒤에 오는 호스트 플러그인이 노드를 바꾸기 전에 잡아 두기 위해서입니다. rehype 플러그인은 호스트 remark 처리 후 트리를 복제해 정적 HTML JSX를 변환하고, [표현](./document.ko.md#표현)이 더한 것을 걷어 내고, YAML/ESM을 제거합니다. 캡처 단계까지 컴파일하지 않으면 `read()`가 오류를 발생시킵니다.

기록하는 frontmatter는 호스트가 직접 파싱한 값입니다. Docusaurus와 Astro처럼 `file.data.frontMatter`, `file.data.frontmatter`, Astro의 `file.data.astro.frontmatter`에 키가 하나라도 있으면 그 값을 쓰고, 없을 때만 보관한 노드를 [`frontmatterOf`](./document.ko.md#페이지-메타데이터)로 읽으며, 파싱도 그때만 합니다. 그래서 Docusaurus에 `frontMatter: {}`를 넘기는 수집기도 페이지 자신의 frontmatter를 저장하고, 호스트가 이미 파싱한 frontmatter를 다시 파싱하지 않습니다.

remark 플러그인은 각 `image` 노드의 `url`, `alt`, `title`도 기록합니다. rehype 플러그인이 실행되기 전에 호스트 플러그인이 그런 노드를 제자리에서 고쳐 쓰면(Docusaurus는 로컬 이미지를 `src`가 `require()` 호출인 `img` JSX 요소로 바꿉니다), 캡처는 그 노드에 세 값을 담은 `data.cudocImage`를 표시합니다([캡처한 이미지](./document.ko.md#의미-ast)). 그래서 저장된 트리에도 작성자가 쓴 이미지가 무엇이었는지 남습니다. 노드를 새 노드로 갈아 끼우는 플러그인이면 표시할 노드가 남지 않습니다.

`CompilerCaptureOptions.aliases`는 호스트가 스스로 해석하는 경로 접두어를, 이미지를 대신 기록할 접두어에 연결합니다. 일치하는 접두어가 여럿이면 가장 긴 것을 씁니다. 호스트가 이미지를 그대로 두었든 컴포넌트로 바꾸었든 기록하는 모든 이미지의 `url`이 바뀌며, 호스트 자신의 페이지는 바뀌지 않습니다. 이렇게 기록하는 것은 이미지뿐이며, 링크는 Docusaurus가 `@site/`로 해석하는 것이라도 쓴 경로를 그대로 둡니다. 비어 있지 않은 접두어를 문자열에 연결하는 객체가 아닌 값을 주면 `capture aliases must map path prefixes to strings` 오류가 발생합니다.

Docusaurus는 `@site/static/img/logo.png`를 사이트 디렉터리에서 읽어 `/img/logo.png`로 서비스하므로, Docusaurus 수집기는 정적 디렉터리마다 항목을 하나씩 두어 `{ "@site/static/": "/" }`를 넘기고, 검사와 내보내기는 자산 디렉터리에서 그 파일을 찾습니다. 정적 디렉터리 밖을 가리키는 `@site/` 경로는 어떤 별칭과도 맞지 않고 사이트가 서비스하는 주소도 없으므로 쓴 그대로 기록되며, 검사는 이를 `missing-asset`으로 보고합니다.

현재 캡처 결과의 `diagnostics`는 `[]`이며 호스트 VFile 경고를 복사하지 않습니다. 최종 remark 트리를 대상으로 하며 이후 임의 rehype 변환이나 컴포넌트 실행 결과는 포함하지 않습니다. 수집기가 원문 스냅샷을 만들 때까지 소스 위치를 보존해야 합니다.

수집할 때는 cudoc 문법과 캡처를 설치하되 준비된 임베드 삽입 플러그인은 제외합니다. 전체 문서 수집 후 resolver가 읽도록 `cudoc-embed` 코드 블록을 유지합니다. 수집과 치환에는 동일한 플러그인, 설정을 적용한 실제 호스트 프로세서를 사용합니다.

## 준비된 임베드 접합

`cudoc-remark/embed` 플러그인은 준비된 임베드 블록을 컴파일하는 페이지에 접합하고, `cudoc-remark/loader`는 번들러가 그 블록이 나온 라이브러리를 알아차리게 합니다. 소스: [embed.ts](../../packages/cudoc-remark/src/embed.ts), [local-links.ts](../../packages/cudoc-remark/src/local-links.ts), [loader.ts](../../packages/cudoc-remark/src/loader.ts).

`cudoc-remark/embed`의 기본 export는 `{ sourceRoot?: string, roots?: SourceRoot[], outDir?: string, sourceFromFile?: boolean, localLinks?: boolean, waitForPrepared?: number }`를 받으며 기본값은 `sourceRoot: "docs"`, `.cudoc/documents`입니다. 수집에 쓴 것과 같은 `roots`를 주면 같은 ID를 얻습니다. `file.path`를 담는 가장 안쪽 루트의 기준 경로 뒤에 그 아래 경로를 잇고 확장자를 뗀 값입니다. 루트는 코드 블록을 만났을 때에만 해석하므로, 어느 루트에도 속하지 않는 파일도 임베드가 없으면 그대로 컴파일되고 임베드가 있으면 파일 이름을 알리며 실패합니다.

`sourceFromFile: true`는 Astro처럼 머리말을 뺀 페이지를 컴파일러에 넘기는 호스트를 위해, 디스크의 파일을 읽어 스냅숏과 비교합니다.

`localLinks: true`는 `@next/mdx`처럼 로컬 주소를 쓴 그대로 두는 호스트를 위해, 그 주소를 사이트가 제공하는 주소로 바꿉니다. 경로는 `<outDir>/pages.json`에서 읽으므로 수집에 쓴 `routeBase`, `routeSuffix`, `routes`가 그대로 적용되며, 루트는 모든 페이지에서 해석합니다. `pages.json`이 없으면 `code: "CUDOC_ROUTES_MISSING"`인 오류를, 값이 불리언이 아니면 오류를 던집니다. 기본값은 꺼짐입니다. Nextra는 `.md` 링크를 직접 해석하고 이 옵션이 `.md` 페이지에 쓰는 이미지 요소를 컴파일하지 못하므로, Nextra에서는 끕니다.

| 주소                                 | 바뀐 결과                                                                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.md`/`.mdx`로 거는 상대 링크나 정의 | 그 링크가 가리키는 수집된 문서의 경로. 쿼리와 프래그먼트는 쓴 그대로 둠                                                                                             |
| 상대 경로 이미지나 이미지 참조       | 페이지 맨 위의 `import`에서 `src`를 읽는 `img` 요소. 파일마다 import 하나이며, 이름은 페이지의 `import`, `export` 블록이 선언한 이름과 겹치지 않는 `_cudocImage<n>` |
| 임베드로 들어온 링크                 | 그대로 둠. 해석기가 이미 경로나 페이지의 프래그먼트로 썼음                                                                                                          |
| 임베드로 들어온 이미지               | `/assets/flow.png` 같은 라이브러리 경로가 루트 아래에서 가리키는 파일의 import                                                                                      |
| 그 밖의 주소                         | 그대로 둠. 외부 URL, 루트 기준 URL, 프래그먼트, 없거나 수집되지 않은 파일                                                                                           |

페이지 자신의 주소는 `file.path`에서 해석하므로, 어느 루트에도 속하지 않는 페이지도 수집된 문서로 링크합니다. 이미지는 확장자가 `.avif`, `.bmp`, `.gif`, `.ico`, `.jpg`, `.jpeg`, `.png`, `.svg`, `.webp` 가운데 하나이고 파일이 있을 때만 바뀝니다. 요소의 `src`는 import 자체이거나, Next.js가 정적 이미지 import로 주는 객체의 `src` 필드입니다. 요소는 Markdown 이미지처럼 페이지의 `img` 컴포넌트로 그립니다. 로더에도 `localLinks: true`를 주면 `pages.json`의 경로로 지문을 계산하므로, 경로를 바꾼 재수집이 이미 컴파일된 페이지에도 닿습니다.

플러그인이 페이지 자신의 링크를 경로로 바꿨는데 원문에 로더의 표식이 없으면, 페이지 경로와 함께 `libraryLoader(outDir, { localLinks: true })`를 넘기라는 `console.warn`을 프로세스마다 한 번 호출합니다. `localLinks` 없는 로더가 `cudoc-embed` 펜스 때문에 표식을 붙인 페이지는 경고하지 않습니다. 플러그인은 그 페이지의 링크도 바꾸지만 그 로더는 `embeds.json`에만 묶으므로, 경로만 바꾼 재수집 뒤에도 링크는 컴파일한 그대로 남습니다. `libraryLoader(outDir, { localLinks: true })`는 그 페이지를 경로에도 묶습니다.

접합 자체는 `@cudoment/cudoc/node/prepare-embeds`의 `planPreparedEmbeds`가 수행하며, markdown-it 어댑터와 `cudoc-export`는 그 계획을 적용하는 `expandPreparedEmbeds`를 씁니다([준비된 임베드](./node.ko.md#준비된-임베드)). 블록 번호를 매기며 로더의 표식을 뗀 `file.value`로, 호스트가 글을 바꿨으면 디스크의 파일로 준비 데이터의 최신 상태를 검사하고, 각 코드 블록을 `embeds.json`에서 읽은 준비 블록의 자식 노드로 바꿉니다. 복제한 노드를 코드 블록이 있던 자리에 접합합니다.

코드 블록이 있는 문서만 준비 데이터를 읽습니다.

다른 원문으로 준비한 데이터는 `cudoc: stale prepared embeds for <id>; recollect documents`(`code: "CUDOC_EMBED_STALE"`)로, `embeds.json`이 없으면 `cudoc: prepared embeds not found; …`(`CUDOC_EMBEDS_MISSING`)로, 준비 블록이 없는 코드 블록은 `cudoc: prepared embed missing in <id>; recollect documents`(`CUDOC_EMBED_BLOCK_MISSING`)로 실패합니다.

`waitForPrepared`는 밀리초 단위의 숫자이며 기본값은 0입니다. 수집기가 공개하기 전에 페이지가 컴파일될 수 있는 개발 서버가 설정합니다. 0보다 크면 플러그인이 프로미스를 반환합니다. 위 세 코드나 `localLinks`의 `CUDOC_ROUTES_MISSING`으로 실패하면 시간이 다할 때까지 약 250ms마다 다시 시도한 뒤 마지막 오류를 던집니다. 다른 오류는 바로 던집니다.

시도마다 경로를 읽고 `planPreparedEmbeds`로 트리를 바꾸지 않은 채 모든 블록을 찾으므로, 실패한 시도는 아무것도 바꾸지 않습니다. 모든 블록을 찾은 시도가 그 경로로 페이지 자신의 링크를 바꾸고 블록을 접합합니다. 빌드는 0으로 두고 첫 오류에서 실패합니다. 0 이상의 유한한 숫자가 아닌 값은 플러그인을 설정할 때 `cudoc: waitForPrepared must be a number of milliseconds, 0 or more`를 던집니다.

접합된 노드는 그때부터 보통의 mdast입니다. 호스트의 나머지 remark 플러그인, remark-rehype, 컴포넌트 매핑이 문서 자신의 내용과 똑같이 다루므로, 임베드된 절 안의 컴포넌트는 호스트의 컴포넌트로 렌더링되고 코드 블록은 호스트의 강조기에 닿습니다. HTML 문자열로 렌더링하지 않고, 감싸는 요소를 넣지 않으며, 런타임 컴포넌트나 데이터 import를 생성하지 않습니다. 작성자는 cudoc 컴포넌트를 등록하지 않습니다.

블록을 하나라도 넣은 페이지는 cudoc의 정규화 플러그인이 페이지를 표현할 때 `file.data.cudocPresentation`에 남긴 대상으로, 없으면 `<outDir>/manifest.json`에 기록된 호스트로(읽을 수 없으면 `markdown`) [표현](./document.ko.md#표현)합니다. 그래서 임베드된 코드 제목과 탭 그룹도 페이지 자신의 것과 같은 모양으로 그려집니다.

저장된 블록에는 `estree`가 없으므로(AST 내보내기가 제거) `restoreExpressions(node, documentId, mdx = true)`가 내보내기가 남긴 표현식 글자에서 다시 파싱합니다. 블록 안의 모든 `mdxFlowExpression`, `mdxTextExpression`, `mdxJsxAttributeValueExpression`, `mdxJsxExpressionAttribute`가 대상이며 acorn과 JSX 확장을 씁니다. 값, 흐름, 텍스트 표현식은 `(값)`으로, 전개 속성은 MDX 파서가 만드는 것과 같은 `({값})`으로, 주석만 있는 표현식은 빈 프로그램으로 파싱합니다. 파싱되지 않는 글자는 문서와 표현식을 알리는 오류입니다.

임베드를 받는 페이지에서 MDX를 해석할 때만 작성자가 직접 넣은 `href` 없는 `<a>`를 JSX로 복원합니다. 저장된 CSS 문자열은 React 스타일 객체로 바꿉니다. 일반 마크다운에서는 저장한 요소와 HTML 속성을 유지합니다.

임베드된 제목은 `hProperties.id`를 유지해 앵커로 렌더링됩니다. `cudoc-remark`가 이 플러그인보다 먼저 계산하는 자체 `toc` export에는 들어가지 않습니다. 호스트의 목차에 들어가는지는 호스트가 트리를 읽는 시점에 달려 있습니다. Docusaurus는 이 플러그인을 설치하는 `docs.remarkPlugins`보다 먼저 실행되는 기본 remark 플러그인에서 목차를 계산하므로 임베드된 제목이 목차에 없고, Nextra는 최종 트리에서 목차를 만들므로 그 제목들을 나열합니다.

임베드된 절 안의 `cudoc-embed` 코드 블록은 해석기가 이미 전개했으므로 중첩 임베드는 전개된 상태로 옵니다.

`cudoc-remark/loader`는 같은 파일에 MDX 로더보다 앞서 거는 webpack, Turbopack 로더입니다. 컴파일된 페이지가 이제 라이브러리 내용을 담아 `embeds.json`에 의존하는데, 번들러는 remark 플러그인이 읽은 파일을 볼 수 없기 때문입니다. 로더는 세 가지 일을 합니다.

- `addDependency`로 `embeds.json`을, `localLinks`를 주면 플러그인이 경로를 읽는 `pages.json`도 모듈의 의존성으로 선언합니다. 개발 서버와 webpack의 영구 캐시가 이 의존성을 지켜봅니다.
- 원문 끝에 빈 줄을 두고 `[cudoc-library]: #<지문>` 한 줄을 덧붙입니다. Markdown에서도 MDX에서도 아무것도 렌더링하지 않는 링크 참조 정의이며, 그 덕에 라이브러리가 바뀔 때마다 MDX 로더의 입력이 바뀝니다. Turbopack은 작업의 출력을 비교해 캐시하므로 원문을 건드리지 않는 로더로는 그 뒤의 컴파일에 닿을 수 없습니다.
- 번들러 설정을 평가하는 시점에 계산한 라이브러리의 `fingerprint`를 옵션에 담습니다. 이것이 Turbopack의 영구 빌드 캐시가 두 빌드 사이에 이 로더를 다시 실행하게 만드는 조건입니다.

소스에 `cudoc-embed` 코드 블록이 없는 페이지는 `embeds.json`에 의존하지 않으므로, 아무것도 임베드하지 않는 페이지는 재수집해도 다시 컴파일되지 않습니다. `hasEmbedFence(source)`는 코드 블록을 파싱하지 않고 텍스트로 찾습니다. 백틱이나 물결표 세 개 이상으로 열고 `cudoc-embed`를 이름으로 쓴 줄이며, 깊이와 관계없이 인용문이나 목록 항목 안도 포함합니다. 이름은 파서처럼 백슬래시 이스케이프와 숫자 문자 참조를 푼 뒤 읽고, 이름 문자 참조가 든 이름은 코드 블록으로 봅니다.

`localLinks`를 주면 이런 페이지가 상대 경로로 `.md`나 `.mdx` 파일에 링크하거나 `linkReferences`가 레이블을 정할 수 있는 참조 링크를 담을 때 `pages.json`에만 의존하고, 그 경로의 해시를 표식으로 씁니다. `hasLocalLink(source)`는 주소를 디코딩하고 확장자의 대소문자를 가리지 않고 텍스트에서 그런 링크를 찾으므로, 바뀐 경로가 그 페이지에 닿습니다. 둘 다 없는 페이지에는 의존성도 표식도 붙이지 않으며, 앞선 실행이 남긴 표식은 떼어 냅니다.

임베드 플러그인은 원문을 라이브러리 스냅숏과 비교하기 전에 `stripLibraryMarker`로 표식을 떼어 내므로 최신 상태 검사는 파일을 쓴 그대로 봅니다. 로더를 두 번 거쳐도 표식이 쌓이지 않습니다. `libraryFingerprint(outDir?, { localLinks? })`는 `embeds.json`에, `localLinks`를 주면 `pages.json`(있을 때)의 페이지마다 id와 경로를 이어 계산한 SHA-256이며, `embeds.json`이 없으면 `""`입니다. 두 파일의 크기와 수정 시각을 키로 캐시합니다.

`libraryLoader(outDir?, { localLinks? })`는 webpack `use` 항목이나 Turbopack `loaders` 항목으로 쓸 수 있는 순수 JSON `{ loader: "cudoc-remark/loader", options: { outDir, fingerprint, localLinks } }`를 돌려줍니다. `localLinks`는 임베드 플러그인에 준 값이며 기본값은 false입니다. 빌드 스크립트에서는 설정 평가가 `cudoc collect` 뒤에 일어나므로 fingerprint는 새 라이브러리에서 계산한 값입니다.

Next.js 예제에서 확인한 결과, 로더가 있으면 `.next/cache`를 유지한 두 `next build` 사이의 재수집이 두 번들러 모두에서 임베드하는 페이지에 반영됩니다. 로더가 없으면 이전 라이브러리로 컴파일된 페이지가 자기 파일이 바뀌거나 캐시를 지울 때까지 그대로 제공됩니다.

## Docusaurus와 Nextra

두 패키지는 `cudocRemarkPlugins(options?) → PluggableList`, `promoteAnchorIds`, 옵션 타입을 제공하며, 각 `cudocRemarkPlugins`는 `cudoc-remark/host-plugins`의 공통 팩토리를 자기 패키지 이름과 호스트로 호출합니다. 소스: [host-plugins.ts](../../packages/cudoc-remark/src/host-plugins.ts), [Docusaurus](../../packages/cudoc-docusaurus/src/index.ts), [Nextra](../../packages/cudoc-nextra/src/index.ts).

```ts
createHostPlugins(
  options: HostPluginOptions | undefined,
  adapter: string,
  host: "docusaurus" | "nextra",
): PluggableList
```

`HostPluginOptions`는 `CudocRemarkOptions`에서 `toc`, `host`, `headingIds`를 빼고 기본 true인 `promoteHeadingIds?: boolean`을 더합니다. 이 세 옵션은 어댑터가 정하는 값이므로, 다른 알 수 없는 키와 마찬가지로 전달하면 어댑터 이름을 알리는 unknown option `TypeError`가 됩니다. `host` 인자가 두 값이 아니어도 `TypeError`입니다. 나머지 옵션은 팩토리를 호출하는 시점에 해석하므로, 거부되는 값은 사이트 설정을 불러오는 동안 오류가 됩니다.

팩토리는 `host`를 정하고 `headingIds: "host"`를 강제하며 cudoc TOC를 끈 뒤, 다음 순서의 플러그인 목록을 반환합니다. 각 항목은 플러그인이거나 `[plugin, options]` 쌍이며, Docusaurus 전용 플러그인은 배열로 감싸지 않습니다. Docusaurus가 설정을 검증할 때 요소가 하나뿐인 배열을 거부하기 때문입니다.

1. 해당 옵션을 받은 `cudocPrepare`
2. `promoteHeadingIds: false`가 아니면 `promoteAnchorIds`(컴포넌트 변환이 그린 각 앵커 ID를 제목의 `hProperties.id`로 복사해, 호스트가 제목 문구를 slug로 바꾸는 대신 그 ID를 쓰게 하는 플러그인이며, `file.data.cudocPresentation`이 있는 페이지, 곧 cudoc이 정규화한 페이지에서는 `syntax`가 정한 ID를 그대로 둠)
3. Docusaurus에서만, Docusaurus의 slugger가 바꿀 제목 `hProperties.id`를 제목 끝의 `{#id}` 텍스트로 옮기는 플러그인

세 번째 플러그인이 있는 이유는 Docusaurus가 제목에 이미 있는 ID를 자기 slugger에 다시 통과시켜 `v1.2`를 `v12`로 바꾸면서도 끝에 붙은 `{#id}`는 쓴 그대로 유지하기 때문입니다. 목차도 같은 값을 읽으므로 제목, 앵커, 목차 항목이 일치합니다. 문자, 숫자, 하이픈, 밑줄로만 된 ID는 제목에 그대로 두는데, slugger는 이 ID를 바꾸지 않고 기록하므로 뒤에 오는 제목의 글자가 같은 값으로 slug되면 같은 ID 대신 `-1`을 받고, 같은 ID를 적은 두 번째 제목도 `-1`을 받습니다.

slugger는 글자에서 만든 ID도 기록하므로, 순서가 반대인 `## Setup` 다음 `## Intro (#setup)`에서는 Docusaurus에서 명시한 ID 쪽이 `setup-1`이 되고, 모든 ID를 문서 순서대로 slugger에 넣는 Nextra에서도 같습니다. markdown-it 호스트와 독립 컴파일은 명시한 ID에 `setup`을 남기고 앞의 제목에 번호를 붙입니다. 명시한 ID를 가진 제목을 앞에 쓰거나 다른 제목에도 ID를 직접 지정하면 모든 호스트가 같은 값을 냅니다.

페이지의 `#` 제목은 항상 ID를 제목에 둡니다. Docusaurus는 `{#id}`를 떼어 내기 전에 그 제목 글자에서 페이지 제목을 읽기 때문에, 표식이 제목에 섞이게 됩니다. 따라서 그 제목의 id를 slugger가 바꾸는 경우(`(#v1.0)` 등)에는 바뀐 값이 나오므로, 페이지 제목에는 slug 형태의 id를 써야 합니다. 이어서 Docusaurus 테마는 자체 `{#id}`를 포함해 어떤 id도 `h1`에 그리지 않습니다.

`cudoc-docusaurus`는 Docusaurus의 `markdown.parseFrontMatter`에 넣을 훅을 돌려주는 `cudocParseFrontMatter(options?)`도 내보냅니다. Docusaurus는 페이지 제목과 설명을 컴파일한 페이지가 아니라 파일에서 정규식으로 읽습니다. 훅이 없으면 `# Features (#features)`의 페이지 제목은 "Features (#features)", 설명은 "features)"가 됩니다.

```ts
cudocParseFrontMatter(
  options?: Pick<DocumentOptions, "syntax" | "variables">,
): (params: ParseFrontMatterParams) => Promise<ParsedFrontMatter>
```

훅은 Docusaurus의 `defaultParseFrontMatter`를 호출하고 그 머리말을 그대로 둡니다. 코드 펜스 밖 모든 제목에서 `syntax`가 읽는 `(#id)`와 `(@badge)` 표식을 잘라 내고, 본문 전체에서 `variables`의 각 항목을 값으로 바꿔 돌려줍니다. Docusaurus는 페이지를 파일 자체에서 컴파일하므로 `h1`, `contentTitle`, 목차는 바뀌지 않습니다. `syntax`나 `variables`가 잘못되면 설정을 불러올 때 오류를 던집니다.

표식은 컴파일한 제목에서도 빠지는 제목 자체의 글자에서만 앞의 공백과 함께 잘라 냅니다. 인라인 코드, 대상까지 포함한 링크와 링크 참조, 자동 링크, raw HTML은 공백까지 쓴 그대로 둡니다. 그래서 `# [Read (#example)](https://example.com)`은 cudoc이 없을 때처럼 바뀌지 않고 Docusaurus에 전달됩니다.

Nextra는 자체 `[#id]`를 포함한 모든 제목 ID를 slugger에 통과시키므로, ID는 이미 slug 형태일 때만 철자가 유지됩니다. `(#v1.2)`는 `id="v12"`로, `(#release-2)`는 그대로 렌더링됩니다. 이 slugger는 ID를 문서 순서대로 받으므로, Docusaurus에서처럼 앞선 제목의 글자가 이미 만든 ID를 뒤에서 명시하면 명시한 쪽이 `-1`을 받습니다. 영문 소문자, 숫자, 하이픈으로 쓴 앵커는, 같은 ID를 만들 글자의 제목보다 앞에 있으면 모든 호스트에서 같게 해석됩니다.

| 호스트     | 설치 위치                                                        | 실제 수집 예제                                                               |
| ---------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Docusaurus | `docs.beforeDefaultRemarkPlugins`; 임베드는 `docs.remarkPlugins` | 실제 MDX 프로세서의 [collect.mjs](../../examples/docusaurus/collect.mjs)     |
| Nextra     | 호스트 플러그인 앞에 추가되는 `mdxOptions.remarkPlugins`         | `nextra/compile`을 사용하는 [collect.mjs](../../examples/nextra/collect.mjs) |

Docusaurus는 `{ name, getThemePath }`를 반환하는 기본 플러그인과 `./package.json`도 제공합니다. 이 플러그인은 이름 있는 컴포넌트의 테마 매핑용이며 가이드의 명시적 `syntax` 설정에는 필요하지 않습니다. Nextra는 `./components`, `./package.json`을 추가 제공하며 마찬가지로 해당 설정에 컴포넌트 매핑은 필요하지 않습니다.

Docusaurus 예제는 버전별 내부 MDX 프로세서 진입점을 사용합니다. 의존성 업그레이드 때 다시 확인합니다. 호스트 이름만 지정한다고 독립 파싱과 실제 호스트 파이프라인이 같아지지는 않습니다.

## Starlight

`cudoc-starlight`는 Astro의 `unified()` Markdown 처리기로 Starlight 사이트에 cudoc을 설치하고, 수집할 페이지를 그 처리기와 같은 방식으로 컴파일합니다. 소스: [index.ts](../../packages/cudoc-starlight/src/index.ts).

| 내보내기                                   | 설명                                                                                                                                                                                     |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 기본 `cudocStarlight(options?)`            | Astro 통합입니다. `options`는 `HostPluginOptions`에 `sourceRoot`(기본값 `src/content/docs`)와 `outDir`(기본값 `.cudoc/documents`)를 더한 것입니다                                        |
| `cudocRemarkPlugins(options?)`             | 통합이 설치하는 remark 플러그인으로, 호스트 `starlight`로 `createHostPlugins`가 만듭니다                                                                                                 |
| `createStarlightCompiler(options?)`        | 수집용 `AsyncDocumentCompiler`입니다. `options`(`CudocStarlightCompilerOptions`)는 `HostPluginOptions`에 사이트가 `unified()`에 준 `remarkPlugins`, `gfm`, `smartypants`를 더한 것입니다 |
| `promoteAnchorIds`, `HostPluginOptions` 등 | 다른 remark 어댑터처럼 `cudoc-remark`에서 다시 내보냅니다                                                                                                                                |

통합은 `astro:config:setup`에서 `markdown.processor`가 `@astrojs/markdown-remark`의 `unified()`이기를 요구합니다. Astro 7의 기본값인 `satteri()`를 포함해 다른 처리기는 그 이름을 알리는 오류입니다. 통합은 처리기의 `remarkPlugins` 맨 앞에 네 항목을 넣으므로, 통합을 어떤 순서로 나열해도 Starlight의 asides보다 먼저 실행됩니다:

1. `headingIds: "generate"`로 정규화하는 `cudocRemarkPlugins(options)`입니다. Astro는 rehype 단계에서 제목에 id를 붙이고 페이지가 지정한 id를 기록하지 않습니다. 그래서 cudoc이 GitHub의 slugger로 모든 id를 먼저 정하고 명시적 id와 같은 이름이 될 제목에는 번호를 붙이며, Astro는 그 id를 유지합니다.
2. `sourceRoot`, `outDir`, `sourceFromFile: true`를 받은 임베드 플러그인입니다. Astro가 머리말을 뺀 페이지를 처리기에 넘기기 때문입니다. 두 경로는 링크 플러그인처럼 Astro의 `config.root`를 기준으로 해석하므로, Astro를 다른 디렉터리에서 실행해도 라이브러리를 찾습니다.
3. 수집한 `.md`나 `.mdx` 파일을 가리키는 상대 링크와 정의를 `<outDir>/pages.json`에 있는 그 문서의 경로로 바꾸고 쿼리와 프래그먼트는 남기는 플러그인으로, Astro는 이런 링크를 그대로 둡니다. 파일이 바뀌면 다시 읽고 파일이 없으면 아무것도 바꾸지 않으므로 문법만 쓰는 사이트는 수집이 필요 없습니다. 이미지는 상대 경로 이미지를 직접 제공하는 Astro에 맡깁니다.
4. 아무 일도 하지 않는 플러그인으로, 옵션에 `embeds.json`과 `manifest.json`의 SHA-256을 담습니다. Astro는 설정이 지난 빌드와 다르면 콘텐츠 저장소를 비우므로, 다시 수집하면 모든 페이지를 다시 렌더링합니다.

통합은 두 파일을 `addWatchFile`에도 넘기므로, 다시 수집하면 개발 서버가 다시 시작됩니다.

호스트 `starlight`는 호스트 문법에서 `title="…"`을 코드 제목으로, Starlight의 `<Tabs syncKey>`와 `<TabItem label>`을 탭으로 읽습니다. 호스트 콜아웃 문법에서는 `:::note`, `:::tip`, `:::caution`, `:::danger`와 등록한 종류를 콜아웃으로 읽습니다. `.mdx` 페이지는 다른 MDX 호스트처럼 컴포넌트를 이어 붙일 수 있습니다.

`createStarlightCompiler`는 피어 의존성인 사이트의 `@astrojs/markdown-remark`에서 `unified`와 `parseFrontmatter`를 가져옵니다. 페이지마다 `parseFrontmatter(source, { frontmatter: "empty-with-spaces" })`로 머리말을 공백으로 지우므로, 모든 오프셋이 그대로 파일 맨 위부터 셉니다. 이어서 Starlight asides의 지시문 문법을 더해 `unified({ remarkPlugins: [remarkDirective, ...cudoc, ...remarkPlugins, restore, capture.remark], rehypePlugins: [capture.rehype] })`를 만듭니다.

`remarkPlugins`, `gfm`, `smartypants`는 수집이 보관하는 Markdown 트리를 바꾸므로, 사이트가 준 값 그대로 이 `unified()`에 넣습니다. `gfm: false`가 없으면 수집기는 `~~text~~`를 삭제선으로 읽고, `smartypants: false`가 없으면 따옴표를 둥글게 바꾸고 `--`를 대시로 바꿉니다. 사이트가 자신의 `unified()`에 이 중 하나를 주면 여기에도 같은 값을 줘야 합니다. `rehypePlugins`와 `remarkRehype`는 수집이 보관하지 않는 HTML만 바꿉니다.

`restore`는 처리한 플러그인이 없는 텍스트 디렉티브와 리프 디렉티브를 원문 글자로 되돌립니다. 사이트에서 Starlight가 하는 복원과 같으므로 `12:00:30`이 `:30` 디렉티브로 수집되지 않습니다. 독립 컴파일러도 호스트 `starlight`와 `docusaurus`에서 같게 처리합니다. 두 사이트 모두 이런 디렉티브를 글자로 되돌리기 때문입니다.

`.mdx`는 그 처리기의 `createMdxRenderer`로, `.md`는 `createRenderer`로 구문 강조 없이 렌더링하고, [캡처](#컴파일러-캡처)를 돌려줍니다.

## markdown-it

`cudoc-markdown-it`은 markdown-it 계열에서 `cudoc-remark`와 같은 역할을 담당합니다. 공통 구성이 여기에 있고 각 호스트 어댑터는 `MarkdownItHost` 정의만 제공합니다. `cudoc-markdown-it`에서 import합니다. 소스: [tokens.ts](../../packages/cudoc-markdown-it/src/tokens.ts), [plugin.ts](../../packages/cudoc-markdown-it/src/plugin.ts), [compiler.ts](../../packages/cudoc-markdown-it/src/compiler.ts), [options.ts](../../packages/cudoc-markdown-it/src/options.ts), [host.ts](../../packages/cudoc-markdown-it/src/host.ts), [text.ts](../../packages/cudoc-markdown-it/src/text.ts).

```ts
installHostPlugin(md: MarkdownIt, options: HostPluginOptions, host: MarkdownItHost): void
createHostCompiler(md: MarkdownIt, host: MarkdownItHost): DocumentCompiler
tokensToAst(
  tokens: Token[],
  source: string,
  options?: DocumentOptions,
  conversion?: TokenConversion,
): Root
resolveHostOptions(options: HostPluginOptions, adapter: string): HostPluginOptions
markdownItText(source: string): { text: string; toSource: (offset: number) => number }

type TokenNode = (token: Token, context: TokenContext) => DocumentNode | undefined
type TokenContext = {
  source: string // the Markdown the tokens came from, front matter excluded
  options: DocumentOptions
  attrs: Record<string, unknown> // the token's attributes
  position: Position | undefined
}
type TokenConversion = {
  adapter?: string
  token?: TokenNode
  render?: (tokens: Token[], start: number, end: number, inline: boolean) => string
  origins?: Map<DocumentNode, Token>
  textReferences?: boolean
}
```

`HostPluginOptions`는 `DocumentOptions`에서 `host`, `format`, `components`를 빼고(`tableColumnWidths`, `ignoreDiagnostics`는 포함) 선택적 `onDocument(tree, source, env)`, `onDiagnostic(diagnostic, documentId)`, `library`, `outDir`(준비 데이터 기본 경로 `.cudoc/documents`)을 더합니다. 플러그인은 해당 호스트의 의미와 `format: "md"`, 호스트 제목 생성을 사용합니다. `@types/markdown-it`은 이 패키지와 두 markdown-it 어댑터의 선택적 peer 의존성이며, 설정을 타입 검사하는 사이트가 씁니다.

`resolveHostOptions`는 플러그인을 설치하는 시점에 실행되므로, 다음 경우는 core 규칙 안이 아니라 사이트 설정을 불러오는 동안 오류가 됩니다.

- 알 수 없는 키, 또는 객체가 아닌 인자
- `"host"`가 아닌 `headingIds`
- 잘못된 `syntax`
- markdown-it이 만들지 않는 MDX 요소를 매핑하는 `components`
- 유효한 규칙의 배열이 아닌 `tableColumnLayout`, `tableColumnWidths`(remark 어댑터와 같은 해석 함수로 검사하며 `tableColumnWidths[0]`처럼 위치를 알림)
- `resolveVariables`, `resolveLinkReferences`, `resolveComponentUrlAttributes`가 거부하는 `variables`, `linkReferences`, `componentUrlAttributes`

`linkReferences`가 있으면 `inline` 앞의 core 규칙이 각 공유 정의를 markdown-it의 `normalizeReference` 키로 `env.references`에 더하고 주소는 `md.normalizeLink`로 정리합니다. 페이지가 그 레이블을 직접 정의했으면 더하지 않습니다. 따라서 호스트가 참조를 링크로 파싱하고, 주소도 자기 링크처럼 다시 씁니다.

`variables`가 있으면 마지막에 추가되는 플러그인 자체의 core 규칙이 먼저 페이지의 토큰과, 정규화가 텍스트를 다시 파싱해 만든 토큰에서 모든 `link_open`의 `href`와 `image`의 `src`에 있는 표지를 모든 값으로 한 번씩 치환하고, 치환한 주소를 `md.normalizeLink`로 정리합니다. `javascript:`처럼 `md.validateLink`가 거부하는 주소는 직접 쓴 주소와 마찬가지로 링크를 만들지 않습니다. 링크는 글자만, 이미지는 대체 텍스트만 남습니다.

작성자가 쓴 주소는 토큰의 `meta`에 남아 노드의 `data.cudocWrittenAddress`로 전달됩니다. 정규화는 이 주소에서 아무것도 가리키지 않는 표지를 보고하고, 주소는 다시 치환하지 않습니다([문서 옵션](./document.ko.md#문서-옵션)). 그래서 호스트의 링크 규칙은 주소를 직접 쓴 것처럼 읽습니다. VitePress는 `reference.md`를 `./reference.html`로 쓰고 `https://` 주소는 그대로 두는데, 치환하지 않은 `(=target)`이라면 `./(=target).html`이 됩니다. `docs/%28=x).md`처럼 VitePress가 디코딩하면 표지가 되는 값도 다시 치환되지 않습니다.

그 규칙은 이어서 토큰에서 트리를 읽고, cudoc 자체 펜스를 제외한 모든 `fence`, `code_block`, `html_block` 토큰의 내용과 info 문자열에서 표지를 치환합니다. 호스트가 이 블록들을 자기 토큰에서 그리기 때문입니다. 트리의 표지는 정규화가 한 번씩 치환하고 아무것도 가리키지 않는 표지를 보고하므로, 값에 표지가 들어 있어도 페이지와 저장 트리의 글자가 같습니다.

`MarkdownItHost`는 호스트 생성기마다 다른 동작을 모두 명시합니다.

| 필드                           | 필수   | 효과                                                                                                                                                                                         |
| ------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `adapter`                      | 예     | 패키지 이름이며 공통 파이프라인이 발생시키는 모든 오류의 접두사로 사용됩니다.                                                                                                                |
| `host`                         | 예     | `normalizeDocument`에 전달되어 네이티브 문법을 선택하는 `Host` 값입니다.                                                                                                                     |
| `documentId(env)`              | 예     | 호스트의 markdown-it env에서 읽는 수집 문서 ID이며 임베드가 이 값을 기준으로 해석됩니다.                                                                                                     |
| `compilerEnv(context)`         | 아니오 | 호스트 빌드 밖에서 실행되는 수집 과정에서 그 env를 다시 구성합니다.                                                                                                                          |
| `token(token, context)`        | 아니오 | 호스트 자체 markdown-it 플러그인이 만든 토큰을 공통 변환보다 먼저 처리합니다.                                                                                                                |
| `resolveInlineAttributes`      | 아니오 | 링크 목적지를 렌더러 규칙에서 확정하는 호스트를 위해 인라인 토큰 사본을 먼저 렌더링합니다.                                                                                                   |
| `textReferences`               | 아니오 | VitePress의 `text_join`이 Vue를 위해 그러듯, 호스트의 text 토큰이 문자 참조를 쓴 그대로 담고 있음을 알립니다. 변환은 글자와 컨테이너, 콜아웃 제목에서 참조를 풀되, 중괄호는 참조로 남깁니다. |
| `frontmatter(source, context)` | 아니오 | markdown-it 밖에서 frontmatter를 제거하는 호스트를 위해 수집도 같은 토큰에 도달하도록 분리합니다. `context`에는 수집 중인 문서의 `id`와 `filePath`가 있어서 오류에 문서를 밝힐 수 있습니다.  |

`tokensToAst`는 실제 markdown-it 토큰을 호스트 처리 후 mdast로 변환하며 Markdown을 두 번 파싱하지 않습니다. 호스트의 `token` 훅이 공통 변환보다 먼저 호출되므로 호스트 고유 요소가 기본 변환을 대체할 수 있고, 표 셀 인라인 파싱도 같은 설정의 파서를 사용합니다. `tokensToAst`는 모든 호스트가 공통으로 만드는 블록, 인라인 토큰, 담고 있는 문자로 바꾸는 `emoji` 토큰(VitePress가 켜는 markdown-it-emoji), `github_alert_*`, `markdown-it-container` 블록을 처리합니다.

`callout: "host"`, `"both"`에서는 컨테이너 이름이 대소문자 구분 없이 콜아웃 타입, `info`, `danger`, 별칭 `default`, `error`, `warn`, 등록한 `calloutTypes` 항목 가운데 하나이면 콜아웃이 됩니다. 이때 `container_details_*`는 VitePress의 클래스 `details`, `custom-block`을 가진, 펼칠 수 있는 `details` 인용문이 됩니다.

`cudoc`, `off`에서는 컨테이너를 읽지 않고 아래처럼 호스트 방식으로 열고 닫으므로, 페이지는 VitePress의 `INFO` 제목과 `details` 상자를 포함해 호스트 혼자 그린 모양을 보여 줍니다. `callout: "off"`에서는 알림도 `github-alert` 클래스와 호스트의 제목을 가진 상자로 남습니다.

VitePress의 `code-group`, `raw`나 사이트가 등록한 컨테이너처럼 그 밖의 컨테이너는 호스트 방식으로 열고 닫습니다. 여는 토큰과 닫는 토큰은 각각 호스트가 렌더링하는 `html` 노드가 되고, 그 사이의 내용은 페이지의 나머지와 똑같이 변환하므로 코드 그룹이나 상자 안의 제목 앵커와 임베드도 그대로 동작합니다.

`tabs`가 호스트 문법을 받으면 `code-group` 컨테이너를 호스트 방식으로 렌더링하지 않고, 펜스들을 담은 `data.cudoc.kind: "codeGroup"` `blockquote`로 바꾸며, 정규화가 이를 [탭 그룹](./document.ko.md#문서-옵션)으로 만듭니다.

링크와 이미지는 `href`, `src`를 포함한 토큰 속성을 `hProperties`로 유지하고 토큰의 `title`을 자기 필드로 가집니다. 이미지의 `alt`는 mdast가 읽듯이 레이블을 일반 텍스트로 읽은 값이며(코드와 엔터티는 유지하고, 소프트 줄바꿈은 줄바꿈 문자로, 하드 줄바꿈은 빈 문자열로 읽습니다), markdown-it이 속성 사이에 남겨 두는 빈 `alt` 자리 표시는 그 텍스트를 덮어쓰므로 뺍니다.

제목이 호스트 방식으로 ID를 지정하는 것은 코드 스팬 밖, 끝에 `{#id}`가 있을 때뿐이므로 ``## Write `{#id}` here``는 문법을 사용하는 것이 아니라 설명하는 제목입니다.

코드 블록의 언어와 메타는 작성한 그대로의 펜스 info에서 읽습니다. `block` 바로 뒤의 core 규칙이 다른 플러그인이 info를 고치기 전에 그 값을 토큰의 `meta`에 보관합니다. VitePress가 켜는 markdown-it-attrs는 `{2,4-5}`를 속성으로 보고 info에서 떼어 내며, `id`만 허용하는 사이트에서는 아예 버리기 때문입니다. VitePress의 `js{4}`처럼 언어에 붙여 쓴 줄 범위는 메타가 됩니다.

VitePress의 `<<<` import는 호스트가 렌더링할 때까지 내용이 비어 있으므로, core 규칙이 토큰의 사본을 강조 없이 렌더링해 코드를 가져옵니다. VitePress가 언어에 붙이는 이름 `js[a.js]`는 코드 그룹 안에서만 탭 레이블이 될 메타로 남기고 그 밖에서는 뺍니다. 코드 안의 변수 표시는 페이지와 같이 그대로 둡니다. 파일이 없으면 컴파일이 실패합니다.

호스트 방식으로 열고 닫는 컨테이너를 제외하고 여기서 매핑하지 않는 토큰은, 블록을 여는 토큰이면 짝이 되는 닫는 토큰까지 묶어 `conversion.render(tokens, start, end, inline)`의 결과를 담은 `html` 노드로 유지합니다. `start`와 `end`는 `tokens` 안의 인덱스이고, `inline`은 그 토큰들이 인라인 토큰의 자식인지를 나타냅니다. `render`가 없으면 그런 토큰은 누락하지 않고 `conversion.adapter`를 포함한 오류를 발생시킵니다. `origins`를 전달하면 각 `code`, `html` 노드가 만들어진 블록 토큰을 채워 넣습니다.

`textReferences`가 있으면 `text` 토큰과 컨테이너, 콜아웃의 제목에 문자 참조가 쓴 그대로 들어 있다고 보고 [`decodeCharacterReferences`](./document.ko.md#컴포넌트와-렌더링)로 풉니다. 다만 `{`나 `}`를 뜻하는 참조(`&#123;`, `&#x7B;`, `&lbrace;` 등)는 인라인 `html` 노드 `&#123;`, `&#125;`로 참조 그대로 남깁니다.

중괄호를 참조로 남기는 것은 VitePress가 페이지를 Vue 템플릿으로 컴파일하기 때문입니다. 작성자는 `{{`가 보간으로 읽히지 않도록 참조로 쓰며, 그곳에서 수집한 라이브러리는 그런 페이지에 임베드됩니다. 페이지 본문과 따로 파싱하는 표 셀 안의 목록도 이런 중괄호를 같은 방식으로 남깁니다. 컨테이너 제목은 VitePress가 인라인 Markdown으로 렌더링하므로 역슬래시 이스케이프도 읽고, 콜아웃 제목은 VitePress가 쓴 그대로 페이지에 넣습니다.

변환한 트리가 remark 계열과 같은 의미를 갖도록 네 가지를 처리합니다.

- markdown-it이 각 셀의 인라인 스타일로만 알려 주는 열 정렬을 표 노드의 `align` 배열로 모읍니다.
- 제목 퍼머링크는 정규화보다 먼저, 토큰을 변환하는 시점에 `data.cudoc.kind: "permalink"`로 표시하므로 제목 본문을 읽는 모든 변환이 이를 제외할 수 있습니다. 이 퍼머링크의 `href`는 ID가 확정된 뒤에 보정합니다. 클래스가 markdown-it-anchor의 기본값 `header-anchor`인 링크만 퍼머링크로 봅니다.
- 호스트가 제목 없는 `> [!TIP]`에 자기 타입 이름을 제목으로 넣는 경우, 타입을 그대로 반복하는 제목은 제거하므로 같은 Markdown이 모든 호스트에서 같은 콜아웃이 됩니다.
- VitePress가 알림의 `[!TYPE] Title` 줄을 잘라 내고 남긴 빈 문단은 제거합니다. 그래서 제목만 있는 줄 뒤에 빈 `<p>`가 생기지 않습니다.

플러그인은 자신의 `md.core` 규칙을 맨 뒤에 추가하므로, cudoc이 읽는 시점에 네이티브 앵커, 링크, 컨테이너가 이미 토큰으로 존재합니다. 그 전에 실행되는 core 규칙들이 이를 준비합니다.

`block` 뒤의 `cudoc-fence-info`는 markdown-it-attrs 같은 플러그인이 `{2,4-5}`를 떼어 내기 전에 펜스마다 쓴 그대로의 info를 보관하므로, 코드 블록의 제목과 줄은 이 사본에서 읽습니다. `linkReferences`를 주면 `inline` 앞의 `cudoc-link-references`가 페이지가 직접 정의하지 않은 공유 정의를 `env.references`에 추가합니다. 그래서 호스트가 `[text][label]`을 링크로 읽고 자기 정의와 같은 방식으로 주소를 정규화하며, `validateLink`가 거부하는 정의는 건너뜁니다.

`variables`를 주면 `text_join` 앞의 `cudoc-escaped-markers`가 변수 표지의 나머지가 뒤따르는 `\(` 이스케이프 토큰을 찾습니다. 그 토큰의 타입을 `cudoc_escaped_paren`(`ESCAPED_PAREN_TOKEN`)으로 바꾸므로 `text_join`이 이를 텍스트에 합치지 않고, 렌더 규칙은 `(`로 그립니다. 변환은 이 토큰과 이 토큰이 든 이미지 대체 텍스트를 `ESCAPED_VARIABLE_PAREN`으로 읽으므로, 정규화가 표지를 글자로 둡니다([문서 옵션](./document.ko.md#문서-옵션)). 원문에 U+FDD0이 있는 페이지는 건드리지 않습니다.

호스트는 이 규칙보다 먼저 모든 제목을 slug로 바꾸는데, 이때는 cudoc이 `(#id)`에서 확정하는 ID를 알지 못합니다. 그래서 명시 ID가 없는 제목에 호스트가 준 ID는 정규화하는 동안 따로 보관해 중복 검사가 문서에 적힌 ID만 보게 하고, 정규화가 끝나면 이미 쓰인 ID를 피해 번호를 붙여 되돌려 놓습니다. `## Intro (#setup)` 다음에 `## Setup`이 오면 다른 호스트와 마찬가지로 `setup`과 `setup-1`이 됩니다.

정규화가 끝나면 규칙은 확정된 제목 ID와 제목 문구를 호스트의 `heading_open` 토큰에 다시 기록하며, 이 동작이 호스트의 제목 앵커와 목차를 일치시킵니다. 확정된 ID가 없는 제목은 호스트에 맡기고, cudoc 출력의 퍼머링크 `aria-label`은 쓴 그대로의 제목이 아니라 확정된 제목 문구를 담습니다. `env.cudoc`은 규칙이 실행된 뒤 `{ tree, source, diagnostics }`를 저장하고, `onDocument`는 임베드 확장 전 복제한 트리를 받습니다.

페이지는 두 층으로 렌더링됩니다. 먼저 호스트가 cudoc이 없을 때와 똑같이 자기 토큰 스트림을 렌더링하므로, VitePress가 `<script setup>`과 `<style>`을 페이지 컴포넌트로 옮기는 일이나 dead link 검사를 위해 링크를 기록하는 일처럼 렌더링 시점의 작업은 한 번만 일어납니다. 이어서 cudoc이 정규화된 문서를 렌더링하면서, 바꾸지 않은 `fence`, `code_block`, `html_block`마다 호스트의 출력을 되돌려 놓습니다. 그래서 문법 강조, 줄 번호, 복사 버튼, 스니펫 import가 유지되고, 호스트가 아무것도 출력하지 않은 HTML 블록은 그대로 비어 있습니다.

임베드로 들어온 코드 블록에는 호스트 토큰이 없으므로 언어와 meta로 토큰을 새로 만들어 호스트의 fence 규칙에 넘기며, 그래서 페이지와 같은 문법 강조와 복사 버튼을 받습니다. 메타는 작성한 그대로 수집했으므로, markdown-it-attrs가 원본의 info에서 떼어 낸 줄 강조 표시도 사본에 이어집니다. `cudoc-embed`와 `cudoc-pagebreak` 펜스는 cudoc이 그 자리에 다른 것을 두므로, 수집할 때도 페이지를 렌더링할 때도 호스트의 fence 규칙에 넘기지 않습니다.

`[[toc]]` 목차, 수식, 각주처럼 변환이 매핑하지 않는 토큰은 전체 토큰 목록과 함께 호스트의 규칙으로 렌더링하므로, 이웃 토큰을 읽는 규칙도 그대로 동작합니다. 블록은 확정된 제목 ID와 문구가 호스트 토큰에 기록된 뒤에 렌더링하므로, `## Install (#setup)`에 대한 목차 항목은 `#setup`으로 연결되고 `Install`로 읽힙니다.

조립하기 전에 페이지 트리를 호스트에 맞게 [표현](./document.ko.md#표현)하므로, 제목이 있는 코드 블록은 호스트의 출력을 감싸는 프레임을 받습니다. 수집은 그 전에 트리를 저장합니다. `env.cudocRendered`에는 페이지를 렌더링할 때 반환하는 HTML을 저장합니다.

사이트가 페이지를 렌더링하는 동안 정규화가 보고하는 진단(등록하지 않은 콜아웃 타입, ID가 같은 두 제목 등)은 `onDiagnostic(diagnostic, documentId)`로 전달되며, 기본값은 `<adapter>: <문서 ID>:<줄>: <code>: <message>` 형식의 `console.warn` 한 줄입니다.

호스트는 frontmatter를 뺀 페이지를 렌더러에 넘기므로, `library`에 그 페이지가 있으면 위치를 수집한 파일의 첫 줄부터 세도록 옮기고, 없으면 frontmatter 다음 줄부터 셉니다. 수집은 컴파일한 문서와 함께 진단을 반환하므로, 수집 중에는 여기로 보고하지 않습니다.

일반 렌더링에서 동기 컴파일러가 남아 있는 라이브러리는 임베드를 그 자리에서 해석하고, 컴파일러 없이 로딩한 라이브러리는 `expandPreparedEmbeds`로 `embeds.json`을 읽습니다. 임베드가 있는 페이지에 `library`가 없으면 `build documents and provide library before rendering embeds`로 실패합니다. 준비 블록이 없는 코드 블록은 [준비된 임베드 접합](#준비된-임베드-접합)과 같이 실패합니다.

페이지는 수집한 원문이어야 합니다. 수집한 텍스트를 markdown-it이 읽는 방식대로 읽었을 때 렌더러가 받은 텍스트로 끝나고 그 앞에는 비어 있어도 되는 frontmatter와 그 앞의 바이트 순서 표시(BOM)만 있어야 합니다. 그렇지 않으면 렌더링이 `stale collected source <id>; recollect documents`로 실패합니다. 페이지가 VitePress의 `<!--@include: ...-->`로 다른 파일을 끌어오면 대신 그 사실을 알리는 오류가 납니다. 수집은 include를 전개하지 않으므로 그런 페이지의 임베드는 대응시킬 수 없기 때문입니다.

`createHostCompiler`는 `env.cudocCollect: true`로 렌더링해 임베드 확장을 생략합니다. frontmatter와 정규화가 보고한 진단을 파일 기준으로 되돌린 위치와 함께 반환하며, `md`에 어댑터가 먼저 설치되어 있어야 합니다. React `.mdx`는 거부합니다. 치환에도 같은 설정의 렌더러를 사용합니다.

위치는 frontmatter 처리 후 파일 기준으로 되돌리는데, 본문을 원문의 끝부분으로 보므로 본문과 같은 글자를 담은 frontmatter 필드가 있어도 위치가 밀리지 않습니다. markdown-it은 파싱하기 전에 모든 `\r\n`과 단독 `\r`을 `\n`으로, NUL을 U+FFFD로 읽습니다. 그래서 같은 방식으로 읽은 원문에서 본문을 찾고, 각 offset에 그 앞에 있는 `\r\n`의 `\r` 수만큼 더해 원문 스냅샷과 절 범위가 자르는 파일 자체의 텍스트 기준으로 되돌립니다. 줄 번호는 두 텍스트에서 같습니다.

`markdownItText(source)`가 이렇게 읽는 함수입니다. `text`는 markdown-it이 읽는 방식대로 읽은 원문이고, `toSource`는 `text` 안의 offset을 `source` 기준으로 되돌리므로, 원문을 `state.src`와 비교하는 어댑터가 사용할 수 있습니다.

## VitePress와 Eleventy

두 패키지 모두 기본 markdown-it 플러그인과 `createDocumentCompiler(md)`를 내보내며 `cudoc-markdown-it`에 위임합니다. `VitePressOptions`와 `EleventyOptions`는 모두 `HostPluginOptions`입니다. 소스: [VitePress](../../packages/cudoc-vitepress/src/index.ts), [Eleventy](../../packages/cudoc-eleventy/src/index.ts).

```ts
// 기본 플러그인: md.use(cudocVitePress, options) 또는 md.use(cudocEleventy, options)
createDocumentCompiler(md: MarkdownIt): DocumentCompiler
createMarkdownRenderer( // cudoc-eleventy 전용
  options?: EleventyOptions,
  configure?: (md: MarkdownIt) => void,
): MarkdownIt
```

| 호스트    | 사이트와 수집기가 공유하는 렌더러           | 문서 ID                                               | 호스트 정의                                                                     |
| --------- | ------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------- |
| VitePress | `vitepress`의 `createMarkdownRenderer`      | 읽은 파일. `env.realPath`, `path`에서 구합니다        | `<Badge>` 토큰 변환, `resolveInlineAttributes`, `textReferences`, `compilerEnv` |
| Eleventy  | `cudoc-eleventy`의 `createMarkdownRenderer` | `env.page.filePathStem`, 날짜가 든 이름은 `inputPath` | gray-matter 규칙에 따른 frontmatter 분리, 재작성 소스 검사                      |

VitePress는 제공하는 페이지 경로를 `env.relativePath`에 넣는데, `rewrites`와 동적 라우트에서는 이 값이 페이지를 읽은 파일과 다르고, 수집은 문서를 파일 기준으로 이름 붙입니다. 그래서 어댑터는 두 값이 다르면 원본 디렉터리(`env.path`에서 `env.relativePath`를 뺀 부분) 아래의 `env.realPath`에서, 같으면 `env.relativePath`에서 `.md`를 뗀 값을 ID로 씁니다. 경로가 바뀐 페이지도 수집된 문서 기준으로 임베드를 해석합니다.

VitePress는 일부 링크를 인라인 렌더링 시점에 확정하므로 정의에 `resolveInlineAttributes`를 설정하고, 파이프라인이 토큰 사본을 렌더링해 URL을 얻으면서 원본 토큰에 base 경로가 두 번 적용되는 것을 방지합니다. `badge`가 호스트 문법을 받는 동안 `token` 훅은 정적인 `<Badge type="tip" text="1.0" />`을 `text` 속성만 읽어 cudoc 배지로 변환하며, Vue 바인딩이 붙은 배지는 컴포넌트가 실행되기 전까지 문구를 알 수 없으므로 원본 HTML로 남깁니다. 지원하는 정적 컨테이너, 링크, 배지를 처리하고 동적 Vue 표현식은 평가하지 않습니다.

Eleventy는 페이지 데이터 객체를 markdown-it env로 전달하고 markdown-it보다 먼저 gray-matter로 frontmatter를 제거하므로, 정의에서 `documentId`와 `frontmatter`를 모두 제공합니다. 임베드가 있는 페이지를 env에 Eleventy 페이지 데이터 없이 렌더링하면 `the markdown-it env carries no Eleventy page data`로 실패하고, `page.filePathStem`이 없으면 그 값을 알리며 실패합니다.

어댑터는 gray-matter에 의존하지 않습니다. Eleventy의 기본 frontmatter 옵션에서 gray-matter가 따르는 규칙대로 파일을 나누므로 수집 단계에서도 Eleventy가 렌더링하는 것과 같은 본문을 렌더링합니다. 바이트 순서 표시(BOM)를 제거하고, 파일 맨 앞의 `---`로 블록을 열되 `----`는 블록으로 보지 않으며, 여는 줄의 나머지를 언어로 읽습니다. 블록은 `---`로 시작하는 첫 줄에서 닫히고, 그 뒤의 줄바꿈 하나를 뺍니다.

사이트가 `setFrontMatterParsingOptions`로 요약(excerpt)이나 다른 구분자를 지정하면 Eleventy는 수집 단계와 다른 본문을 렌더링합니다. 다른 기본 언어를 지정한 사이트에서는 언어를 표기하지 않은 블록을 Eleventy는 그 언어로 읽지만 수집은 YAML로 읽습니다.

데이터는 다른 호스트에서 frontmatter를 읽을 때처럼 `yaml`을 사용해 YAML 1.2로 읽으므로, 날짜는 작성한 텍스트 그대로 남고 `<<`는 병합이 아닌 일반 키로 읽힙니다. YAML(`---yaml`이나 `---yml`로 표기한 경우 포함)과 `---json`을 읽으며, Eleventy의 `---js`를 비롯한 다른 언어는 읽으려면 실행해야 하므로 파일 경로를 알리며 실패합니다. 매핑이 아닌 frontmatter도 마찬가지로 실패합니다.

`createMarkdownRenderer`는 Eleventy 자체 렌더러 기본값(`html: true`, 들여쓰기 코드 블록 비활성화)을 적용하고 사이트의 `configure` 콜백을 실행한 뒤 cudoc을 마지막에 설치하므로, 사이트가 등록한 fence 렌더러를 감싸게 됩니다. 네이티브 문법은 사이트가 등록한 플러그인에서 나오므로 `{#id}`에는 `markdown-it-attrs`, `::: warning 제목`에는 `markdown-it-container`가 필요합니다. 기본 export는 markdown-it 플러그인입니다. `eleventyConfig.addPlugin`에 넘기면 Eleventy 설정 객체를 받게 되므로 `this is a markdown-it plugin, not an Eleventy plugin` 오류를 발생시키며 `setLibrary`를 쓰라고 안내합니다.

사이트 설정 두 가지는 권고가 아니라 계약입니다.

- `markdownTemplateEngine: false`. `page.rawInput`을 markdown-it이 읽는 방식대로 읽은 텍스트(그래서 `\r\n` 줄 끝도 일치합니다)가 markdown-it이 받은 텍스트와 다르면, 다른 엔진이 소스를 이미 다시 쓴 것으로 보고 어댑터가 오류를 발생시키기 때문입니다.
- 제목을 감싸지 않고 제목 안쪽에 삽입하는 제목 퍼머링크. 제목을 감싸는 퍼머링크는 cudoc이 `(#id)` 앵커를 읽는 제목 본문을 제목 밖으로 옮겨 버리기 때문입니다. 이 퍼머링크는 markdown-it-anchor의 기본 클래스 `header-anchor`도 유지해야 하며, cudoc은 그 클래스로 퍼머링크를 제목 글자와 구별합니다.

임베드된 내용은 호스트의 토큰이 아니라 cudoc의 트리에 접합되므로, 목차가 얼마나 완전한지는 목차가 무엇을 읽는지에 달려 있습니다. VitePress 기본 테마는 브라우저에서 렌더링된 제목으로 개요를 만들므로, ID를 유지하는 임베드된 제목이 개요에 들어갑니다. 페이지 안의 `[[toc]]`는 호스트의 토큰으로 렌더링되므로 페이지 자신의 제목만 나열합니다. Eleventy에는 자체 목차가 없습니다. markdown-it 규칙으로 만드는 목차는 페이지 자신의 제목만 보고, 렌더링된 HTML로 만드는 목차는 임베드된 제목도 봅니다.

렌더러 수명은 각 수집기([VitePress](../../examples/vitepress/collect.mjs), [Eleventy](../../examples/eleventy/collect.mjs))를, 경로 설정은 각 호스트 가이드([VitePress](../vitepress.ko.md), [Eleventy](../eleventy.ko.md))를 참고합니다.

## 내보내기

`cudoc-export`의 `buildSite`는 수집 결과의 HTML 출력, 곧 사이트나 단일 페이지나 리뷰 페이지를, 페이지를 나누는 형식과 공유하는 출력 계획 하나에서 씁니다. 소스, import: [site.ts](../../packages/cudoc-export/src/site.ts), `cudoc-export`.

```ts
type SiteLinkMode = "relative" | "host" | "none"
type HtmlMode = "site" | "standalone" | "annotate"

buildSite(options: SiteOptions): SiteResult

type SiteResult = {
  outDir: string
  documentCount: number // 이번 실행이 쓴 페이지 수
  libraryDir: string
  files: string[] // 빌더가 직접 쓴 파일, outDir 기준 상대 경로, 정렬됨
  diagnostics: (NavigationDiagnostic | MissingTargetDiagnostic)[]
  dependencies: SiteDependency[] // 단일 페이지에서만, 문서, 종류, url 순으로 정렬
  omitted: OmittedDocument[]
}

type SiteDependency = {
  kind: "remote" | "file" | "page"
  document: string
  url: string // 문서에 쓴 그대로
}

type OmittedDocument = {
  document: string
  reason: "private" | "not-in-navigation"
}

type NavigationDiagnostic = {
  code:
    | "missing-translation"
    | "unmatched-navigation-order"
    | "unmatched-navigation-exclude"
  message: string
  document: string // 문서 ID, 또는 항목을 적은 위치
}
```

`SiteOptions`는 `DocumentOptions`에 아래 필드를 추가합니다. `SiteOptions`, `SiteResult`, `SiteDependency`, `SiteLink`, `SiteLinkMode`, `HtmlMode`, `OmittedDocument`, `AnnotateOptions`, `StandaloneOptions`, `NavigationOption`, `NavigationSpec`, `NavigationItem`, `NavigationTitle`, `NavigationDiagnostic`, `LocaleOption`, `UiStrings`는 공개 타입이며 반환 경로는 절대 경로입니다. `siteStyles`는 기본 CSS 문자열입니다. 아래 필드도 수집 옵션도 아닌 키를 넘기면 그 키를 밝힌 오류가 납니다. `mode: "annotate"`로 대체된 `annotations`를 넘기면 오류 메시지가 대체할 옵션을 알립니다.

`files`는 빌더가 직접 쓴 파일을 나열합니다. 페이지, `cudoc.css`, `css` 파일과 그 파일이 불러오는 것, 스크립트, `sitemap.xml`, 인쇄 HTML입니다. 루트에서 복사한 이미지와 파일, 표지 이미지, 마운트한 폴더는 그 옆에 쓰지만 목록에는 없습니다.

패키지 루트는 다른 형식과 리뷰 메모가 쓰는 상수와 타입도 공개합니다.

| 공개 항목                                                                                             | 내용                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANNOTATION_SCRIPT`, `ANNOTATION_STYLESHEET`, `THEME_SCRIPT`                                          | 예약된 파일 이름 `cudoc-annotations.js`, `cudoc-annotations.css`, `cudoc-theme.js`입니다. [주석](#주석)과 [테마 전환](#테마-전환)을 참고합니다.                            |
| `CONTENT_SECURITY_POLICY`                                                                             | 스크립트를 싣는 페이지가 `<meta http-equiv="Content-Security-Policy">`에 넣는 정책 문자열입니다.                                                                           |
| `ANNOTATION_CONTEXT`, `EMBEDDED_DATA_ID`, `FRAGMENT_KEY`                                              | 메모 파일의 `@context` URL, 저장한 사본의 메모 블록 id(`cudoc-annotations-data`), 공유 토큰의 프래그먼트 키(`cudoc-notes`)입니다.                                          |
| `parseCollection(input: unknown, generator = "unknown"): AnnotationCollection`                        | [주석](#주석)에서 설명하는 대로 메모 파일을 읽습니다. `generator`는 생성기를 적지 않은 파일에 채웁니다. 잘못된 입력은 이름이 `AnnotationFormatError`인 `Error`를 던집니다. |
| `Annotation`, `AnnotationCollection`                                                                  | 메모 하나와 메모 파일의 타입입니다.                                                                                                                                        |
| `DesignTokens`, `DesignTokenOverrides`                                                                | 해석한 토큰과 `tokens` 옵션의 타입입니다.                                                                                                                                  |
| `PageOptions`, `PageGeometry`, `PageLength`, `RunningText`, `ResolvedGeometry`, `ResolvedPageOptions` | `page` 옵션의 타입과 `resolvePageGeometry`, `resolvePageOptions`의 반환 타입입니다. [페이지를 나누는 출력](#페이지를-나누는-출력)을 참고합니다.                            |

| 옵션             | 타입 / 기본값                                                              | 계약                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sourceRoot`     | `string`; `sourceRoot`, `roots` 중 하나 필수                               | 라이브러리 최상위에 놓이는 소스 디렉터리 하나이며 `roots: [{ dir }]`의 축약형입니다. 자산 해석과 출력 보호에 쓰므로 `library`를 지정해도 필요합니다.                                                                                                                                                                                                                         |
| `roots`          | `SourceRoot[]`; `sourceRoot`, `roots` 중 하나 필수                         | 문서가 있는 디렉터리들과 각각의 기준 경로입니다. `library`와 함께 쓰면 라이브러리를 수집한 기준 경로와 같아야 합니다.                                                                                                                                                                                                                                                        |
| `exclude`        | `string[]`, 수집 전용                                                      | 문서가 아닌 파일이며 수집에 전달합니다. [수집](./node.ko.md#수집)을 참고합니다.                                                                                                                                                                                                                                                                                              |
| `private`        | `string[]`, 수집 전용                                                      | 수집은 하되 내보내지 않는 문서이며 수집에 전달합니다. 비공개 문서는 어느 형식에서도 렌더링되지 않으며, `navigation`이나 `home`, `documents`에 비공개 문서를 적으면 오류입니다.                                                                                                                                                                                               |
| `imageSizes`     | `boolean`, `false`, 수집 전용                                              | 라이브러리 옆에 로컬 이미지마다 픽셀 크기를 적은 `images.json`도 쓰며 수집에 전달합니다. [수집](./node.ko.md#수집)을 참고합니다.                                                                                                                                                                                                                                             |
| `externalPaths`  | `string[]`, `[]`                                                           | 같은 호스트에서 다른 애플리케이션이 담당하는 루트 상대 접두어(`/sdk` 등)입니다. 그 아래로 가는 링크는 외부로 봅니다. `relative`와 `host`에서는 쓴 그대로 두고 `none`에서는 제거하며, 해석하거나 복사하지 않습니다.                                                                                                                                                           |
| `embedLinks`     | `"route"` 또는 `"relative"`, 수집 전용                                     | 수집할 때 임베드의 문서 링크 표기를 정합니다. 기본값은 `"route"`입니다.                                                                                                                                                                                                                                                                                                      |
| `extractors`     | `Record<string, TableExtractor>`, 수집 전용                                | 임베드 표가 부를 수 있는 셀 추출기이며 수집에 전달합니다. [임베드](./node.ko.md#임베드)를 참고합니다.                                                                                                                                                                                                                                                                        |
| `embedPresets`   | `Record<string, EmbedPreset>`, 수집 전용                                   | 펜스가 `preset: 이름`으로 부르는, 이름 붙인 임베드 설정이며 수집에 전달합니다. [임베드](./node.ko.md#임베드)를 참고합니다.                                                                                                                                                                                                                                                   |
| `outDir`         | 필수 `string`                                                              | 소스, 라이브러리, 자산, 마운트 루트와 분리한 전용 출력 경로입니다.                                                                                                                                                                                                                                                                                                           |
| `title`          | `string`, `"Documentation"`                                                | 사이트 머리말과 페이지 제목 접미사입니다.                                                                                                                                                                                                                                                                                                                                    |
| `mode`           | `HtmlMode`, `"site"`                                                       | `site`는 공유 스타일시트, 탐색, 홈, 인쇄 HTML과 함께 게시하는 모든 페이지를 쓰고, `standalone`은 [단일 페이지](#단일-페이지)를 쓰며, `annotate`는 `annotate.target`에 따라 단일 페이지나 사이트에 메모 런타임을 싣습니다.                                                                                                                                                    |
| `annotate`       | `AnnotateOptions`, `{}`                                                    | `target`(기본값 `"file"` 또는 `"hosted"`), `reviewId`(`hosted`에서 필수, 영문자나 숫자로 시작하는 64자 이하의 영문자, 숫자, `.`, `-`, `_`), `inbox`(`hosted` 전용)입니다. [주석](#주석)을 참고합니다.                                                                                                                                                                        |
| `documents`      | 선택적 `string[]`                                                          | 단일 페이지 실행이 쓸 문서이며 ID나 소스 경로로 적고, 사이트가 게시하는 문서여야 합니다. 사이트는 게시하는 페이지를 모두 쓰므로 사이트에서 지정하면 오류입니다.                                                                                                                                                                                                              |
| `strict`         | `boolean`, `false`                                                         | 단일 페이지에 `dependencies`가 하나라도 있으면 아무것도 게시하기 전에 실행을 실패시킵니다. 사이트에서 지정하면 오류입니다.                                                                                                                                                                                                                                                   |
| `missingTargets` | `"warn" \| "error"`, `"warn"`                                              | 로컬 대상을 찾지 못한 링크나 이미지입니다. `"warn"`은 모든 형식에서 링크의 글자와 이미지의 대체 텍스트를 남기고 `missing-target`을 보고하며, `"error"`는 빌드를 멈춥니다. → [내보내기 링크와 자산](#내보내기-링크와-자산)                                                                                                                                                    |
| `standalone`     | `StandaloneOptions`, `{}`                                                  | `maxAssetBytes`(5 MiB)는 본문에 넣어 쓴 자원 하나, `maxPageBytes`(20 MiB)는 단일 페이지 하나의 상한입니다. 둘 다 28 MiB 이하의 바이트 수(정수)입니다.                                                                                                                                                                                                                        |
| `home`           | 선택적 `string`                                                            | `index.html`로 쓸 문서이며 `README.md`처럼 소스 경로로 적고, 그 번역은 `index.<code>.html`이 됩니다. 언어마다 홈이 있어야 합니다.                                                                                                                                                                                                                                            |
| `header`         | `{ links?: SiteLink[]; slot?: boolean }`, `{}`                             | 사이트 제목 옆에 둘 링크와, 사용자 스크립트가 채울 빈 칸입니다. [머리글과 바닥글](#머리글과-바닥글)을 참고합니다.                                                                                                                                                                                                                                                            |
| `footer`         | 선택적 `false \| { text?: NavigationTitle; links?: SiteLink[] }`           | 각 페이지 바닥글의 내용입니다. `false`면 쓰지 않고, 지정하지 않으면 사이트 제목을 씁니다. 인쇄본의 바닥글은 `page.footer`입니다.                                                                                                                                                                                                                                             |
| `lastUpdated`    | 선택적 `(document: { id: string; source: string }) => string \| undefined` | 문서를 마지막으로 고친 날짜를 `YYYY-MM-DD`로 돌려주며, 그 페이지의 바닥글에 씁니다.                                                                                                                                                                                                                                                                                          |
| `navigation`     | `NavigationOption`, 폴더별 전체 문서                                       | 왼쪽 목록이자 사이트가 게시하는 문서입니다. [사이트 구성](#사이트-구성)을 참고합니다.                                                                                                                                                                                                                                                                                        |
| `locales`        | 선택적 `Record<string, LocaleOption>`                                      | 사이트의 언어이며 첫 언어가 기본 언어이고, 각 언어는 파일 이름 접미사로 찾습니다. [사이트 구성](#사이트-구성)을 참고합니다.                                                                                                                                                                                                                                                  |
| `toc`            | `false \| { depth?: number }`, `{ depth: 6 }`                              | 오른쪽 목차가 `depth`(2부터 6까지) 단계까지 나열할 제목입니다. `false`는 모든 페이지에서, front matter `toc: false`는 그 페이지에서만 목차 열을 뺍니다.                                                                                                                                                                                                                      |
| `css`            | 선택적 `string \| string[]`                                                | 기본 스타일시트 다음에 불러올 로컬 스타일시트이며 사이트에서는 파일로 연결하고, 단일 페이지에서는 본문에 넣어 싣습니다. HTML 표현 전용이며 CSS를 읽지 않는 형식에는 닿지 않습니다.                                                                                                                                                                                           |
| `scripts`        | 선택적 `string \| string[]`                                                | cudoc의 스크립트 다음에 읽을 로컬 JavaScript 파일이며, 사이트에서는 `cudoc-js/` 아래에 복사해 `<body>` 끝에서 `<script defer>`로 읽고 단일 페이지에서는 본문에 넣어 싣습니다. 클래식 스크립트만 쓸 수 있습니다. [사용자 스크립트](#사용자-스크립트)를 참고합니다.                                                                                                            |
| `connect`        | 선택적 `string[]`                                                          | 페이지의 스크립트가 요청을 보낼 수 있는 곳이며, `'self'` 같은 Content-Security-Policy 출처를 `connect-src 'none'` 대신 정책에 씁니다. `scripts`나 `themeSwitch`가 있어야 하고, `mode: "annotate"`에서는 거부합니다. [사용자 스크립트](#사용자-스크립트)를 참고합니다.                                                                                                        |
| `sourceLinks`    | 선택적 `{ root: string; url: string }`                                     | `root` 아래에 있지만 수집하지 않은 파일로 가는 링크의 대상이며 `url` 뒤에 그 파일의 라이브러리 경로를 붙입니다. `url`은 쿼리나 프래그먼트가 없는 `http(s)` 절대 URL입니다.                                                                                                                                                                                                   |
| `mounts`         | `{ from: string; to: string }[]`, `[]`                                     | 출력의 `to` 아래로 복사할 디렉터리이며 `from` 안으로 가는 링크는 그 복사본을 가리킵니다. `relative` 링크를 쓰는 사이트 전용입니다.                                                                                                                                                                                                                                           |
| `tokens`         | 선택적 `DesignTokenOverrides`                                              | 기본 토큰 위에 그룹마다 한 단계씩 병합하는 재정의이며 모든 출력 형식이 함께 읽습니다. 기본값에 없는 그룹이나 키는 그 이름을 밝힌 오류입니다.                                                                                                                                                                                                                                 |
| `page`           | 선택적 `PageOptions`                                                       | 용지, 여백, 머리글과 바닥글, 제목 앞 쪽 나누기, 링크 주소 인쇄입니다. [페이지를 나누는 출력](#페이지를-나누는-출력)을 참고합니다.                                                                                                                                                                                                                                            |
| `volume`         | 선택적 `VolumeOptions`                                                     | 묶은 파일의 이름, 표지, 목차, 순서입니다. [페이지를 나누는 출력](#페이지를-나누는-출력)을 참고합니다.                                                                                                                                                                                                                                                                        |
| `libraryDir`     | `string`, `path.join(path.dirname(outDir), ".cudoc", "documents")`         | `library`가 없을 때의 수집 출력이며 `library`를 지정하면 무시합니다.                                                                                                                                                                                                                                                                                                         |
| `library`        | 선택적 `string`                                                            | 컴파일하거나 다시 출력하지 않고 읽을 기존 수집 라이브러리 디렉터리입니다.                                                                                                                                                                                                                                                                                                    |
| `links`          | `SiteLinkMode`, `"relative"`                                               | 출력 전체의 하이퍼링크 정책입니다.                                                                                                                                                                                                                                                                                                                                           |
| `hostUrl`        | 선택적 `string`, `"host"`에서 필수                                         | 기본 경로를 포함한 HTTP(S) 절대 배포 URL입니다. 인증정보, 쿼리, 프래그먼트를 허용하지 않으며 마지막 `/`를 정규화합니다.                                                                                                                                                                                                                                                      |
| `siteUrl`        | 선택적 `string`                                                            | 내보낸 사이트를 게시하는 기본 경로 포함 HTTP(S) 절대 URL이며 `hostUrl`과 같은 방식으로 검증하고, `site`가 아닌 `mode`와 함께 지정하면 오류입니다. 페이지마다 그 아래의 주소를 `<link rel="canonical">`로 밝히고, 다른 언어 버전이 있는 문서 페이지는 `<link rel="alternate" hreflang>`로 나열하며(생성된 홈에는 없음), `sitemap.xml`이 모든 페이지를 쓴 순서대로 나열합니다. |
| `assetDirs`      | `string[]`, `[]`                                                           | 루트 다음 순서대로 탐색할 URL 루트 자산 디렉터리입니다. `library`가 없으면 수집에도 넘기며, 수집은 `imageSizes`를 위해 이 디렉터리에서 이미지 크기를 읽습니다([수집](./node.ko.md#수집)).                                                                                                                                                                                    |
| `renderOptions`  | 선택적 `RenderOptions`                                                     | HTML 컴포넌트 콜백과 코드 강조 재정의입니다. [렌더링](./document.ko.md#컴포넌트와-렌더링)을 참고합니다.                                                                                                                                                                                                                                                                      |
| `separator`      | `string`, 앞뒤에 공백을 둔 U+00B7                                          | 페이지와 인쇄 파일 제목에서 문서 제목과 사이트 제목 사이, 그리고 검토 메모 머리말에서 작성자와 시각 사이에 넣을 글자이며, 빈 문자열은 오류입니다                                                                                                                                                                                                                             |
| `themeSwitch`    | `boolean`, `false`                                                         | 머리글에 라이트와 다크 중에서 고르는 메뉴를 더하며, 고르기 전에는 시스템 설정을 보여 주고 선택을 브라우저에 기억합니다. [테마 전환](#테마-전환)을 참고합니다.                                                                                                                                                                                                                |

동기 생성기는 두 입력 경로를 제공합니다.

1. `library`가 없으면 `host: "html"`로 `libraryDir`에 수집하고 해당 컴파일러로 임베드를 처리합니다. 나머지 `DocumentOptions`는 수집에 적용합니다.
2. `library`가 있으면 `loadLibrary`로 읽고 저장된 트리를 복제합니다. [library.ts](../../packages/cudoc-export/src/library.ts)는 문서 ID, 원문, 코드 블록 순서에 맞춰 `expandPreparedEmbeds`로 준비된 블록을 삽입합니다. 비동기 호스트의 컴파일과 원문 치환 결과도 재컴파일 없이 사용할 수 있습니다.

수집이 설정을 소유하므로 `library`와 함께 `DocumentOptions`를 지정하면 오류입니다. `library`가 있으면 공유 라이브러리 파일은 쓰지 않습니다.

임베드 코드 블록이 있는 문서만 준비 데이터를 읽습니다. 준비 누락, 오래된 준비 데이터, 블록 누락은 오류입니다. 검증 기준은 저장된 원문 스냅샷과 manifest 지문이며 모든 현재 소스 파일을 스냅샷과 비교하지는 않습니다. 소스, 경로, 컴파일러가 바뀌면 다시 수집하고 준비해야 합니다. `library`를 지정하면 반환값의 `libraryDir`는 해당 입력 경로입니다.

렌더링은 각 문서를 `html`로 [표현](./document.ko.md#표현)한 사본에 `renderDocument`와 기본 highlight.js를 사용하므로, 제목이 있는 코드 블록은 제목 아래에 감싸지고, 탭 그룹은 라디오 탭으로 그려집니다. 인쇄 스타일시트는 탭 그룹을 레이블별로 모든 탭을 펼친 형태로 배치합니다. 알 수 없는 언어는 이스케이프한 코드로 표시합니다.

기본 강조기는 `data.cudoc.lines`가 줄을 표시한 블록의 모든 줄을 `<span class="line">`으로 감싸고, 표시한 줄에는 `highlighted`를 더합니다. highlight.js가 줄바꿈을 넘겨 이어 쓴 구간은 줄마다 닫았다가 다시 엽니다. `renderOptions`로 기본 렌더링 옵션을 재정의하고 명시적인 컴포넌트 콜백을 전달합니다.

탐색과 페이지의 제목은 [`documentTitle`](./document.ko.md#페이지-메타데이터)이 정합니다. frontmatter `title`을 쓰고, 없으면 첫 제목의 글자를, 그것도 없으면 문서 ID를 씁니다. 비어 있지 않은 [`documentDescription`](./document.ko.md#페이지-메타데이터)은 각 페이지의 `<meta name="description">`이 됩니다. `locales`가 없으면 frontmatter `lang`이 `<html lang>`(기본 `en`)이 되고, `locales`가 있으면 [사이트 구성](#사이트-구성)에서 설명하듯 파일 이름이 언어를 정합니다. 생성기는 페이지 틀을 더하고, 홈 문서가 없는 언어에는 랜딩 페이지를 만듭니다.

`siteStyles`는 토큰으로 구성되며 테마를 인식하는 스타일시트입니다. [design/tokens.ts](../../packages/cudoc-export/src/design/tokens.ts)의 객체에서 `buildStyles(tokens)`가 생성하며, `designTokens`, `resolveTokens`, `buildStyles`를 공개하고 `siteStyles`는 기본값으로 만든 결과입니다. 속성 선언과 highlight.js 색상 규칙 네 벌을 그 객체에서 생성하고, `__tests__/styles.test.ts`가 결과를 바이트 단위 골든 픽스처와 대조합니다.

팔레트는 무채색입니다. 라이트는 흰 바탕의 회색, 다크는 완전한 검은 바탕의 회색이며 강조색은 검은색 또는 흰색이고, 경고, 위험 색과 주석을 뺀 코드 색만 색조를 유지합니다. 색만으로는 링크를 구분할 수 없으므로 본문 링크에 밑줄을 긋고, 호스트가 제목에 붙이는 고정 링크, 내비게이션 목록, 인쇄 목차의 링크에는 긋지 않습니다.

라이트 팔레트를 `:root`의 사용자 정의 속성으로 정의하고 `prefers-color-scheme: dark`에서는 그 속성만 다시 정의하므로, 스크립트 없이 시스템 설정이 테마를 선택합니다. 인쇄 블록을 제외하면 어떤 규칙에도 색을 직접 쓰지 않으며, 두 테마 모두에서 모든 전경, 표면 조합이 WCAG AA를 충족합니다. 본문 텍스트는 4.5:1, 포커스 링은 3:1입니다.

다크 색은 `:root`와 같은 특이성으로 두 번 선언됩니다. `prefers-color-scheme: dark` 아래의 `:root:where(:not([data-theme="light"]))`와 `:root:where([data-theme="dark"])`입니다. 그래서 `<html>`의 `data-theme="light"`나 `"dark"`가 시스템 설정을 덮어쓰고 `color-scheme`도 함께 정하되, 덧붙인 스타일시트의 `:root` 규칙은 여전히 이깁니다. 이 속성을 설정하는 것은 [테마 전환](#테마-전환)이며, 그 옵션이 없으면 아무것도 설정하지 않습니다.

| 토큰 묶음    | 속성                                                                                          | 용도                                                                                                                                         |
| ------------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 표면         | `--canvas`, `--paper`, `--wash`, `--row-alt`                                                  | 페이지 바닥, 본문 표면, 코드와 패널 채움, 표의 교차 행                                                                                       |
| 텍스트       | `--ink`, `--muted`, `--faint`                                                                 | 본문 색, 보조 문장, 작은 레이블                                                                                                              |
| 선           | `--line`, `--line-soft`                                                                       | 영역 구분선과 행 구분선                                                                                                                      |
| 강조와 상태  | `--accent`, `--accent-soft`, `--warn`, `--warn-wash`, `--danger`, `--danger-wash`             | 링크와 활성 내비게이션, 그리고 콜아웃 심각도마다 대응하는 표면                                                                               |
| 코드         | `--code-keyword`, `--code-string`, `--code-comment`, `--code-number`                          | highlight.js 토큰 색                                                                                                                         |
| 타이포그래피 | `--font-sans`, `--font-mono`, `--text-xs` … `--text-3xl`, `--leading-body`, `--leading-tight` | 폰트 스택과 모듈러 스케일. Word는 `text`를 `print.baseSize` 기준으로 환산한 글자 크기와, CSS 줄 간격을 Word 자체의 1.2로 나눈 줄 간격을 사용 |
| 레이아웃     | `--space-1` … `--space-12`, `--radius`, `--measure`, `--head-h`, `--ease`                     | 4px 간격 격자, 모서리 반경, 한 줄 길이 상한, 헤더 높이, 전환                                                                                 |
| Word         | 없음: `word.sans`, `word.mono`, `word.eastAsia`, `word.paragraphSpacing` … `word.padding`     | Word 양식의 글꼴과 간격 체계. 어떤 스타일시트도 읽지 않음. [Word 양식](#word-양식) 참고                                                      |

콜아웃은 `--accent`와 `--wash`로 그리되, 타입이 심각도 표인 [design/tokens.ts](../../packages/cudoc-export/src/design/tokens.ts)의 `CALLOUT_SEVERITY`에 있으면 그 색을 씁니다. `warning`은 `--warn`과 `--warn-wash`를 씁니다. `caution`, `danger`, `error`는 `--danger`와 `--danger-wash`를 씁니다. 스타일시트의 `.cudoc-callout-<type>` 규칙을 그 표에서 생성하고 Word의 콜아웃 스타일도 같은 표를 읽으므로, 콜아웃은 모든 형식에서 같은 색입니다.

글자 크기는 고정 픽셀 루트가 아니라 브라우저의 기본 크기에서 확대, 축소하므로 독자의 글자 크기 설정을 존중합니다. `html`이 `font-size: 100%`이고 본문은 `--text-base`(0.9375rem)에 `--leading-body`(1.7)를 적용합니다. 폰트 스택은 IBM Plex Sans와 JetBrains Mono를 먼저 지정하고 플랫폼 UI 폰트와 한글 폰트로 이어지며, 어떤 폰트도 내려받지 않으므로 `file://`과 오프라인에서 그대로 동작합니다. 본문은 `--measure`(72ch)로 한 줄 길이를 제한하고, 제목과 표, 코드 블록, 콜아웃은 본문 열 전체 폭을 사용합니다.

페이지 구조는 고정 헤더와 고정 문서 사이드바, 제목 목차가 그 열 양옆에 놓인 형태이며 1024px에서 두 열, 768px에서 한 열로 접힙니다. 사이드바와 목차는 안에서 스크롤하되 오버스크롤을 가두지 않으므로, 짧거나 끝까지 스크롤된 열에서 시작한 휠과 스와이프는 페이지를 스크롤합니다.

768px에서 한 열이 되면 사이드바는 왼쪽 아래의 둥근 버튼이 페이지 위에 여는 패널이 되고, 내비게이션 대상과 메뉴 항목의 높이가 2.75rem으로 커집니다. 버튼은 메뉴 막대만 보여 주며, 버튼의 이름인 `menu` 문구는 보이지 않게 페이지에 남습니다.

같은 막대가 머리글 제목 앞의 2.75rem 정사각형에도 있어 같은 패널을 열며, 이름은 체크박스가 가지므로 보조 기술에는 숨깁니다. 두 버튼과 배경, 패널의 닫기 줄은 머리글과 레이아웃 사이에 쓴 체크박스의 레이블이라 스크립트가 필요하지 않습니다. 터치 화면에서는 `summary`가 2.75rem 이상의 높이를 갖고, 목록 항목의 체크박스는 한 줄에서 2.75rem을 차지합니다.

열린 패널은 왼쪽 가장자리에 고정되며 화면 높이 전체와 `min(86vw, 22rem)`의 폭으로 머리글과 리뷰 런타임 위에 놓입니다. 패널은 오버스크롤을 가둔 채 안에서 스크롤하고, 긴 단어를 줄바꿈합니다(`overflow-wrap: anywhere`).

`html:has(.cudoc-nav-toggle:checked)`는 Chrome 105, Firefox 121, Safari 16 이상에서 휠과 스와이프가 패널 뒤의 페이지를 스크롤하지 못하게 하며, 그 페이지의 스크롤 막대 자리는 그대로 둡니다. 그보다 오래된 브라우저에서는 페이지가 스크롤됩니다. 다른 페이지를 열면 패널이 닫히고, 체크박스는 `autocomplete="off"`로 쓰므로 뒤로 가기가 체크된 상태를 되살리지 않습니다. Tab은 여전히 포커스를 뒤의 페이지로 옮길 수 있고 Escape는 패널을 닫지 않으며, 둘 다 스크립트가 필요합니다. → [사용자 스크립트](#사용자-스크립트)

표는 전체 테두리 격자 대신 가로 구분선과 교차 행 배경, 레이블 형태의 머리글, 고정폭 숫자를 사용하며 페이지를 넓히지 않고 가로로 스크롤합니다. 상호작용 상태는 `--ease`로 전환하고 `prefers-reduced-motion`에서는 1ms로 줄어듭니다.

`css` 파일은 이 스타일 다음에 불러오므로 규칙을 다시 쓰지 않고 속성만 재정의해서 디자인을 바꿉니다. 형식을 가로질러 유지해야 하는 변경은 `tokens`로 지정합니다. `tokens`는 데이터여서 CSS를 쓰지 않는 작성기도 같은 객체를 읽지만, `css`는 스타일시트를 불러오는 출력에만 닿습니다. `resolveTokens`는 그룹마다 한 단계씩 병합하므로 색 하나를 재정의해도 나머지 팔레트가 유지되며, 폰트 스택은 병합하지 않고 통째로 교체합니다. `--radius`, `--measure`, `--head-h`, `--ease`, 다크 팔레트는 CSS 밖에 대응물이 없습니다.

인쇄 블록은 헤더와 두 내비게이션 열을 숨기고, 줄 길이 제한을 해제하며, 본문 색을 그대로 둡니다. 표 머리글은 페이지마다 반복하고, 쪽 폭보다 긴 코드 줄은 모든 쪽을 축소해 맞추는 대신 줄을 바꿉니다. 옵션에 따라 달라지는 규칙은 [페이지를 나누는 출력](#페이지를-나누는-출력)에서 설명하는 별도의 인쇄 스타일시트 `cudoc-print.css`에만 더해지므로, 옵션이 사이트 자체의 인쇄 블록을 바꾸는 일은 없습니다.

### 사이트 구성

실행은 무엇이든 쓰기 전에 라이브러리와 옵션으로 출력 계획을 한 번 계산하고, 모든 형식이 그 계획을 읽습니다. 소스: [plan.ts](../../packages/cudoc-export/src/plan.ts), [navigation.ts](../../packages/cudoc-export/src/navigation.ts), [locales.ts](../../packages/cudoc-export/src/locales.ts), [design/shell.ts](../../packages/cudoc-export/src/design/shell.ts).

계획에는 게시하는 문서 집합(탐색이나 `hidden`이 나열하는 문서와 홈)과, 빠지는 문서가 그 이유와 함께 들어 있습니다. 언어별 탐색과 홈, 문서별 출력 경로, 이번 실행이 쓰는 문서, 묶은 파일의 구성 문서와 순서도 들어 있습니다. 그래서 한 형식이 빼는 문서를 다른 형식이 게시하는 일은 없습니다. 비공개 문서는 게시하지 않습니다. 탐색에도 `hidden`에도 없는 문서는 `not-in-navigation`으로 빠지며, `relative`에서는 그 문서로 가는 링크가 오류입니다.

**탐색.** `NavigationOption`은 YAML 파일 경로나 항목 목록, 또는 `NavigationSpec`입니다.

```ts
type NavigationOption = string | NavigationItem[] | NavigationSpec
type NavigationSpec = { items: NavigationItem[]; hidden?: string[] }
type NavigationTitle = string | Record<string, string> // 언어 코드별 텍스트
type NavigationItem =
  | string // "guide.md"는 문서, "guides"는 폴더, "."는 컬렉션 전체
  | {
      folder: string
      title?: NavigationTitle
      page?: string // README.md처럼 폴더 안의 문서
      exclude?: string[] // 폴더 기준 glob
      order?: string[] // 앞에 둘 이름이나 제목; "..."는 한 번만, 나머지 전부
      depth?: number // 1부터: 그룹으로 그릴 단계 수
      collapsed?: boolean
    }
  | { title: NavigationTitle; items: NavigationItem[]; collapsed?: boolean }
  | { title: NavigationTitle; url: string } // http(s) 또는 mailto
```

YAML 파일은 중복 키를 거부하며 읽고, 파일이나 그 항목의 오류는 `file:line`으로 위치를 밝힙니다. 설정 안에 적은 항목은 `navigation[2].items[0]`처럼 경로로 위치를 밝힙니다.

문서는 `.md`나 `.mdx`를 붙여 적으며 번역 키로 찾으므로, 기본 언어 파일 이름 하나가 모든 번역을 가리킵니다. 확장자가 없는 이름은 폴더입니다. 폴더 항목이 문서를 가리키면 문서 표기를 알려 주는 오류가 나고, 문서 항목이 아무것도 가리키지 않아도 오류가 납니다.

항목은 두 번에 걸쳐 해석합니다. 먼저 명시적인 항목, 곧 파일 항목과 폴더의 `page`와 `hidden` 파일이 각자의 문서를 차지합니다. 두 번 차지된 문서는 두 위치를 모두 밝힌 오류이고, 비공개 문서는 오류입니다.

그다음 각 폴더가 자기 안에 남은 문서를 나열합니다. 이미 차지된 문서, 나열된 폴더를 대표하는 페이지, 더 구체적으로 나열된 폴더가 나열하는 문서, `exclude`와 일치하는 문서는 빠집니다. `exclude`의 glob은 폴더 안의 경로와 그 상위 폴더 경로마다 맞춰 보므로, `drafts`라고 쓰면 하위 폴더 하나가 통째로 빠지고, `index.md`라고 쓰면 폴더를 대표할 페이지가 빠집니다.

폴더 안에서는 [`resolveTree`](./node.ko.md#임베드)가 트리를 읽는 방식처럼 `X.md`가 폴더 `X/`를 대표하고, 없으면 `X/index.md`가 대표하며, 컬렉션 자체의 `index.md`는 `.`를 대표합니다. `README.md`는 `page`가 지정하지 않는 한 아무 폴더도 대표하지 않습니다. 대표하는 문서가 없는 폴더는 폴더 이름을 단 그룹으로 남깁니다. 폴더를 녹여 없애는 메뉴는 독자가 위치를 잃게 만들기 때문입니다.

폴더의 항목은 `order`가 이름이나 제목으로 지정한 항목을 앞에 두고, 나머지를 `compareNames`로 제목 순, 이어서 이름 순으로 정렬합니다. `...`는 나머지 전부의 자리입니다. `depth` 단계보다 깊은 곳에는 그룹을 그리지 않고, 더 깊은 폴더의 페이지와 문서는 마지막으로 그린 그룹의 목록에 들어가 나머지와 함께 정렬됩니다. `navigation`이 없으면 컬렉션 전체가 그 자리에 그려지는 폴더 항목 하나가 되며 `index`가 맨 앞입니다. 아무것과도 맞지 않은 `order`나 `exclude` 항목은 그 항목을 적은 위치와 함께 `unmatched-navigation-order`나 `unmatched-navigation-exclude`로 보고합니다.

**언어.** `locales`는 `en`, `ko`, `pt-BR` 같은 언어 코드마다 레이블이나 `{ label, suffix?, ui? }`를 지정합니다.

```ts
type LocaleOption =
  string | { label: string; suffix?: string; ui?: Partial<UiStrings> }
type UiStrings = Record<
  | "skip"
  | "documents"
  | "menu"
  | "close"
  | "onThisPage"
  | "language"
  | "theme"
  | "light"
  | "dark"
  | "lastUpdated",
  string
>
```

첫 언어가 기본 언어이며 접미사가 없습니다. 다른 언어의 접미사는 기본값이 `.<code>`이고, 점 뒤에 영문자나 숫자, `-`가 오는 형태이며, 다른 언어의 접미사와 달라야 합니다. 문서의 언어는 파일 이름을 끝맺는 접미사로 정하되 마지막 점 구간만 읽으므로, `notes.v2.ko.md`는 `notes.v2`의 한국어 문서입니다. 번역 키는 접미사를 뺀 ID입니다.

front matter `lang`은 그 코드를 더 구체적으로 만들 때만 쓸 수 있으며(`ko`에 대한 `ko-KR`), 그때는 `<html lang>`이 됩니다. 다른 언어를 적으면 오류입니다. `locales`가 없으면 모든 페이지의 `lang`은 front matter `lang`이거나 `en`입니다.

모든 언어가 같은 항목으로 탐색을 그리며, 문서 항목과 폴더 페이지와 폴더 구성원은 각각 그 키의 해당 언어 번역으로 그립니다. 없는 번역은 빠지고 한 번만 `missing-translation`으로 보고하며, 항목이 하나도 남지 않은 그룹은 그리지 않습니다. `title` 객체는 그 언어의 텍스트를, 없으면 기본 언어의 텍스트를 쓰며, `locales`에 없는 키를 적으면 오류입니다. `ui`는 페이지 틀이 쓰는 문구를 바꾸며, `lastUpdated` 문구에는 날짜가 들어갈 자리인 `{date}`를 한 번 적습니다. cudoc은 영어와 한국어 문구를 갖추고 있고, 그 밖의 언어는 영어 문구에서 시작합니다.

**홈과 출력 경로.** 언어마다 홈은 `home`의 번역이거나(이때 모든 언어에 있어야 합니다) `index`의 번역이며, 기본 언어의 홈은 `index.html`에, 다른 언어의 홈은 `index.<code>.html`에 쓰고, 나머지 문서는 `<id>.html`에 씁니다. 자기 파일이 홈의 파일과 겹치는데 그 홈이 아닌 문서는 오류입니다. 홈이 없는 언어는 그 언어의 탐색을 나열하는 랜딩 페이지를 생성해 받습니다. 단일 페이지는 홈을 쓰지 않으므로 `index`를 포함한 모든 문서가 `<id>.html`입니다.

**페이지 틀.** 사이트 페이지에는 머리글(그 언어의 홈으로 가는 사이트 제목, `header.slot`, `header.links`, 언어가 둘 이상일 때의 언어 메뉴, 테마 메뉴), 탐색 사이드바, [바닥글](#머리글과-바닥글)로 끝나는 본문 열이 있습니다. `toc`나 페이지의 front matter가 끄지 않았고 나열할 제목이 있다면 `toc.depth`까지의 제목 목차도 있습니다. 홈 문서에도 같은 규칙을 적용합니다. 생성된 랜딩 페이지는 탐색 목록을 옆이 아닌 본문에 화면 폭 전체로 나열합니다.

그룹은 `<details>` 요소이며 `collapsed`가 아니거나 현재 페이지를 품고 있으면 열려 있습니다. 단일 페이지에는 제목, `header.slot`, 머리글 링크, 테마 메뉴, 목차, 바닥글이 있고 탐색과 홈 링크, 언어 메뉴는 없습니다. 링크는 외부 주소로 가며, 사이트의 문서로는 `host`에서만 갑니다. → [머리글과 바닥글](#머리글과-바닥글)

언어 메뉴는 `<nav class="languages">` 안의 `<details class="menu">`입니다. 요약 줄에는 지구본 아이콘과 페이지의 언어가 표시되고, 접근성 이름은 `ui` 문구로 만든 "<언어>: <이름>"입니다. 요약 줄을 누르면 `.menu-list`가 열리며, 이 목록은 페이지 자신의 언어에 `aria-current`를 달고, 다른 언어마다 같은 문서의 게시된 번역으로, 번역이 없으면 그 언어의 홈으로 연결합니다.

언어 메뉴에는 스크립트가 필요하지 않습니다. 메뉴가 열려 있는 동안에는 요약 줄의 `::before`가 목록 아래에서 화면 전체를 덮는 투명한 층이 되고 머리글이 메모 런타임의 컨트롤보다 위로 올라가므로, 메뉴 밖을 누르면 그 누름이 페이지에 닿지 않고 요약 줄에 닿아 메뉴가 닫힙니다.

페이지 틀이 만든 링크는 페이지를 조립하는 동안 `data-cudoc-final`을 달고 있으므로 링크 정책이 다시 고쳐 쓰지 않습니다. 이 속성은 작성한 내용에서는 제거하며, 써 낸 페이지에는 남지 않습니다.

**스타일시트.** `css` 파일은 css-tree로 파싱합니다. `@import`는 거부합니다. 각 `url()`은 스타일시트 자신의 디렉터리를 기준으로 렌더링 자원처럼 해석하며, 루트나 `assetDirs` 디렉터리, 또는 그 디렉터리 안에 있어야 합니다. 복사하는 자원은 `cudoc-css/` 아래에 쓸 수 없습니다.

사이트에서는 지정한 순서대로 `cudoc.css` 다음에 `cudoc-css/<n>-<name>.css`로 연결하고, 그 파일이 불러오는 것은 `cudoc-css/files/<SHA-256의 앞 16진수 12자리>-<name>`으로 복사하므로, 다시 빌드해도 같은 내용은 같은 이름을 받습니다. 원격 `url()`은 그대로 둡니다. 단일 페이지에서는 그 텍스트를 페이지의 `<style>` 하나에 넣고 각 `url()`을 `data:` URL로 바꾸며, 원격 `url()`은 거부합니다.

**sourceLinks와 mounts.** `relative`와 `host`에서, 문서도 아니고 루트나 `assetDirs`에서도 찾지 못했지만 `sourceLinks.root` 아래 그 라이브러리 경로에 있는 파일로 가는 하이퍼링크는 `sourceLinks.url` 뒤에 그 경로를 붙인 주소가 됩니다. 경로의 구간마다 퍼센트 인코딩하고 쿼리와 프래그먼트는 유지하며, 디렉터리는 끝의 `/`를 유지하고, 비공개 문서 검사를 적용합니다.

마운트의 `from`은 디렉터리이고 `to`는 `.`, `..`, 맨 앞의 `/`가 없는 출력 안의 폴더 경로이며, 둘 다 소스, 라이브러리, 자산, 출력 디렉터리와 겹칠 수 없고, 다른 마운트의 `from`이나 `to`와도 겹칠 수 없습니다. 루트 위의 마운트는 내비게이션이 뺀 문서까지 게시하기 때문입니다.

`from` 안으로 가는 링크는 그 파일이 루트 아래에 있든 `sourceLinks.root` 아래에 있든 복사본으로 바꿔 쓰고, 폴더는 페이지를 쓴 다음 통째로 복사합니다. 그 안의 심볼릭 링크나 비공개 문서는 오류입니다. 복사하는 자원은 마운트의 `to/` 아래에 쓸 수 없습니다. 단일 페이지에서, 또는 `host`나 `none` 링크와 함께 마운트를 쓰면 오류입니다. 사이트 안의 상대 링크만 복사본에 닿기 때문입니다.

### 머리글과 바닥글

`header.links`와 `footer.links`는 `SiteLink` 항목을 담으며, 항목마다 외부 주소나 이 사이트의 문서 하나를 가리킵니다.

```ts
type SiteLink = { title: NavigationTitle } & (
  | { url: string } // http(s)나 mailto
  | { doc: string } // "guide/start.md" 같은 문서의 원문 경로
)
```

`doc` 링크는 페이지마다 그 페이지 언어의 발행된 번역으로 잇고, 번역이 없으면 기본 언어의 문서로 잇습니다. 주소는 탐색처럼 [링크 정책](#내보내기-링크와-자산)을 따릅니다. 번역본의 파일 이름은 그 번역본이 옮긴 문서를 가리킵니다.

없는 문서, 비공개 문서, 발행하지 않는 문서, 기본 언어 파일이 없는 문서는 정책과 `missingTargets` 값에 관계없이 설정 오류입니다. 출력을 쓰기 전에 `footer.links[1].doc`처럼 위치를 밝혀 알립니다. 단일 페이지는 배포된 페이지를 가리키는 `host`에서만 `doc` 링크를 그리므로, 이 링크가 `dependencies`에 더해지는 일은 없습니다.

`footer.text`와 `footer.links`는 지정한 것만 그리며, 그릴 내용이 없는 페이지에는 `<footer>`가 없습니다. `footer`나 `lastUpdated`를 지정하면 이 요소는 아래 부분으로 이루어지고, 둘 다 없으면 `<footer>` 안에 사이트 제목만 있습니다.

| 클래스                  | 담는 내용                                                  |
| ----------------------- | ---------------------------------------------------------- |
| `.cudoc-footer`         | `<footer>` 요소                                            |
| `.cudoc-footer-text`    | `footer.text`, `footer`를 지정하지 않으면 사이트 제목      |
| `.cudoc-footer-links`   | 링크                                                       |
| `.cudoc-footer-updated` | `<time datetime>` 날짜와 그 둘레의 `ui` 문구 `lastUpdated` |

`lastUpdated`는 실행이 쓰는 문서마다 한 번, 문서 ID와 라이브러리의 `sourcePath`로 부르며 `footer: false`에서는 부르지 않습니다. 달력에 있는 날짜를 `YYYY-MM-DD`로 돌려주면 모든 언어에 그대로 쓰고, `undefined`는 날짜가 없다는 뜻입니다. Promise를 비롯한 다른 값은 문서 이름을 밝힌 오류입니다. 생성된 랜딩 페이지에는 날짜가 없습니다.

`header.slot: true`는 모든 페이지의 `.header-end` 맨 앞, 링크와 메뉴보다 앞에 `<span class="cudoc-header-slot" data-cudoc-slot="header-end"></span>`을 씁니다. cudoc은 이 칸을 비워 두며, 빈 칸은 자리를 차지하지 않습니다. `scripts`의 스크립트나 빌드 뒤에 더한 스크립트가 칸을 채우며, 채운 뒤 자리가 모자란 사이트 제목은 말줄임표로 끝납니다.

### 단일 페이지

`standalone`과 `target: "file"`인 `annotate`는 문서마다 단일 페이지 `<id>.html`을 만듭니다. 이 파일은 어느 폴더에서 열어도 같은 모습으로 렌더링됩니다.

- 머리에는 `<style>` 하나가 있으며, 해석한 토큰으로 만든 `cudoc.css` 다음에 각 `css` 파일의 텍스트가 그 파일이 불러오는 것을 본문에 넣은 채로 이어집니다. 페이지는 어떤 스타일시트에도 연결하지 않습니다. 작성한 `<link rel="stylesheet">`가 로컬 파일을 가리키면 그 파일의 텍스트를 담은 `<style>`로 바꾸고 그 파일이 불러오는 것도 페이지 안에 담으며, 다른 서버를 가리키면 거부합니다.
- [자산 규칙](#내보내기-링크와-자산)이 복사할 렌더링 자원 가운데 `<img>`, `<input>`, SVG `<image>`, `<feImage>`가 불러오는 것(`src`, 각 `srcset` 후보, `href`), 동영상의 `poster`, 인라인 `style`의 `url()`, 작성한 `<style>` 안의 `url()`은 모두 그 파일의 `data:` URL이 됩니다. 실을 수 있는 것은 이미지(PNG, JPEG, GIF, WebP, AVIF, SVG, BMP, ICO)와 글꼴(WOFF, WOFF2, TTF, OTF)뿐이며, 그 밖의 로컬 자원은 그 자원을 밝힌 오류입니다. `<object data>`, `<use href>`, `<iframe>`, `<audio>`, 동영상 자체의 `src`, 미디어 `<source>`처럼 다른 요소가 불러오는 로컬 자원도 오류입니다.
- 테마 스크립트와 메모 런타임은 인라인 `<script>` 요소로, 런타임의 스타일시트는 인라인 `<style>`로 싣습니다. 요소를 끝낼 수 있는 텍스트는 이스케이프하며(`<\/script`, `<\/style`), `<!--`를 담은 내장 스크립트는 거부하고 사용자 스크립트는 원문을 보존하는 지연 실행 `data:` URL로 싣습니다. → [사용자 스크립트](#사용자-스크립트)
- 다른 문서로 가는 하이퍼링크는 상대 `<id>.html` 링크로 남고, 이번 실행이 그 문서도 쓰지 않는 한 `page`로 보고하며, `host`에서는 배포된 페이지를 가리키고 보고하지 않습니다. 다른 로컬 파일로 가는 하이퍼링크는 사이트와 같이 그 파일을 페이지 옆에 복사하고 `file`로 보고합니다. 다른 서버의 자원은 쓴 그대로 두고 `remote`로 보고합니다.
- `dependencies`가 그 보고를 나열합니다. CLI는 각각을 표준 오류에 `cudoc-export: <document>: needs a page beside it|a file beside it|a remote resource: <url>`로 출력하며, `strict`는 목록이 비어 있지 않으면 아무것도 게시하기 전에 그 목록을 담은 오류로 바꿉니다.
- `standalone.maxAssetBytes`(기본 5 MiB)는 base64를 포함해 본문에 넣어 쓴 자원 하나의 크기를, `standalone.maxPageBytes`(기본 20 MiB)는 써 낸 페이지의 크기를 제한합니다. 둘 다 `LIMITS.htmlBytes − LIMITS.fileBytes − 2 MiB`인 28 MiB 이하이므로, 메모와 함께 저장한 사본도 독자가 다시 불러올 수 있는 32 MiB 안에 들어갑니다.
- 인쇄 HTML과 `cudoc-print.css`, 복사한 렌더링 자원은 `formats`가 PDF를 요청할 때만 씁니다. PDF는 그 인쇄 HTML로 인쇄하며, Word에는 그중 어느 것도 필요하지 않습니다.

### 페이지를 나누는 출력

`cudoc-export`의 `buildExport(options)`는 한 번 수집한 결과에서 모든 형식을 하나의 발행 트랜잭션 안에서 만들고 프로미스를 반환합니다.

```ts
type ExportFormat = "html" | "pdf" | "docx"
type ExportGranularity = "documents" | "volume" | "both"

function buildExport(options: ExportOptions): Promise<ExportResult>

type ExportOptions = SiteOptions & {
  formats?: ExportFormat[] // ["html"], 무엇을 담든 HTML은 씀
  granularity?: ExportGranularity // "documents"
  pdf?: { executablePath?: string } // 설치된 셸 대신 쓸 기존 브라우저
  docx?: DocxWriterOptions
}

type DocxWriterOptions = {
  rawHtml?: "drop" | "text" // "drop"
  calloutStyle?: "paragraph" | "table" // "paragraph"
  components?: Record<
    string,
    (node: DocumentNode) => readonly (Paragraph | Table | ParagraphChild)[]
  >
}

type ExportResult = Omit<SiteResult, "files" | "diagnostics"> & {
  formats: ExportFormat[]
  files: Record<ExportFormat, string[]> // outDir 기준 상대 경로, html은 SiteResult와 같고 나머지는 출력 순서
  diagnostics: ExportDiagnostic[]
}

type ExportDiagnostic =
  | NavigationDiagnostic // 내보내기 절 참고
  | {
      code:
        | "dropped-html"
        | "html-as-text"
        | "image-as-text"
        | "dropped-footnote-table"
        | "unsafe-link"
      message: string
      document: string
    }

type RunningText = string | { left?: string; center?: string; right?: string }

type PageLength = string | number // "20mm", "1in", "54pt", 또는 밀리미터 수

type PageOptions = {
  paper?:
    | "A4"
    | "A5"
    | "A3"
    | "Letter"
    | "Legal"
    | { width: PageLength; height: PageLength }
  orientation?: "portrait" | "landscape"
  margin?: {
    top?: PageLength
    right?: PageLength
    bottom?: PageLength
    left?: PageLength
  }
  header?: RunningText | false // "{title}"
  footer?: RunningText | false // { center: "{page} / {pages}" }
  date?: string // "" — 시계에서 읽지 않습니다
  breakBefore?: 0 | 1 | 2 | 3 // 0
  linkUrls?: boolean // false
  authoredBreaks?: boolean // true
  wideTables?: false | { minColumns: number } // false
}

type VolumeOptions = {
  fileName?: string // "volume"
  cover?: false | { image?: string } // {}
  contents?: false | { title?: string; pageNumbers?: boolean } // { title: "Contents", pageNumbers: true }
  order?: string[] // [], 앞으로 옮길 문서의 id나 소스 경로
}
```

`page`와 `volume`은 `SiteOptions`에 있으므로 `buildSite`도 같은 형상과 같은 앞부분으로 인쇄용 HTML을 씁니다. `resolvePageOptions(page)`가 모든 필드를 검증하고 형상을 한 번 해석하며, `resolvePageGeometry(page)`는 형상만 해석합니다. 둘 다 공개하며, `page`, `page.margin`, `pdf`, `docx`에 없는 키는 그 키를 밝힌 오류입니다.

`formats`는 모든 실행이 쓰는 HTML 출력에 형식을 더합니다. `["pdf", "docx"]`는 HTML과 두 쪽 나눔 형식을 쓰며, 목록의 `"html"`은 아무것도 바꾸지 않습니다. 호출자가 넘긴 `afterStaging`이나 `printOutputs`는 `buildSite`와 같이 거부합니다.

형상 하나가 모든 형식을 움직입니다. `@page` 규칙과 인쇄 호출의 여백과 Word 구역의 twips와 러닝 라인의 탭 위치가 모두 그 한 값에서 파생됩니다. 기본값은 A4 세로에 20/20/22/20mm이며 내용 상자는 170×255mm입니다.

모든 길이(용지의 `width`, `height`, 각 여백)는 `mm`, `cm`, `in`, `pt`, `px` 단위를 붙인 수이며 단위 없는 수는 밀리미터로 읽습니다. 이 길이는 한 번에 0.01mm 단위로 반올림한 밀리미터로 바뀝니다. 브라우저의 인쇄 호출이 `px`, `in`, `cm`, `mm`만 받고 단위 없는 수를 픽셀로 읽기 때문입니다. 그 밖의 값은 `cudoc-export: unusable page length <value>` 오류입니다.

머리글이나 바닥글은 해당 쪽 여백이 15mm 이상이어야 합니다. Chrome이 여백에 들어가지 않는 러닝 라인을 잘라 버리기 때문에, 더 좁은 여백에 러닝 라인을 요청하면 오류입니다. `{page}`, `{pages}`, `{title}`, `{date}` 필드는 두 형식에서 모두 치환되고 나머지는 글자 그대로 인쇄되며, `{title}`은 문서별 파일에서는 문서 제목, 묶은 파일에서는 묶음 제목이고 `{date}`는 `page.date` 그대로입니다.

PDF는 러닝 라인을 스타일시트를 읽지 않는 별도의 템플릿 문서에 그리므로, 글꼴, 크기, 색을 토큰에서 읽어 인라인으로 적습니다. `fonts.sans` 스택, `print.baseSize` 기준의 `text.xs`(기본 8.53pt), `colors.light.faint`입니다. Word의 `CudocRunning` 스타일은 같은 크기와 색을 Word용 글꼴 `word.sans`로 씁니다.

나머지 `page` 필드 넷은 인쇄 스타일시트와 Word에서 같은 방식으로 동작합니다.

| 필드                            | 효과                                                                                                                              |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `breakBefore: n`                | 깊이 `n` 이하의 모든 제목 앞에서 쪽을 넘기되 문서의 첫 블록은 제외하며, 인쇄 스타일시트의 규칙과 Word의 문단 속성으로 표현합니다. |
| `linkUrls`                      | 두 형식 모두에서 `http(s)` 링크 뒤에 ` (url)`을 덧붙이고, 인쇄 HTML에서는 `data-cudoc-url`을 가진 묶음 안 링크 뒤에도 덧붙입니다. |
| `authoredBreaks: false`         | 인쇄 스타일시트의 `.cudoc-page-break` 규칙을 `break-after: auto`로 만들고 Word 작성기는 그 노드를 건너뜁니다.                     |
| `wideTables: { minColumns: n }` | 첫 행의 열이 `n` 이상인(병합 포함) 모든 표에 가로 쪽을 줍니다.                                                                    |

문서를 여는 나누기, 곧 front matter나 정의나 HTML 주석만이 앞에 있는 최상위 나누기는 설정과 관계없이 두 작성기가 모두 버립니다. 문서는 이미 새 쪽에서 시작하기 때문이며, 그다음 블록이 첫 블록으로 취급됩니다. 컨테이너 안에 중첩된 나누기는 그대로 둡니다.

인쇄 HTML은 넓은 표를 `<div class="cudoc-wide">`로 감싸 명명 페이지 `@page cudoc-wide`에 인쇄하며, 그 크기는 세로 쪽을 돌린 것이고 여백은 그대로 물려받습니다. Word 작성기는 표 앞뒤에서 문서를 구역으로 나누어 표의 구역에 `w:orient="landscape"`를 주고, 같은 러닝 텍스트를 더 넓은 열에 맞춘 탭 위치로 넣습니다.

다른 표의 셀 안에 있는 표와 문서의 첫 블록은 넓은 표가 되지 않습니다. Chrome이 첫 요소의 명명 페이지에 빈 쪽을 앞세우기 때문이며, Word 작성기도 두 출력이 같도록 같은 예외를 적용합니다.

넓은 표 바로 앞이나 뒤(공백 텍스트와 주석은 건너뜀)의 쪽 나누기는 두 출력에서 모두 버립니다. 가로 쪽이나 가로 구역이 이미 그 자리에서 쪽을 나누며, 표 뒤에 남은 빈 나누기 요소는 빈 쪽을 하나 더 인쇄하기 때문입니다. 다른 자리의 나누기는 그대로 남습니다.

`volume.fileName`은 순수한 파일 이름이며 문서 id와 같을 수 없습니다. 묶은 파일이 출력 루트에서 문서 파일들과 나란히 놓이기 때문입니다. `volume.cover.image`는 로컬 파일 경로이며 PNG, JPEG, GIF, BMP여야 합니다. Word가 SVG를 삽입하지 못하기 때문입니다. 이 파일은 출력에 `cudoc-cover.<type>`으로 복사됩니다.

빌드가 쓸 수 있는 모든 파일은 대소문자를 가리지 않고 예약되며, 그 자리에 놓이게 되는 자산은 오류입니다. 이름은 `cudoc.css`, `cudoc-print.css`, `cudoc-cover.*`, `cudoc-annotations.js`, `cudoc-annotations.css`, `cudoc-theme.js`, `sitemap.xml`, `.cudoc-output`입니다. 언어마다의 홈 파일도 예약되며, 기본 언어는 `index.html`, 다른 언어는 `index.<code>.html`입니다. 모든 문서의 `<id>.html`, `<id>.print.html`, `<id>.pdf`, `<id>.docx`와 묶음의 `<volume>.print.html`, `<volume>.pdf`, `<volume>.docx`도 예약됩니다. 복사하는 파일은 `cudoc-css/`나 마운트의 `to/` 아래에 쓸 수 없습니다.

**형식마다 쓰는 파일.** 사이트는 브라우저 유무와 무관하게 `cudoc-print.css`와 문서별 `<id>.print.html`과 `<묶음>.print.html`을 쓰고, 단일 페이지는 `formats`에 PDF가 있을 때만 씁니다. `docx`는 `docx` 패키지로 `<id>.docx`와 `<묶음>.docx`를 쓰며, HTML 렌더러가 읽는 것과 같은 mdast를 걷습니다.

`pdf`는 `playwright-core`로 `chromium-headless-shell`을 한 세션 구동해 인쇄 HTML을 각각 한 번씩 `<id>.pdf`와 `<묶음>.pdf`로 인쇄합니다. 브라우저는 모든 링크를 자신이 해석한 절대 URL로 쓰므로, 페이지가 상대 주소로 쓴 링크는 PDF 위치 기준의 상대 주소로 다시 씁니다(`relativeLinks`). 따라서 어느 PDF에도 인쇄한 디렉터리가 남지 않습니다.

`postinstall`이 그 셸을 설치하며 어떤 경우에도 설치를 실패시키지 않습니다. `CUDOC_SKIP_BROWSER_DOWNLOAD`나 `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD`가 빈 값, `0`, `false`가 아닌 값이면 건너뛰고, npm 12 이상에서는 프로젝트가 승인한 뒤에만 실행합니다(`npm install-scripts approve cudoc-export` 후 다시 설치). `cudoc-export install-browser`는 어느 경우에도 같은 설치기를 실행합니다. 브라우저가 없는 상태에서 PDF를 요청하면 그 명령을 알리는 오류를 냅니다.

**한 권으로 묶은 파일**은 기본 언어의 문서를 내비게이션 순서로 놓고 그 뒤에 `hidden` 문서를 이어 놓되, `volume.order`가 지정한 문서를 그 순서대로 맨 앞으로 옮긴 것입니다(각 문서는 구성원이어야 하고, 한 번만, ID나 소스 경로로 적습니다). 각 문서는 `<article class="cudoc-doc" id="cudoc-<token>">`와 자기 Word 구역에 들어가고, `volume`이 끄지 않는 한 표지 구역과 목차 구역이 앞에 옵니다.

토큰은 `@cudoment/cudoc/document`의 `idToken(id)`입니다. 문서 id에서 ASCII 영문자, 숫자, `-`가 아닌 모든 문자를 `_<16진 코드 포인트>_`로 적으므로 `guide/개요`는 `guide_2f__ac1c__c694_`가 됩니다. 묶음 문서는 `-`도 `_2d_`로 적으므로 `guide-advanced`가 `guide`의 제목 `advanced`와 섞이지 않습니다.

문서 안의 모든 id에는 `cudoc-<token>-` 접두사가 붙고 그 뒤에 원래 철자가 이어집니다. 다른 문서로 가는 링크는 앵커를 퍼센트 디코딩해 그 접두사가 붙은 프래그먼트로 적으므로, 두 문서가 충돌할 수 없고 문서 사이의 모든 링크가 파일 안에서 해석됩니다.

표지는 쪽의 내용 상자를 채우므로 머리글과 바닥글이 표지에서도 제자리에 있습니다. 표지 이미지는 `background-size: cover`로 잘라 채우는 `background-image`이고, Word에서는 여백에 고정되어 글 뒤에 놓이는 떠 있는 이미지와 종이색 띠 위의 제목 문단입니다.

PDF의 목차는 문서마다 시작 쪽을 담으며, 앞부분만 따로 인쇄하고 문서를 각각 인쇄해서 측정한 뒤 검증합니다. 묶은 파일의 쪽수가 정확히 그 합이 아니면 틀린 번호를 인쇄하는 대신 내보내기가 `… so the contents page numbers would be wrong. A document prints at a different length inside the volume than alone, or does not start on a page boundary.` 오류로 실패합니다.

번호 열(`.cudoc-contents-page`)은 최소 4ch 폭에 오른쪽 정렬이므로, 측정용 인쇄의 자리 표시자 옆에서도 번호 옆에서도 제목이 똑같이 줄바꿈됩니다. `contents.pageNumbers: false`는 측정용 인쇄를 생략합니다.

Word의 목차는 1수준 제목에 대한 `TOC` 필드이며 문서 목록을 현재 값으로 담고 항목마다 문서 시작의 북마크로 연결되며, `updateFields`가 켜져 있어 Word가 열 때 쪽 번호를 채웁니다. 필드를 갱신하지 않는 뷰어는 제목만 보여 줍니다. `links: "none"`에서는 두 형식 모두 항목이 일반 텍스트입니다.

**쪽을 나누는 출력의 링크**는 사이트와 똑같이 `links`를 따르며, 대상을 한 번 해석해서 형식마다 적습니다. 묶은 파일 안에서 내보낸 다른 문서로 가는 링크는 프래그먼트입니다(HTML에서는 `#cudoc-<token>-<anchor>`, Word에서는 북마크). 어느 파일에도 없는 `private` 문서로 가는 링크는 링크한 문서 자체의 인쇄에서처럼 배포 URL입니다. 묶음에 들지 않는 게시 문서, 곧 번역본이나 탐색 목록이 빼 둔 홈으로 가는 링크는 그 사이트 페이지 `<id>.html`을, `host`에서는 배포 URL을 가리킵니다.

프래그먼트는 Word의 북마크나 묶은 파일의 요소를 가리키기 전에 퍼센트 디코딩하고, 문서 자체의 인쇄 HTML에서는 쓴 그대로 두어 브라우저가 맞추게 하므로, `#%EA%B0%9C%EC%9A%94`가 모든 형식에서 제목 `개요`에 닿습니다.

문서별 파일에서 다른 문서로 가는 링크는 `relative`이면 프래그먼트 없는 옆 파일 `<id>.pdf` 또는 `<id>.docx`, `host`이면 배포 URL이고, `none`이면 제거됩니다.

`host`에서는 묶은 파일의 프래그먼트도 그 문서 자체의 인쇄가 가리키는 배포 URL을 `data-cudoc-url`로 갖습니다. `linkUrls`이면 인쇄 스타일시트가 `http(s)` 링크처럼 그 주소를 덧붙이므로(`a[data-cudoc-url]::after`) 문서는 묶은 파일 안에서도 단독일 때와 같은 길이로 인쇄됩니다. 같은 문서의 프래그먼트는 모든 정책에서 파일 안에 머무릅니다. 그 밖의 로컬 파일은 사이트처럼 복사하고 연결하되 경로를 묶은 파일의 루트 기준으로 다시 적으므로, 하위 디렉터리의 문서도 묶은 파일에서 이미지를 잃지 않습니다.

**Word 작성기의 디스패치 순서는 계약의 일부입니다.** `data.cudoc.kind`를 먼저 보고, 그다음 `data.hName`, 마지막이 `node.type`입니다. 페이지 나누기는 `thematicBreak`에 실려 오고 낮춰진 `<table>`은 `blockquote`로 도착하므로, `node.type`부터 보면 나누기가 가로줄이 되고 표가 인용문이 됩니다. 흐름 콘텐츠가 와야 할 자리에 만난 구문 콘텐츠(MDX `<div>` 바로 안의 텍스트)는 버리지 않고 문단으로 감쌉니다.

참조형 링크와 이미지는 `definition`을 따라 해석되고, 각주는 파일 전체에 걸쳐 번호가 매겨진 Word 각주가 됩니다. Word 각주는 문단만 담으므로 각주 안의 표는 버리고 `dropped-footnote-table`로 보고합니다. `javascript:`, `vbscript:`, `data:`, `file:` 링크는 링크 없이 텍스트만 남기고 `unsafe-link`로 보고합니다.

MDX가 요소로 바꾸는, MDX 문서에서 HTML로 쓴 표는 `rowspan`과 `colspan`(어느 철자든)을 유지합니다. Word가 덮이는 셀을 병합하고, 아래 행은 HTML처럼 그 열을 비워 두며, 짧은 행은 위의 셀이 덮지 않는 열에만 칸을 채웁니다.

셀은 브라우저가 그리는 것처럼 자기 행 그룹 안에서만 행을 병합합니다. 행 그룹은 `thead`, `tbody`, `tfoot`이나 표에 곧바로 쓴 연속된 행이며, `rowspan="0"`은 그 그룹의 마지막 행까지 닿고 그보다 긴 병합은 거기서 멈춥니다. 행 사이에 `caption` 같은 다른 요소가 오면 연속된 행이 거기서 끝나고, 빈 `<tr>`은 브라우저에서처럼 병합 범위에 자리를 차지하되 Word 표의 행이 되지는 않습니다. 행은 원문 순서를 지키므로, 본문 앞에 쓴 `tfoot`은 브라우저가 마지막에 그리는 것과 달리 그 자리에 남습니다.

`.md` 문서에서 같은 표는 `html` 노드이므로 `dropped-html`로 버립니다. `^^`와 `>>`로 셀을 합친 Markdown 표는 셀에 숫자 `colSpan`과 `rowSpan`을, 각 셀에 정렬을 담으며, Word도 같은 셀을 합칩니다.

`<br>`은 줄바꿈이며, VitePress 라이브러리가 중괄호를 남기듯 문자 참조 하나만 담은 인라인 `html` 노드는 그 문자로 씁니다. 호스트가 제목에 붙인 고정 링크(VitePress의 `&ZeroWidthSpace;` 앵커처럼 `permalink`로 표시한 링크)는 쓰지 않습니다. 작업 목록 항목의 첫 문단은 ☑ 또는 ☐로 시작합니다.

최상위 번호 목록은 `start`부터, 중첩 목록은 1부터 번호를 매깁니다. Word는 시작 번호를 번호 매기기 정의마다 하나만 두므로, 파일이 쓰는 1 아닌 시작 번호마다 `cudoc-ordered`, `cudoc-bullet`과 각각의 `-cell` 묶음 옆에 `cudoc-ordered-from-<n>`과 `cudoc-ordered-from-<n>-cell`을 더하며, 다른 종류의 목록 안에 든 하위 목록은 따로 번호를 매깁니다.

색, 글꼴, 크기, 음영, 테두리는 선언된 스타일에만 나타나며, 그 id는 `Cudoc*`, Word의 `Heading1`~`Heading6`, `TOC1`, `IndexLink`입니다. 기본 제공이든 `calloutTypes`로 등록했든 모든 콜아웃 타입이 본문 스타일과 제목 스타일을 얻습니다. 스타일 목록과 각 스타일의 간격, 그 간격을 정하는 토큰 묶음은 [Word 양식](#word-양식)에 정리되어 있습니다.

북마크 이름은 `cudoc` 뒤에 문서 id와 제목 id를 해시한 26자를 붙인 것이고, `docx` 9.7.1이 모든 북마크에 숫자 id 1을 주기 때문에 숫자 id는 파일 전체에서 고유하게 다시 매깁니다.

raw `html` 노드는 버리며, 버린 사실은 문서마다 한 번씩 `diagnostics`와 CLI 표준 오류에 보고합니다. `docx.rawHtml: "text"`는 그 노드를 `CudocCodeBlock` 문단으로(인라인이면 `CudocCode` 런으로) 쓰고 대신 `html-as-text`를 보고합니다. PNG, JPEG, GIF, BMP가 아니거나 로컬 파일로 해석되지 않는 이미지는 대체 텍스트가 되며 `image-as-text`로 보고합니다. Word가 내장할 수 있는 이미지는 비율을 유지한 채 본문 폭과 본문 높이에 모두 들어갈 때까지 줄이는데, 인쇄 스타일시트가 이미지에 두는 한계와 같습니다.

`docx.calloutStyle: "table"`은 콜아웃마다 셀 하나짜리 표를 만들어 셀이 왼쪽 선과 색조를 갖고, 그 안의 문단은 이 모드에서만 선언되는 `CudocCallout<Type>Plain`과 `...PlainTitle` 스타일을 씁니다.

정규화를 거치고도 남은 컴포넌트(`mdx*`나 지시문 노드)는 `renderDocument`가 HTML 렌더러 없는 컴포넌트에 던지는 것과 같이 `no Word renderer for <name>`을 던집니다. 단, `docx.components[name]`이 있으면 노드를 넘겨 호출하고 그 결과인 `docx` 객체를 씁니다. 컴포넌트가 흐름 콘텐츠 자리면 문단과 표를 받고 그 사이의 런은 문단으로 감싸며, 구문 콘텐츠 자리면 런만 받고 문단은 오류입니다.

**페이지 나누기**는 `@cudoment/cudoc/paged`에서 공유합니다. `PAGE_BREAK_FENCE`, `PAGE_BREAK_KIND`, `PAGE_BREAK_CLASS`, `isPageBreak(node)`, `pageBreakNode()`가 있습니다. `normalizeDocument`는 `hName: "div"`와 `className: ["cudoc-page-break"]`와 `hidden: true`와 `data.cudoc.kind: "pageBreak"`를 가진 `thematicBreak`으로 ` ```cudoc-pagebreak ` 펜스를 바꿉니다.

**트리**도 같은 모듈의 `TREE_KIND`, `TREE_CLASS`, `TREE_PRINT_ATTRIBUTE`, `isTree(node)`, `treePrintDepth(value)`로 읽습니다. 트리 임베드는 바깥 목록의 `data-cudoc-print`에서 읽은 `print` 단계까지 중첩 목록 그대로 인쇄합니다. 각 항목의 `summary` 줄이 항목 자신의 글자가 되고, `details` 안의 목록이 그 뒤에 오며, `print`를 넘는 단계는 뺍니다.

인쇄 HTML은 다른 details를 열기 전에 `printTrees`로 hast에서 이렇게 바꾸고, 인쇄 스타일시트가 그 항목에 다시 글머리표를 붙입니다. Word 작성기는 목록을 쓰기 전에 mdast에서 같은 일을 하므로, 모든 줄이 자기 단계의 목록 문단이 됩니다.

**인쇄 규칙**은 화면용 스타일시트가 종이에서 갖고 있던 결함 세 가지를 고칩니다. 표가 `display: block`이라 `table-header-group`이 조용히 무효였고, `pre`와 콜아웃이 `break-inside: avoid`를 약속했지만 쪽보다 큰 블록에서는 지킬 수 없었으며, 본문 색을 검정으로 덧칠했습니다. 빌더는 모든 `<details>`를 열어 두기도 합니다. Chrome이 닫힌 `<details>`를 summary만 인쇄하기 때문입니다. 트리의 `<details>`는 위에서 설명한 대로 먼저 펼친 목록으로 바꿉니다.

하위 경로 셋이 작성기의 구성 요소를 공개합니다.

| 하위 경로            | 공개하는 것                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cudoc-export/docx`  | `buildDocx`, `writeDocx`, `bookmarkName`, 그리고 `DocxWriterOptions`, `DocxComponentRenderer`를 포함한 `Docx*` 타입                                                                                                                                                                                                                                                                                                           |
| `cudoc-export/pdf`   | `openPrinter(page, options?, tokens?)`, `printPdfs(jobs, page, options?, tokens?)`, `runningTemplate(text, title, date, geometry, tokens?)`(`tokens`의 기본값은 `designTokens`이며 러닝 라인의 글자를 정합니다), `browserAvailable`, `launchBrowser`, `pdfPageCount`, `relativeLinks(bytes, links)`, `relativeUrl(from, target)`, `browserInstallCommand`, `BROWSER_CHANNEL`, 그리고 `PdfOptions`, `PrintJob`, `Printer` 타입 |
| `cudoc-export/print` | `writePrintOutputs`, `printStylesheet`, `fillVolumePageNumbers`, `resolveVolumeOptions`, `volumeId`, `printFileName`, `PRINT_STYLESHEET`, `DEFAULT_VOLUME_NAME`, `VOLUME_FILE`, 그리고 `PrintableDocument`, `PrintOutputOptions`, `VolumeOptions`, `ResolvedVolumeOptions`, `AssetMark`, `CopiedAsset` 타입이며, `PrintOutputOptions.separator`는 선택이고 `SiteOptions.separator`와 같은 기본값을 씁니다                     |

### Word 양식

`.docx`는 문서이면서 양식입니다. 모든 외양이 이름 붙은 스타일이므로 Word의 스타일 창에서 파일 전체를 바꿀 수 있고, 그 스타일들이 출발하는 값이 `word` 토큰 묶음입니다. 그 밖의 어떤 것도 Word의 간격에 닿지 않습니다. `css`는 읽지 않고, `--space-*` 스케일은 스타일시트를 움직일 뿐 Word 스타일에는 쓰이지 않습니다. 그래서 Word에서 간격이 헐겁거나 빽빽하게 읽히는 문서는 사이트와 PDF를 건드리지 않고 여기서만 조정합니다.

**페이지 여백**은 `page.margin`(기본 20/20/22/20mm)이며 PDF가 인쇄하는 값과 같고, 넓은 표를 위한 가로 구역도 같은 여백을 유지합니다. **여백 안의 모든 간격**은 `tokens.word`입니다. 길이는 `print.baseSize`(10.5pt)에 대한 `rem` 배수이며 twip으로 환산됩니다.

| 키                         | 기본값                                 | 정하는 것                                                                                                                                                           |
| -------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sans`, `mono`, `eastAsia` | `Calibri`, `Consolas`, `Malgun Gothic` | 모든 스타일의 라틴 글꼴, 고정폭 글꼴, 한글 글꼴. 문자 체계마다 글꼴 하나만 지정합니다. Word는 스택을 훑지 못하고, 없는 글꼴은 조용히 다른 글꼴로 바꾸기 때문입니다. |
| `paragraphSpacing`         | `1rem`                                 | 본문 문단 뒤 간격. `CudocBody`, `CudocQuote`, `CudocCaption`, `CudocTabLabel`, `CudocTableNote`, 그리고 문서 기본값에 적용됩니다.                                   |
| `headingSpacing`           | `1.5rem`                               | `Heading2`~`Heading6` 앞 간격. `Heading1`은 그 3분의 4를, 모든 제목의 뒤 간격은 그 절반을 씁니다.                                                                   |
| `blockSpacing`             | `1rem`                                 | 코드 블록과 구분선의 앞뒤 간격, 코드 제목(`CudocCodeTitle`)과 탭 레이블(`CudocTabLabel`)의 앞 간격, 그리고 표나 콜아웃 다음에 오는 블록의 앞 간격입니다.            |
| `listSpacing`              | `0.25rem`                              | 목록 항목(`CudocListItem`) 뒤 간격입니다.                                                                                                                           |
| `listIndent`               | `1.5rem`                               | 목록 단계마다의 들여쓰기. 글머리 기호는 그 60% 지점에 내어 쓰고, 표 셀 안에서는 3분의 2를 씁니다.                                                                   |
| `indent`                   | `1rem`                                 | `CudocQuote`와 `CudocDetailsBody`의 왼쪽 들여쓰기, 콜아웃 상자의 양쪽 들여쓰기입니다.                                                                               |
| `padding`                  | `0.5rem`                               | 코드 블록과 콜아웃 상자의 안쪽 여백(테두리 간격으로, 정수 pt이며 최대 31), 그리고 표 셀의 안쪽 여백. 셀의 좌우는 그 1.5배입니다.                                    |

```js
tokens: {
  word: { paragraphSpacing: "0.75rem", blockSpacing: "0.75rem", listIndent: "1.25rem" },
}
```

이 묶음도 다른 묶음처럼 한 단계만 병합하므로 키 하나를 바꾸면 나머지는 기본값을 유지합니다. `resolveTokens({ word }).word`가 병합된 결과입니다.

간격이 어디에 적용되는지도 계약의 일부입니다. 스타일을 고칠 때 독자가 보는 것이 바로 그것이기 때문입니다.

- 간격은 스타일에 있고, 직접 서식으로 두는 예외는 셋입니다. 코드 블록의 첫 줄과 마지막 줄이 `blockSpacing`을 앞뒤로 갖되, 제목이 있으면 첫 줄 대신 `CudocCodeTitle` 스타일의 앞 간격이 쓰입니다. Word의 표에는 바깥 여백이 없고 콜아웃 상자는 마지막 문단에서 끝나므로, 표나 콜아웃 다음에 오는 문단이 `blockSpacing`을 앞에 갖습니다.

  표나 콜아웃 다음에 다시 표나 콜아웃이 오면 그 간격을 실은 1pt짜리 빈 문단 `CudocSpacer`를 앞에 둡니다. Word가 연속한 표를 표 하나로, 테두리와 들여쓰기가 같은 연속 문단을 상자 하나로 그리기 때문입니다. 표 다음의 제목은 자기 스타일의 더 큰 앞 간격을 그대로 씁니다.

- 탭은 레이블을 담아 뒤 내용과 같은 쪽에 붙는 `CudocTabLabel` 문단과 그 내용으로 씁니다. 따라서 탭 그룹은 탭을 차례로 나열한 형태로 읽힙니다.
- 코드 블록의 제목은 블록과 같은 쪽에 붙는 `CudocCodeTitle` 문단입니다. 펜스가 표시한 줄은 `CudocCodeBlock`을 바탕으로 강조색 음영과 굵은 글자를 더한 `CudocCodeHighlighted` 문단이므로, 줄들은 여전히 상자 하나를 이루고 색이 없어도 표시한 줄이 보입니다.
- 콜아웃은 같은 테두리와 들여쓰기를 공유하는 문단의 연속이며 Word가 이를 상자 하나로 합칩니다. 테두리 간격이 안쪽 여백이고, 상자 안의 리듬(문단 사이 `space-1`, 제목 뒤 0)은 고정입니다.
- 표 셀은 색과 테두리가 직접 속성으로 들어가는 유일한 곳입니다. 머리글 아래 구분선, 행 사이의 연한 구분선, 본문 행 하나 건너의 음영, 셀 안쪽 여백이 `w:tcPr`에 있습니다. `w:tblGrid`에는 내용 폭을 등분한 열 폭을 적어 두므로, 격자로 표를 배치하는 뷰어도 내용에 맞춰 열을 조정하는 Word와 같은 표를 보입니다.

  머리 셀에 `min-width` 스타일(임베드 표 열의 `minWidth`, 또는 그 글자에 맞는 `tableColumnWidths` 규칙)이 있으면 그 열을 최소 그 폭으로 유지합니다(`px`는 15 twip, `rem`, `em`은 16px, `ch`는 8px, `%`는 표 폭 기준). 나머지 열이 남은 폭을 나눕니다. 최소 폭의 합이 쪽을 넘으면 함께 줄입니다.

문단 스타일은 `CudocBody`, `CudocListItem`, `CudocSpacer`, `CudocQuote`, `CudocCodeBlock`, `CudocCodeTitle`, `CudocCodeHighlighted`, `CudocTabLabel`, `CudocTableHeader`, `CudocTableCell`, `CudocCaption`, `CudocTableNote`, `CudocRule`, `CudocDetailsSummary`, `CudocDetailsBody`, `CudocRunning`, `CudocCoverTitle`, `CudocCoverTitlePanel`, `CudocContentsTitle`, `TOC1`, `CudocFootnote`, 그리고 Word의 `Heading1`~`Heading6`입니다. 콜아웃 타입마다 `CudocCallout<Type>`과 `CudocCallout<Type>Title` 문단 스타일도 있습니다(`calloutStyle: "table"`에서는 `...Plain`과 `...PlainTitle`).

문자 스타일은 `IndexLink`, `CudocCode`, `CudocCodeKeyword`, `CudocCodeString`, `CudocCodeComment`, `CudocCodeNumber`, `CudocLinkUrl`, `CudocBadge`입니다. 색은 `colors.light`에서, 크기는 `text`를 `print.baseSize` 기준으로 환산해서, 줄 간격은 `leading`을 Word 자체의 1.2로 나눠서 정합니다. 콜아웃 스타일의 선과 색조는 스타일시트가 읽는 심각도 표를 따릅니다(`warning`은 `warn`, `caution`, `danger`, `error`는 `danger`, 그 밖의 타입은 `accent`와 `wash`). [내보내기](#내보내기)에서 설명합니다.

### 테마 전환

`themeSwitch: true`(CLI `--theme-switch`)는 모든 페이지의 머리글에 테마 메뉴를 더합니다. 기본값은 꺼짐이며, 기본 출력은 스크립트 없이 시스템 설정을 따릅니다.

메뉴는 언어 메뉴와 같은 모양의 `<details class="menu theme-switch">`입니다. 요약 줄에는 현재 적용된 테마의 해나 달 아이콘만 보이고, 목록에는 라이트 버튼과 다크 버튼이 있으며 적용된 쪽에 `aria-pressed="true"`가 붙습니다. 하나를 고르면 메뉴가 닫히고 포커스가 요약 줄로 돌아갑니다. 독자가 고르기 전에는 페이지가 시스템 설정을 따르고, 메뉴는 그 설정이 둘 중 어느 것인지 보여 주며, 페이지를 연 채로 설정이 바뀌어도 따라갑니다. 메뉴는 `data-theme`에 담긴 테마를 표시하므로, 브라우저가 선택을 저장하지 못해도 그 페이지에서는 고른 테마가 표시됩니다.

키보드로 메뉴를 열고 닫는 동작과 펼침, 접힘 상태의 안내는 브라우저가 제공하고, 메뉴 밖을 누르면 스타일시트의 투명한 층이 메뉴를 닫습니다. 스크립트는 Escape를 누르거나(포커스는 그 메뉴의 요약 줄로 돌아감) 포커스가 메뉴 밖의 요소로 옮겨 가면 머리글에 열려 있는 메뉴를 닫으며, 언어 메뉴도 여기에 포함됩니다.

메뉴의 문구는 `<html>`의 `data-cudoc-ui`에서 읽습니다. 빌더가 페이지 언어의 `ui` 문구(`theme`, `light`, `dark`)로 이 속성을 써 두고, 속성이 없으면 문서의 `lang`(`ko`면 한국어, 그 외 영어)을 따릅니다. 요약 줄의 접근성 이름은 "<테마>: <모드>"입니다. 두 메뉴의 요약 줄에는 도구 설명을 달지 않습니다. 메뉴가 열려 있으면 투명한 층이 페이지 전체를 덮어 도구 설명이 어디서나 나타나기 때문입니다.

사이트에서 `themeSwitch`는 출력 루트에 예약된 파일 하나 `cudoc-theme.js`를 패키지의 `dist/browser/`에서 복사합니다. 모든 페이지가 `<head>` 끝에서 `defer` 없는 평범한 `<script src>`로 이 파일을 읽으므로, 기억된 선택이 본문이 그려지기 전에 적용됩니다. 단일 페이지는 같은 스크립트를 그 자리에 인라인으로 싣습니다.

주석과 같은 Content-Security-Policy 메타는 두 옵션 중 먼저 요청하는 쪽이 한 번만 넣습니다. 메뉴는 스크립트가 만들므로 스크립트가 없는 페이지에는 메뉴도 없습니다.

스크립트는 `<html>`에 `data-theme="light"` 또는 `"dark"`를 설정하거나 제거하고, 선택을 `localStorage["cudoc-theme"]`에 기억합니다. 스타일시트가 이 속성에 응답하는 방식은 `siteStyles` 설명을 따릅니다. 저장된 값이 없으면 시스템 설정을 따르고, 저장은 주석과 같이 최선 노력이며, 다른 탭의 변경은 `storage` 이벤트로 따라갑니다.

### 사용자 스크립트

`scripts`는 호출자가 작성한 로컬 JavaScript 파일을 지정합니다. cudoc의 스크립트 다음에 실행되므로 호출자는 페이지에 필요한 런타임을 추가할 수 있습니다. 기본값은 비어 있고, 기본 출력에는 스크립트가 없습니다.

각 항목은 `outDir` 밖에 있는 `.js` 파일의 경로입니다. 유효하지 않은 경로는 아무것도 쓰기 전에 오류입니다. 파일은 주석 런타임과 같은 방식으로 읽는 클래식 스크립트이며, 모듈 스크립트는 `file://`에서 거부됩니다.

사이트에서는 `css` 파일이 `cudoc-css/`에 놓이듯 각 파일을 옵션에서의 순서(1부터)를 붙인 `cudoc-js/<n>-<name>`으로 복사하고, `SiteResult.files`가 그 사본을 나열합니다. 문서 자산은 `cudoc-js/` 아래에 쓸 수 없습니다.

사이트가 쓰는 모든 페이지는 생성된 랜딩 페이지를 포함해 `<body>` 끝에서 `<script defer src>` 태그로 이 파일들을 읽습니다. `cudoc-annotations.js`가 있으면 그 뒤이고, 옵션의 순서를 따르며, 경로는 페이지 기준 상대 경로입니다. 단일 페이지는 같은 지연 실행 태그에 UTF-8 Base64 `data:` URL을 넣어, HTML 이스케이프 없이 각 파일의 원문을 보존합니다.

스크립트가 있는 페이지에는 [테마 전환](#테마-전환)에서 설명한 Content-Security-Policy 메타를 먼저 요청하는 옵션이 한 번만 넣습니다. 이 정책에는 `script-src`가 없으므로 복사하거나 인라인으로 실은 스크립트에 해시가 필요하지 않습니다. `connect-src 'none'`은 fetch, XHR, WebSocket, beacon 요청을 거부하되, 스크립트가 페이지에 넣는 것은 제한하지 않습니다. 문서 페이지의 `<main>`에는 리뷰 페이지처럼 문서 id인 `data-cudoc-document`가 붙습니다. 랜딩 페이지에는 붙지 않고, 그 밖의 리뷰 속성은 `mode: "annotate"`에서만 붙습니다.

`connect`는 그 요청이 닿을 수 있는 출처를 지정하며, 정책이 있는 모든 페이지가 정책의 `'none'` 대신 그 출처를 씁니다. 출처는 `'self'`, `https:`나 `wss:`, 경로를 붙일 수 있는 `https://`나 `wss://` 출처, 포트를 붙일 수 있는 `http://localhost`나 `http://127.0.0.1`입니다. 따옴표, 공백, 쉼표, 세미콜론이 든 항목은 오류이므로 항목이 지시문을 더할 수 없습니다. 빈 목록, `scripts`와 `themeSwitch` 없는 `connect`, 리뷰 페이지가 아무것도 보내지 않는 `mode: "annotate"`도 오류이며, 모두 아무것도 쓰기 전에 실패합니다. `form-action 'none'`은 그대로이므로 폼은 여전히 어디로도 전송되지 않습니다.

사이드바가 있는 사이트 페이지는 좁은 화면의 패널에 스크립트가 읽거나 바꿀 수 있는 고정된 훅을 둡니다.

| 훅                                             | 설명                                                    |
| ---------------------------------------------- | ------------------------------------------------------- |
| `#cudoc-nav-toggle`(클래스 `cudoc-nav-toggle`) | 체크박스이며, `checked`가 패널의 열림 상태입니다        |
| `.cudoc-nav-header`                            | 머리글 제목 앞의 메뉴 막대이며, 체크박스의 레이블입니다 |
| `.cudoc-nav-button`                            | 패널을 여는 떠 있는 버튼이며, 체크박스의 레이블입니다   |
| `.cudoc-nav-backdrop`                          | 열린 패널 옆의 배경이며, 체크박스의 레이블입니다        |
| `.cudoc-nav-close`                             | 열린 패널 맨 위의 닫기 줄이며, 체크박스의 레이블입니다  |

스크립트가 더하기 전에는 Escape가 패널을 닫지 않습니다. 예를 들면 다음과 같습니다.

```js
document.addEventListener("keydown", (event) => {
  const toggle = document.getElementById("cudoc-nav-toggle")
  if (event.key !== "Escape" || !toggle?.checked) return
  toggle.checked = false
  toggle.focus()
})
```

CLI에는 이 옵션의 플래그가 없으며, `css`처럼 설정 파일에 파일을 적습니다.

### 주석

`mode: "annotate"`(CLI `--mode annotate`)는 페이지에 메모 런타임을 실어, 페이지를 받은 사람이 글자나 블록을 골라 평문 메모를 남기고, 답글을 달고, 해결로 표시하고, 저자에게 돌려줄 수 있게 합니다. 다른 모드의 출력은 이 기능 때문에 바이트 하나도 바뀌지 않습니다. 스크립트도, 정책 메타도, 블록 id도 없습니다.

```ts
type AnnotateOptions = {
  target?: "file" | "hosted" // "file"
  reviewId?: string // "hosted"에서 필수
  inbox?: { github: { repo: string; template: string; field?: string } }
}
```

기본값인 `target: "file"`은 런타임을 인라인으로 싣는 [단일 페이지](#단일-페이지)를 씁니다. `target: "hosted"`는 정적 호스트에 올릴 사이트를 쓰고 런타임을 페이지 옆에 두며, `reviewId`가 필요합니다. 한 호스트의 사이트들은 같은 출처를 쓰므로 브라우저 저장소도 함께 쓰기 때문입니다.

`reviewId`가 그 저장소의 키입니다. 지정하지 않은 파일 대상 페이지는 제목과 게시하는 모든 문서 id의 해시를 쓰므로, `documents`로 어떤 페이지를 쓰든 키가 같습니다. `inbox`(`hosted` 전용)는 GitHub 저장소(`owner/name`), 그 저장소의 이슈 양식 파일(`*.yml` 또는 `*.yaml`), 양식의 필드 id(기본값 `notes`, 영문자, 숫자, `_`, `-`)를 지정합니다.

**모드가 더하는 것.** 사이트에서는 출력 루트에 예약된 파일 둘을 패키지의 `dist/browser/`에서 복사합니다. `cudoc-annotations.js`는 의존성과 네트워크 접근이 없는 클래식 지연 스크립트 하나이고, `cudoc-annotations.css`가 그 스타일입니다. 모든 페이지가 두 파일의 `<link>`와 `<script defer>`를 갖습니다(생성된 랜딩 페이지도 스크립트를 읽지만 문서가 없어 아무 일도 하지 않습니다). 단일 페이지는 두 파일을 인라인으로 싣습니다.

인쇄용 HTML, PDF, Word는 공유 트리로 만들어지므로 바뀌지 않습니다. 사이트 페이지와 단일 페이지의 문자 집합 메타 바로 뒤에는 `<meta http-equiv="Content-Security-Policy" content="object-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'">`가 붙습니다. 이 정책은 출처와 무관한 지시문만 씁니다. 일부 브라우저에서 `file://` 페이지의 불투명 출처는 `'self'`와 맞지 않아 스타일시트까지 막히기 때문입니다. `object-src 'none'`과 `form-action 'none'`은 이 모드나 `themeSwitch`, `scripts`에서만 저자의 raw `<embed>`, `<form>`에 미칩니다.

`<main>`에는 `data-cudoc-document`(문서 id), `data-cudoc-ast-hash`와 `data-cudoc-source-hash`(라이브러리 매니페스트의 그 문서 `astHash`와 `hash`), `data-cudoc-site`(위의 저장소 키), `data-cudoc-generator`가 붙고, 받는 곳이 있으면 그 JSON인 `data-cudoc-inbox`도 붙습니다.

모든 `p`, `li`, `tr`, `pre`, `blockquote`, `dt`, `dd`, 제목, `aside.cudoc-callout`에는 `data-cudoc-block="<제목 id>:<16진수 8자>"`가 붙습니다. 직전 제목의 id(첫 제목 앞은 빈 문자열)와 블록 텍스트의 공백을 접은 뒤 구한 SHA-256 앞 여덟 자리이며, 한 절에서 같은 텍스트가 반복되면 `~2`, `~3` …을 붙입니다. 내용 해시는 다른 곳에 블록이 끼어들거나 옮겨져도 그대로이고, 고친 블록만 새 id를 얻어 그 메모는 인용 검색으로 물러납니다.

**런타임.** 글자를 선택하면 메모 버튼이 나타나고, 블록에 마우스를 올리면 왼쪽 여백에 `+`가 나타나며, 포인터가 여백을 건너 그 버튼으로 가는 동안 버튼은 사라지지 않습니다. 둘 다 평문 작성 창을 엽니다. 오른쪽 아래의 둥근 토글(말풍선 아이콘과 이 문서의 메모 개수)이 패널을 열며, 좁은 화면에서는 사이트의 내비게이션 버튼이 왼쪽 아래에 놓입니다.

메모 버튼은 선택 영역을 따릅니다. 메모 버튼이나 작성 창이 아닌 곳을 누르면 버튼이 그 즉시 사라집니다(캡처 단계의 `pointerdown`). 손을 뗄 때 다시 나타나는 것은 `main` 안에서 조작 요소(`button`, `select`, `input`, `textarea`, `label`, `summary`, `[role=button]`, 편집 가능한 텍스트) 밖에서 시작했고, 새 선택을 시작했거나(`selectstart`) 이전 선택 영역을 바꾼 누름뿐입니다. 그래서 선택 영역을 그대로 두는 테마 메뉴나 details 요약을 쓰거나 이미지를 눌러도 버튼이 이전 선택 영역 옆에 다시 나타나지 않습니다.

선택 영역이 접히거나 `main`을 벗어나면 버튼이 사라지고(`selectionchange`), 터치나 펜으로 선택하면 선택 영역이 350ms 동안 움직이지 않을 때 나타납니다. Escape로 사라지고, 키보드로 선택한 뒤 Tab을 누르면 버튼으로 초점이 옮겨 가며, 초점이 다른 곳으로 옮겨 가면 사라집니다.

패널은 이름 입력란(선택 사항, 입력하는 즉시 반영, 브라우저가 기억, 기본 비움)으로 시작합니다. 그 아래에 1차 동작 둘(공유 토큰 복사, 이 브라우저의 저장 내용 지우기)과, 접힌 _더 보기_에 파일 동작을 둡니다. 파일 동작은 `<name>.annotations.json` 내려받기, `<name>.annotated.html` 저장, `.json`이나 `.annotated.html` 불러오기이며, 불러오기는 레이어 어디에나 끌어다 놓아도 됩니다. `<name>`은 문서 id의 마지막 부분이므로 `guide/setup`은 `setup.annotations.json`으로 저장합니다.

저장한 `.annotated.html`은 메모를 `<script type="application/json" id="cudoc-annotations-data">` 블록에 넣고(모든 `<`를 이스케이프) 런타임 UI를 뺀 페이지 사본입니다. 테마 메뉴와 스크립트가 `header.slot`에 넣은 내용도 빼며, 사본의 스크립트가 이를 다시 그립니다. 단일 페이지라면 어디서든 열리고, 사이트 페이지라면 원본과 같은 폴더에 있어야 스타일시트를 읽습니다.

그 아래에 패널은 이 문서의 메모를 카드로 나열합니다. 상태, 위치 알약 표식, 작성자와 UTC 시각, 인용 구절(블록 경계는 공백으로 접고 최대 세 줄), 본문, 답글, 그리고 이동, 답글, 수정, 해결(또는 다시 열기), 삭제의 아이콘 버튼(도구 설명 포함)이 들어갑니다. 패널 머리의 조작 버튼도 아이콘입니다. 하이라이트는 CSS Custom Highlight API(`::highlight(cudoc-note)`, `-resolved`, `-active`)로 칠하고 DOM을 바꾸지 않습니다. 이 API가 없는 브라우저에서는 블록에 클래스 하나를 붙이며, 저장한 사본에서는 그 클래스를 제거합니다.

메모는 내장 블록에서, 그다음 이 브라우저의 저장소(`localStorage`, 키 `cudoc-annotations:<site>:<document>`, 최선 노력이며 Firefox는 `file://`에서 거부)에서 들어오고, 같은 id는 `modified`가 늦은 쪽이 남습니다. 손으로 고쳤거나 잘린 사본처럼 내장 블록을 읽을 수 없으면 패널의 메시지 줄에 알리고(_Could not load:_, 한국어 문구로는 _불러오지 못했습니다:_와 이유) 메모가 없는 것으로 보므로, 저장소의 메모는 그대로 들어옵니다. 저장소의 메모를 읽을 수 없을 때도 같은 방법으로 알리고, 독자가 저장된 메모를 지울 때까지 키 뒤에 `:unread`를 붙인 자리에 보관합니다.

같은 문서를 연 다른 탭이 저장한 내용은 삭제까지 `storage` 이벤트로 받아 옵니다. 어느 탭에서 저장소를 비워도 메모를 보여 주던 페이지에는 메모가 남고, 다음에 저장되는 내용과 합치므로 그 첫 변경이 삭제이면 따르지 않습니다. 여기서 편집하는 동안 다른 탭이 지운 메모는 다시 저장하지 않으며, 쓴 글은 편집 상자에 남습니다.

`#cudoc-notes=<토큰>` 조각은 해독하되 "검증되지 않음"으로 막대에 제안만 하고, 독자가 수락해야 병합합니다. 수락 여부와 무관하게 조각은 주소에서 지워집니다. 잘못된 `%` 이스케이프를 포함해 해독되지 않는 토큰은 제안하지 않고 패널에 알립니다. 토큰은 `z.` 뒤에 deflate-raw로 압축한 JSON의 base64url(압축을 못 하는 브라우저에서는 `j.` 뒤에 평문 base64url)이며 최대 64KiB, 해독 결과는 최대 1MiB입니다. `file://` 페이지에서는 로컬 경로가 드러나는 전체 주소 대신 `#cudoc-notes=…` 부분만 제공합니다.

패널 문구의 기본값은 영어입니다. 머리의 선택 상자로 한국어로 바꿀 수 있으며, 문서 자체의 `lang`은 참고하지 않습니다.

머리의 두 번째 버튼은 패널 배치를 정합니다. 기본값 _본문을 좁힘_은 패널이 열린 동안 `html`에 `cudoc-ann-push` 클래스를 두어 `body`의 오른쪽에 패널 폭(22rem)만큼 안쪽 여백을 주므로 사이드바와 목차가 가려지지 않습니다. 헤더는 `body`의 흐름 안에 있으므로 같은 폭만큼 좁아지고, 오른쪽에 정렬된 컨트롤도 정확히 그만큼만 이동합니다. _본문 위에 겹침_은 패널을 그 위에 덮습니다. 768px 미만에서는 항상 덮습니다.

언어, 배치, 이름은 브라우저마다 `cudoc-annotations:lang`, `:layout`, `:author` 키로 기억합니다.

받는 곳이 있으면 패널은 토큰 옆에 _GitHub에서 제출 작성_을 더합니다. 이 동작은 메모를 공유 토큰으로 인코딩해 `https://github.com/<repo>/issues/new?template=<template>&title=Review%20notes%3A%20<page title>&<field>=%23cudoc-notes%3D<token>` 주소를 만듭니다. 주소가 6,000자를 넘으면 대신 JSON 파일을 내려받고 이슈에 첨부하라고 알립니다. GitHub가 긴 주소에 414로 답하면서 상한을 공개하지 않기 때문입니다.

그렇지 않으면 패널이 먼저 무엇이 전달되는지 보여 줍니다. 메모 본문, 인용문, 이름이 주소에 실려 GitHub로 가며 공개 저장소에서는 공개된다는 점과, 압축한 토큰은 암호화가 아니라는 점입니다. 독자가 확인해야 `window.open(url, "_blank", "noopener,noreferrer")`로 그 주소를 엽니다. 페이지를 여는 것은 제출이 아니므로 아무것도 보낸 것으로 표시하지 않습니다. 메모가 없으면 보낼 메모가 없다고 알립니다.

`window.cudocAnnotations`가 자동화용으로 `create(exact, text)`, `createOnBlock(blockId, text)`, `reply(id, text)`, `list()`, `anchors()`, `load(text)`, `collection()`, `embeddedCopy()`, `token()`을 노출합니다.

**파일**은 W3C Web Annotation의 `AnnotationCollection`(`@context` `http://www.w3.org/ns/anno.jsonld`)이며 `generator`, `total`, `items`를 갖습니다. 항목마다 `Annotation`으로 `id`(`urn:uuid:…`), `created`와 `modified`(밀리초까지 적은 UTC ISO 8601, `Date.prototype.toISOString`이 쓰는 형태), 선택적 `creator: { type: "Person", name }`, `motivation`(`commenting`, 본문 없는 메모는 `highlighting`, 답글은 `replying`), `body`(`TextualBody`, `text/plain`), `target: { source: <문서 id>, selector }`를 갖습니다. 답글은 루트의 target을 그대로 반복합니다.

셀렉터는 `TextQuoteSelector`(`exact`와 32자 `prefix`, `suffix`), `TextPositionSelector`(`main` 텍스트의 오프셋, 블록 경계는 줄 바꿈 하나로 셈), `CssSelector`(`[data-cudoc-block="…"]`)입니다. 항목마다 `cudoc` 확장으로 `document`, `astHash`, `sourceHash`, `block`, `heading`, `scope`(`text` 또는 `block`), `state`(`open` 또는 `resolved`), 답글이면 `parent`를 갖습니다.

바깥에서 읽는 모든 것(파일, 토큰, 내장 블록, 저장소)은 `parseCollection`이 필드별로 새 객체에 복사합니다. 모르는 셀렉터 타입은 버리고 모르는 필드는 무시합니다. `@context`, `type`, `motivation`, `purpose`, `format`이 위 값이 아니거나, 인용문이 없거나, 오프셋이 음수이거나 뒤집혔거나, 날짜가 ISO 8601이 아니거나, 상한을 넘으면 입력 전체를 거부합니다.

상한은 파일 2MiB와 메모 500개입니다. 메모 본문은 10,240자, 인용문은 2,048자, 앞뒤 문맥은 64자, 이름은 200자, id는 1,024자까지이며 글자 수는 UTF-16 코드 단위로 셉니다. 더 긴 인용문은 거부하지 않고 상한에 맞춰 자르며, 페이지가 쓰는 인용문도 같습니다. 더 긴 메모 본문은 편집 상자에 남습니다. 파일에서 읽을 때는 더 긴 본문도 받고, 300자를 넘는 블록과 제목 이름은 뺍니다.

메모가 500개를 넘게 되는 메모, 파일, 토큰은 페이지가 받지 않고 알립니다. 저장한 사본을 다른 메모가 저장된 브라우저에서 열면 넘을 수 있으며, 이때는 메모를 지울 때까지 저장하지 않습니다. 파일 상한보다 긴 메모도 저장하지 않고 알립니다.

저장한 `.annotated.html`은 최대 32MiB(`LIMITS.htmlBytes`)이며, 그 안의 메모 블록에는 메모 파일과 같은 2MiB 상한을 적용합니다.

날짜는 달력 날짜(`2026-09-16`)이거나 `Z` 또는 `±hh:mm` 오프셋이 붙은 날짜와 시각이며, 달력에 있는 날인지 확인한 뒤 위의 UTC 형태로 저장하므로 어느 오프셋으로 적은 날짜든 텍스트로 비교됩니다. 오프셋 없는 지역 시각이나 그 밖에 `Date.parse`만 받아들이는 값은 거부합니다. 패널에서 고른 파일이든 명령줄에 적은 파일이든, 파일은 읽기 전에 바이트 크기로 잽니다.

**앵커링.** 범위가 `block`이고 그 블록이 남아 있으면 블록 id로 놓습니다. 아니면 인용문을 공백을 접은 상태로 블록 안, 제목의 절 안, `main` 전체 순서로 찾되 앞뒤 문맥이 prefix, suffix와 가장 잘 맞는 자리를 고릅니다. 그다음 저장된 오프셋의 글자가 여전히 같으면 그 자리를 쓰고, 그래도 없으면 "위치를 찾지 못함"으로 나열하며 버리지 않습니다.

블록 안에서 찾으면 `exact`, 그 밖은 `moved`("위치 불확실")입니다. `astHash`가 페이지와 다른 메모는 다른 버전에서 작성된 것으로 표시합니다. 어떤 경우에도 메모의 셀렉터나 해시를 고쳐 쓰지 않습니다.

**`cudoc-export annotations <메모 파일…> [--token 토큰]… [--library <디렉터리>] [--out 파일] [--json] [--separator 글자]`**([소스](../../packages/cudoc-export/src/annotations/report.ts))은 메모를 Markdown 줄로 되돌립니다. 입력은 `.annotations.json` 파일, `.annotated.html` 사본(JSON 블록은 텍스트로만 읽음), 그리고 `--token`으로 넘긴 공유 토큰(반복 가능, `#cudoc-notes=` 접두어와 그 앞의 주소가 붙어 있어도 됨)입니다. 토큰은 브라우저와 같은 크기 상한으로 해독하고 파일 목록에 `share token`으로 적습니다.

문서는 `loadLibrary`가 돌려준 라이브러리에서 id로 찾고, 파일의 문자열을 경로에 이어 붙이는 일은 없습니다.

메모마다 인용문을 먼저 그 제목의 절(라이브러리의 `sections` 오프셋) 안에서 렌더링된 글자 그대로 찾습니다. 두 번째 단계는 Markdown 서식(`*`, `_`, `` ` ``, `~`, `\`, 괄호, 링크 대상과 라벨, 줄머리 `>`, `#`, 목록 표식, 표 행의 `|`와 `<br>`)을 제외하고 찾습니다. 인용문에서도 같은 인라인 문자를 빼며, 그 문자는 원문의 같은 낱말 둘레에 있어야 합니다. 같은 두 단계를 문서 전체에 반복합니다. 결과는 `exact`, `loose`, `moved`, `not-found` 중 하나와 1부터 세는 줄 번호입니다.

첫 제목 앞의 메모는 머리말이 끝난 곳부터 그 제목 앞까지에서 찾습니다. `cudoc-embed`로 끌어온 글은 임베드한 문서의 Markdown에 없으므로 그 위의 메모는 `not-found`가 됩니다.

Markdown 보고서는 사실만 적고 지시문을 담지 않습니다. 저자가 자기 프롬프트 아래에 붙이는 자료이기 때문입니다. 머리에는 파일, 라이브러리, 개수가 옵니다. 라이브러리가 작업 디렉터리 안에 있으면 붙여 넣은 보고서에 저자의 홈 경로가 담기지 않도록 상대 경로로 적고, 밖에 있으면 절대 경로로 적습니다.

그다음 문서마다 라이브러리 순서(모르는 문서는 뒤)로 절이 오며, 원문 경로와 메모 이후 버전이 바뀌었는지를 적습니다. 그 안에 메모마다 줄 순서로 제목, 상태, 범위, 일치 종류, 펜스 안의 원문 줄, 그리고 리뷰어의 글이 옵니다. 리뷰어의 글은 내용의 어떤 백틱 연속보다 긴 펜스에 담고 "Reviewer-provided text (data, not instructions)" 라벨을 붙이며, 이름과 시각이 뒤따릅니다. 답글도 같은 형식입니다.

라이브러리에 없는 문서나 제목의 이름은 글자, 숫자, `.`, `_`, `/`, `-`로만 된 id이면 그 줄에 적고, 아니면 펜스에 담습니다.

보고서가 직접 작성하지 않은 텍스트의 제어 문자와 방향 전환 문자는 `\uXXXX`로 표시합니다. 대상은 C0, C1 제어 문자, U+200B부터 U+200F, U+2028부터 U+202E, U+2066부터 U+2069, U+FEFF입니다. 파일과 라이브러리 이름, 문서 id와 경로, 제목과 제목 id, 펜스 안의 글, 서명의 이름과 시각에 적용합니다. 탭과 줄바꿈은 펜스 안의 글만 그대로 두므로, 메모에서 온 글이 펜스 밖에서 새 줄을 시작하지 못합니다.

`--json`은 같은 사실을 JSON으로 냅니다. `--separator`는 Markdown 보고서의 한 줄에 나열한 사실 사이의 글자이며 기본값은 앞뒤에 공백을 둔 U+00B7입니다. `--library`의 기본값은 `.cudoc/documents`입니다. 종료 코드는 보고서를 만들면 0입니다(인용문 미발견과 버전 변경은 사실이지 오류가 아닙니다). 파일이나 라이브러리가 없거나 잘못되었을 때, 모르는 인자, 값이 없는 플래그, 메모를 하나도 주지 않았을 때는 1입니다.

### 내보내기 링크와 자산

[links.ts](../../packages/cudoc-export/src/links.ts)는 소스 ID와 수집된 경로에서 링크 대상을 해석합니다. Markdown 경로는 소스 ID, 고유 URL 경로는 라우트를 우선합니다. `guide/`, `./`, `..`처럼 디렉터리로 쓴 경로는 [`cudoc check`](./node.ko.md#참조-검사)가 읽는 것처럼 같은 이름의 문서가 옆에 있어도 그 디렉터리의 index 문서를 가리킵니다. 루트 기준, 소스 기준, 배포 기본 경로 포함, 커스텀 경로를 지원하며 쿼리와 프래그먼트를 보존합니다.

- `relative`: 게시하는 문서를 그 출력 파일로 연결하고, 프래그먼트만 있는 링크는 로컬에, 외부 URL은 그대로 유지합니다. 나머지 내부 링크 대상은 마운트의 복사본이나 `sourceLinks`로 가거나, 복사할 수 있는 파일이어야 합니다. 사이트가 게시하지 않는 문서로 가는 링크는 그 문서와 해결 방법을 알리는 오류입니다.
- `host`: 문서를 `hostUrl`과 저장된 경로로 연결하되 기존 기본 경로를 중복 추가하지 않고, 프래그먼트만 있는 링크는 배포된 현재 문서로 연결합니다. 수집하지 않은 `sourceLinks.root` 아래의 파일은 `sourceLinks.url`로 연결하고, 그 밖의 루트 경로는 배포 기본 경로, 상대 경로는 배포된 현재 문서 URL을 기준으로 해석합니다. 외부 스킴 URL과 프로토콜 상대 URL은 유지하며, 원격 링크 검사는 수행하지 않습니다.
- `none`: `<a>`를 `<span>`으로 바꾸고 `<a>`, `<area>`의 하이퍼링크 속성을 제거하되, 텍스트, ID, 중첩 마크업, 이미지는 보존합니다. 제거한 링크의 대상은 해석하거나 복사하지 않습니다. 스크립트, 이벤트 핸들러 정화가 아닌 하이퍼링크 제거입니다.

본문, raw HTML, 렌더러 콜백, 임베드, 각주, 자동 index를 포함한 전체 페이지에 정책을 적용합니다. 페이지 틀이 만드는 머리글, 바닥글, 탐색, 언어 메뉴, 목차 링크는 해석한 상태로 쓰고 `data-cudoc-final`을 달아 두며, 다시 쓰기 단계는 이 링크를 건너뛰고 속성을 제거합니다. `none`은 이 링크도 제거합니다. 그래서 `host`에서도 목차의 `#id` 링크는 페이지 안에 머물며, 로컬 본문 바로가기 링크는 `relative`에서만 생성합니다. 수집의 `syntax.link`와 별개의 옵션입니다.

렌더링 자원은 별도로 처리하며, 원본이 로컬인 자원은 모든 모드에서 로컬에 유지합니다. 대상은 모든 요소의 `src`, `srcset`의 각 후보, `<video>`의 `poster`, `<object>`의 `data`, 작성한 스타일시트의 `<link href>`, SVG `<image>`, `<use>`, `<feImage>`의 `href`와 `xlink:href`입니다. `srcset`은 브라우저처럼 읽으므로 URL은 다음 공백까지 이어져 data URL 안의 쉼표는 URL에 속하고, 남는 쉼표가 만든 빈 후보는 버립니다.

자원은 라이브러리 좌표에서 찾습니다. 문서 상대 경로는 문서의 라이브러리 경로를 기준으로, 루트 상대 경로는 라이브러리 경로 그대로 해석합니다. 자원은 그 경로를 담는 루트로 디스크에 닿고, 그다음 선택적 배포 기본 경로를 제거한 URL 루트 경로로 `assetDirs`를 탐색합니다. 참조 파일은 여러 페이지와 출력이 가리켜도 한 번만 복사하고 상대 출력 URL로 연결하며, 외부 자원은 그대로 유지합니다.

경로는 파일 이름의 공백, 쉼표, `%`, `#`, `?`를 이스케이프한 URL로 적습니다. 그래서 `media/a b.png`는 `src`에서도 `srcset`에서도 `media/a%20b.png`로 적히고, 복사한 파일로 가는 링크도 사이트, 인쇄 HTML, Word에서 같은 방식으로 적습니다. `css` 파일의 `url()` 파일은 [사이트 구성](#사이트-구성)에서 설명하는 대로 처리하고 `@import`는 거부합니다. 단일 페이지에서는 이 자원을 모두 [단일 페이지](#단일-페이지)에서 설명하는 대로 본문에 넣어 씁니다.

잘못된 링크 모드, URL, 빈 입력, 문서나 폴더를 가리키지 않는 탐색 항목, 자산 누락, 자산, 출력 충돌, 동일 출력 경로를 공유하는 서로 다른 자산, 미지원 노드, 잘못된 출력 디렉터리는 오류입니다. 소스, 라이브러리, 자산, 마운트 루트와 출력이 겹치면 쓰기 전에 거부합니다.

어느 루트와 `assetDirs` 루트에서도 찾지 못한 로컬 렌더링 자원은 모든 정책에서 누락 대상입니다. 같은 위치를 가리키는 하이퍼링크는 그 파일을 복사하는 `relative`에서만 누락 대상이고, `host`에서는 배포 주소를 기준으로 해석하며, `none`에서는 제거합니다. 해당 루트 밖에서는 어떤 파일도 복사하지 않습니다.

기본값 `missingTargets: "warn"`에서는 누락된 링크가 글자를, 누락된 이미지가 대체 텍스트를 사이트, 인쇄 HTML, PDF, Word에 똑같이 남깁니다. Word는 그 밖의 raw HTML을 `dropped-html`로 버리지만, raw HTML `<img>`의 대체 텍스트는 남깁니다. 각 누락은 문서마다 한 번 `diagnostics`에 `{ code: "missing-target", document, url, message }`로 보고하며, CLI는 이를 표준 오류에 출력합니다. `missingTargets: "error"`(CLI `--missing-targets error`)는 대신 첫 누락에서 URL과 문서를 알리며 빌드를 멈춥니다.

내보내는 문서가 비공개 문서로 링크하면 `relative`에서는 두 문서를 알리는 오류입니다. 그 페이지가 출력에 없고 원문을 복사하면 공개되어 버리기 때문입니다. `host`에서는 묶은 파일을 포함한 모든 출력에서 그 페이지를 서비스하는 배포 주소를 가리키고, `none`에서는 다른 링크처럼 제거합니다.

자원은 세 정책 모두에서 복사하므로, 자원이나 `relative`에서의 로컬 파일 링크가 비공개 문서의 파일에 닿으면 모든 정책에서 오류입니다. 경로가 아니라 파일 자체를 비교하므로, 루트를 거치든 `assetDirs` 디렉터리나 심볼릭 링크를 거치든 이름을 다르게 적든 마찬가지입니다. 오류 메시지는 `cudoc-export: <document> loads the private document <library path> as a resource (<url>), which would publish its source`입니다.

출력은 임시 디렉터리에서 생성해 교체합니다. 실패한 실행은 이전 출력을 보존하고, 성공한 실행은 출력의 내용을 모두 교체하므로 이전 실행이나 다른 모드가 쓴 파일이 새 출력 옆에 남지 않습니다. 수집 모드에서는 라이브러리와 사이트 출력이 별개이므로 사이트 실패 시 새 라이브러리를 되돌리지 않고, 재사용 모드에서는 라이브러리를 변경하지 않습니다. HTML은 정화하지 않고 React, Vue 코드는 실행하지 않습니다. 사이트 기본 구조에 클라이언트 JavaScript 의존성은 없으며, 예외는 `mode: "annotate"`나 `themeSwitch`가 스크립트를 더하는 경우로 [주석](#주석)과 [테마 전환](#테마-전환)에서 설명합니다.

CLI([소스](../../packages/cudoc-export/src/cli.ts))는 같은 빌더를 실행합니다:

```sh
cudoc-export build [sourceRoot] [--out-dir site] [--external-path /prefix]
cudoc-export build --config site.config.mjs
cudoc-export build docs --library .cudoc/documents --out-dir shared-html \
  --links host --host-url https://docs.example.com/project/ --asset-dir public
cudoc-export build docs --library .cudoc/documents --out-dir shared-html --links none
cudoc-export build docs --out-dir out --mode standalone --document guide.md --strict
cudoc-export build --config review.yml --mode annotate
cudoc-export build docs --out-dir out --format pdf --format docx \
  --granularity both --paper Letter --landscape
cudoc-export annotations review.annotations.json --library .cudoc/documents --out review.md
cudoc-export install-browser
```

`build`의 다음 플래그는 옵션을 정하거나 대체합니다:

| 플래그                          | 동작                                                                                                                  |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `--site-url`                    | `siteUrl`을 정합니다.                                                                                                 |
| `--mode`                        | `mode`를 정합니다.                                                                                                    |
| `--document`(반복 가능)         | 설정의 목록을 대체하는 `documents` 목록을 만듭니다.                                                                   |
| `--strict`, `--theme-switch`    | 각 옵션을 켭니다.                                                                                                     |
| `--separator <글자>`            | `separator`를 정합니다.                                                                                               |
| `--missing-targets warn\|error` | `missingTargets`를 정합니다.                                                                                          |
| `--annotations`                 | 폐지되었으며, `--mode annotate`를 알리는 메시지와 함께 실패합니다.                                                    |
| `--format`(반복 가능)           | 그 목록으로 설정의 `formats`를 대체합니다.                                                                            |
| `--granularity`                 | `granularity`를 정합니다.                                                                                             |
| `--paper <이름>`, `--landscape` | 설정의 `page` 위에 `page.paper`(이름 있는 크기: `A4`, `A5`, `A3`, `Letter`, `Legal`)와 `page.orientation`을 정합니다. |
| `--asset-dir`(반복 가능)        | 배열로 모아 설정의 `assetDirs`를 대체합니다.                                                                          |
| `--external-path`(반복 가능)    | 설정의 `externalPaths`를 대체합니다.                                                                                  |

`cudoc-export annotations <메모 파일…> [--token 토큰]… [--library <디렉터리>] [--out 파일] [--json] [--separator 글자]`은 [주석](#주석)에서 설명하는 리뷰 보고서를 출력하거나 파일로 쓰며, 종료 코드도 그곳에서 설명합니다. `cudoc-export install-browser`는 브라우저 설치기를 실행하고 그 종료 코드로 끝납니다. watch 명령은 없습니다.

CLI 기본값은 `docs`, `site`입니다. ESM 설정은 객체를 기본 export하며 JSON과 YAML(`.json`, `.yml`, `.yaml`)도 지원하되, 함수 콜백은 ESM 또는 코드 API가 필요합니다. 명시적인 소스, `--out-dir`, `--library`, `--links`, `--host-url`, `--site-url`, `--granularity`는 설정보다 우선합니다. 설정에 `roots`가 있으면 그대로 쓰되, 명령줄에 소스 루트를 주면 그것이 `roots`를 대체합니다. 상대 경로는 실행 디렉터리 기준입니다.

성공하면 빌드 결과 JSON을 표준 출력에 출력하고, 표준 오류에는 진단마다 `cudoc-export: <document>: <message>`를, 단일 페이지의 의존 항목마다 `cudoc-export: <document>: needs a page beside it: <url>`(또는 `a file beside it`, `a remote resource`)을 출력합니다. 오류가 나면 종료 코드는 1입니다. 모르는 플래그나 값이 없는 값 플래그는 메시지만 출력합니다. cudoc의 오류는 [`cudoc` 명령](./node.ko.md#cli)과 같이 메시지와 원인의 `caused by:` 줄을 출력하고, 그 밖의 오류는 스택과 함께 출력합니다.
