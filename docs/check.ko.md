# 참조 검사

[English](./check.md) | **한국어** | [전체 가이드](./README.ko.md)

`cudoc check`는 잘못된 링크, 앵커, 이미지, 임베드와 의도대로 표시되지 않는 표를 한 번에 보고합니다.

빌드는 깨진 링크를 하나씩 알려 줍니다. 검사는 문서 전체의 문제를 한꺼번에 출력하며 산출물은 만들지 않습니다.

```sh
cudoc check --config cudoc.config.mjs
```

빌드와 같은 코드로 해석하므로, 이 검사가 통과시킨 참조는 빌드도 해석할 수 있는 참조입니다. 다만 Next.js와 Eleventy에서 `.md` 파일로 거는 링크는 예외입니다. 검사는 그 링크를 해당 문서로 받아들이지만, 이 두 호스트는 링크를 쓴 그대로 둡니다. Next.js는 임베드 플러그인의 `localLinks`를 켜면 링크를 페이지 주소로 바꿉니다([Next.js](./next.ko.md#nextjs에서-알아-둘-점), [Eleventy](./eleventy.ko.md#eleventy에서-알아-둘-점)).

## 빌드에 넣기

검사는 수집과 사이트 빌드 사이에 둡니다. 마지막 수집이 출력한 라이브러리를 읽을 뿐 수집은 하지 않으므로, 설정에는 그 라이브러리와 문서가 어디 있는지만 적습니다. `outDir`(기본 `.cudoc/documents`), 그리고 이미지 같은 파일을 디스크에서 찾을 `sourceRoot` 또는 `roots`입니다. 이 값이 없으면 수집된 문서도 파일도 가리키지 않는 링크도 보고하지 않습니다.

모든 호스트 가이드는 `cudoc collect`로 수집하므로, 검사는 수집이 이미 읽는 설정 파일을 그대로 읽습니다. 자체 스크립트로 수집하는 사이트는 같은 디렉터리를 적은 설정을 검사에 줍니다.

```js
// cudoc.config.mjs: `cudoc check`가 읽고, 수집은 사이트의 스크립트가 함
export default {
  sourceRoot: "docs",
  outDir: ".cudoc/documents",
  check: { assetDirs: ["static"] },
}
```

```json
{
  "scripts": {
    "collect": "node collect.mjs",
    "check": "cudoc check --config cudoc.config.mjs",
    "build": "npm run collect && npm run check && docusaurus build"
  }
}
```

오류가 있으면 `1`로 종료합니다. 경고는 `--strict`를 붙이지 않는 한 종료 코드를 바꾸지 않습니다. 수집된 라이브러리가 없으면 검사는 실패하고 먼저 수집하거나 `--source`를 붙이라고 안내합니다.

해석할 수 없는 임베드는 검사가 보기 전에 `cudoc collect`를 멈춥니다. 수집은 무엇이든 출력하기 전에 모든 임베드를 해석하므로, 없는 원본이나 절, 파싱되지 않는 블록, 순환이 있으면 멈춥니다. 그런 임베드를 파일과 블록 번호와 함께 한 메시지에 모두 적은 뒤 아무것도 출력하지 않으며, 검사는 마지막으로 출력에 성공한 라이브러리를 읽습니다. 아래 표의 임베드 오류는 `buildDocuments`가 출력하는 것처럼 임베드 없이 수집한 라이브러리와 [`checkReferences`](#프로그래밍-방식)에 넘긴 라이브러리에서 검사가 보고하는 항목입니다.

## 개발 중 검사

개발 서버를 실행하면서 수집할 때마다 검사하려면 `--` 앞에 `--check`를 추가합니다.

```sh
cudoc dev --config cudoc.config.mjs --check -- next dev
```

수집이 성공하면 해당 수집의 `config.check`, 라이브러리와 준비된 임베드로 검사합니다. 검사를 실행하기 전에 재수집이 끝나면 마지막 수집 결과만 검사합니다. 진단이나 검사 오류가 발생해도 개발 서버는 종료하지 않습니다. `--check`가 없으면 기존처럼 동작합니다.

수집에 실패하면 개발 서버가 디스크에 있는 원문을 검사합니다. 이때 검사 결과는 `collection failed; source rules only`로 시작합니다. 다음 수집에 성공하면 전체 검사를 다시 실행하고 변경된 항목 수를 표시합니다.

처음 완료한 검사는 문제가 없어도 전체 텍스트 보고서를 출력합니다. 이후에는 새 문제와 해결된 문제의 수, 현재 오류와 경고의 총수를 출력합니다. 상세 내용은 새 문제만 출력하며, 바뀐 문제가 없어도 요약을 출력합니다.

## 무엇을 보고하는가

각 문제에는 다음 코드와 심각도가 붙습니다.

| 코드                          | 심각도 | 의미                                                                                                               |
| ----------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------ |
| `missing-document`            | 오류   | 로컬 링크가 수집된 문서도 파일도 가리키지 않음                                                                     |
| `missing-anchor`              | 오류   | 문서는 있으나 그 앵커가 없음                                                                                       |
| `missing-asset`               | 오류   | 이미지 파일이 어느 수집 루트에도 자산 디렉터리에도 없음                                                            |
| `missing-embed-source`        | 오류   | 임베드가 수집되지 않은 문서를, 또는 트리가 나열할 문서가 없는 폴더를 가리킴                                        |
| `missing-embed-anchor`        | 오류   | 임베드 대상 문서는 있으나 그 절이나 선택한 절이 없음                                                               |
| `duplicate-anchor`            | 오류   | 한 문서의 제목 둘이 같은 앵커를 선언함. 호스트가 두 번째 이름을 바꿔도 보고함                                      |
| `empty-anchor`                | 오류   | id 없는 앵커 표기가 제목 글자에 남음                                                                               |
| `invalid-embed-spec`          | 오류   | 임베드 블록이 파싱되지 않거나 없는 키를 씀                                                                         |
| `cyclic-embed`                | 오류   | 임베드가 자신을 다시 임베드하는 내용을 복사해 끝나지 않음                                                          |
| `unmatched-embed-replacement` | 경고   | `replace` 규칙이 바꿀 대상을 찾지 못함                                                                             |
| `unreplaceable-embed-section` | 오류   | 다른 블록 안의 절 가운데 원문만 따로 읽으면 그 절이 아닌 절에 `replace` 규칙을 씀                                  |
| `empty-embed-cell`            | 경고   | 정의한 표 열이 어느 행에서 아무것도 찾지 못함                                                                      |
| `imported-embed-component`    | 오류   | 원본 파일이 스스로 import한 컴포넌트를 임베드가 복사함                                                             |
| `private-embed-source`        | 경고   | 공개 페이지가 비공개 문서를 복사하거나 표 행으로 가져오거나 트리에 나열함                                          |
| `excluded-embed-source`       | 오류   | `embedSources`를 쓸 때, 규칙이 그 페이지에 두지 못하게 한 문서에서 임베드가 내용을 가져옴                          |
| `embed-crosses-tabs`          | 오류   | `embedTabs: "single"`일 때, 복사 하나가 탭 묶음이나 여러 탭의 제목을 담음                                          |
| `duplicate-embed-section`     | 경고   | 한 페이지에 같은 절이 두 번 있음. 페이지 자체의 절과 복사본, 또는 두 복사본                                        |
| `disallowed-embed-component`  | 오류   | `embedComponents`를 쓸 때, 목록에 없는 컴포넌트를 복사가 담음                                                      |
| `unstable-anchor-link`        | 경고   | 문서 순서에 따라 움직이는 자동 생성 앵커를 링크가 가리킴                                                           |
| `unportable-embed-component`  | 경고   | HTML 내보내기가 렌더링할 수 없는 컴포넌트를 임베드가 복사함                                                        |
| `unmatched-tree-order`        | 경고   | 트리의 `order`가 첫 층의 어느 줄도 가리키지 않음                                                                   |
| `table-column-count`          | 오류   | 표의 행이 구분 행보다 셀이 많거나 적음. 머리 행이 다르면 아예 표가 되지 않음                                       |
| `table-unclosed-code`         | 오류   | 표 셀의 코드 스팬이 닫히지 않음. 대개 그 안의 `\|`가 셀을 나눈 경우                                                |
| `path-case-mismatch`          | 오류   | 링크나 이미지가 문서나 파일을 다른 대소문자로 가리켜 대소문자를 무시하는 디스크에서만 찾아짐                       |
| `missing-translation`         | 경고   | 번역 설정을 쓸 때, 다른 언어로 된 대응 문서가 없음                                                                 |
| `translation-anchor-mismatch` | 경고   | 번역 설정을 쓸 때, 번역 문서에 있는 명시 앵커가 이 문서에 없음                                                     |
| `translation-visibility`      | 경고   | 번역 설정을 쓸 때, 공개 문서의 번역 문서가 비공개임                                                                |
| `invalid-anchor-format`       | 경고   | `anchorPattern`을 쓸 때, 명시 앵커가 그 패턴에 맞지 않음                                                           |
| `missing-title`               | 경고   | `requireTitle`을 쓸 때, 문서에 글자가 있는 `#` 제목도 frontmatter `title`도 없음                                   |
| `empty-alt`                   | 경고   | `requireAlt`를 쓸 때, 이미지에 대체 텍스트가 없음                                                                  |
| `unused-asset`                | 경고   | `unusedAssets`를 쓸 때, 어느 문서도 링크하거나 보여 주지 않는 파일                                                 |
| `undefined-variable`          | 오류   | `variables`를 쓸 때, `(=이름)` 표지가 수집에 정의된 어떤 변수도 가리키지 않아 쓴 그대로 보임                       |
| `undefined-link-reference`    | 경고   | `linkReferences`를 쓸 때, 전체 참조나 축약 참조가 아무도 정의하지 않은 레이블을 가리켜 글자로 보임                 |
| `unmatched-table-note`        | 경고   | 셀의 표지에 맞는 주석이 없거나 주석을 참조한 셀이 없음. 셀에 표지가 없고 주석 기호가 한 종류면 표 전체 안내로 처리 |
| `forbidden-host`              | 오류   | `forbiddenHosts`가 있을 때, 링크, 이미지, 정의의 주소가 목록의 호스트에 있음                                       |
| `forbidden-asset-prefix`      | 오류   | `forbiddenAssetPrefixes`가 있을 때, 로컬 주소가 목록의 경로 아래로 해석됨                                          |
| `missing-asset-prefix`        | 오류   | `requiredAssetPrefix`가 있을 때, 절대 경로로 쓴 이미지가 접두사 밖에 있음                                          |
| `disallowed-callout`          | 오류   | `allowedCallouts`가 있을 때, 콜아웃의 유형이 목록에 없음                                                           |
| `forbidden-component`         | 오류   | `forbiddenComponents`가 있을 때, 문서가 목록의 MDX 컴포넌트나 HTML 태그를 씀                                       |
| `mdx-expression`              | 경고   | `mdxExpressions`가 있을 때, 문서에 단독 MDX 표현식이 있음                                                          |
| `custom-rule`                 | 오류   | `rules`의 규칙이 결과를 보고함. 심각도는 규칙이 정함                                                               |

외부 URL은 범위 밖입니다. `https://example.com`에 도달할 수 있는지 확인하는 것은 실패 양상이 다른 네트워크 작업이고, 별도 도구가 담당할 일입니다.

자기 사이트를 절대 URL로 쓴 링크는 외부 링크가 아닙니다. 사이트의 출처를 `siteOrigins`에 적어 두면 `https://docs.example.com/guide#setup`을 `/guide#setup`으로 보고 문서, 앵커, 파일을 똑같이 검사합니다.

문서 사이트 옆에서 다른 애플리케이션이 담당하는 같은 도메인의 경로(`/sdk/js/start` 같은 경로)는 그 접두어를 `externalPaths`에 적어 두면 범위 밖이 됩니다. 적어 두지 않으면 문서 누락으로 보고하는데, 검사기가 그 페이지의 존재를 달리 알 방법이 없기 때문입니다.

`<Button href="../setup.md">`처럼 문자열로 쓴 컴포넌트의 주소도 링크처럼 검사합니다. `href`, `src`, `poster`, `xlink:href`는 `guide/help`, `setup.md`, `?tab=2`처럼 값이 주소처럼 보일 때만 셉니다. `data`는 경로나 URL일 때만 세므로 `<Chart data="sales" />`와 `<Chart data="metrics.cpu" />`는 그대로 둡니다. [`componentUrlAttributes`](./api-reference/document.ko.md#문서-옵션)가 지정한 속성은 항상 셉니다. 표현식으로 쓴 주소는 읽지 않습니다.

`<Panel id="demo" />`처럼 컴포넌트가 가진 문자열 `id`는 제목의 id처럼 링크가 도착할 수 있는 앵커입니다.

앵커는 제목의 id이거나, `<a id="legacy"></a>`처럼 raw HTML 요소에 쓴 `id`입니다. 호스트가 ASCII가 아닌 조각을 퍼센트 인코딩해서 쓰더라도, 인코딩한 조각과 풀어 쓴 조각은 같은 앵커에 맞습니다.

상대 링크는 디스크가 아니라 라이브러리 좌표에서 해석됩니다. `sourceRoot` 하나면 둘이 같고, [루트](./api-reference/node.ko.md#수집)가 여럿이면 `../../terms/token.md` 같은 링크는 기준 경로가 디렉터리 이름과 같을 때에만 한 루트에서 다른 루트로 건너갑니다. `/terms/token.md` 같은 루트 상대 링크는 기준 경로 아래의 문서를 곧바로 가리키므로 언제나 동작합니다.

## 출력 읽기

보고서는 문제를 문서별로 묶어 위치, 심각도, 코드, 쓴 그대로의 참조를 적고, 그 아래에 설명과 검사기의 제안을 붙입니다.

```
guide.md
  3:14  error   missing-anchor       reference.md#limit
        reference has no anchor #limit
        available: #reference, #limits, #authentication, #retry
        did you mean: reference.md#limits
  3:46  error   path-case-mismatch   Reference.md#retry
        Reference.md#retry names reference in different letter case. It resolves on a case-insensitive disk such as macOS's and fails on a case-sensitive one, as most servers are.
        did you mean: reference.md#retry
   7:1  error   table-column-count   | `id|key` | string |
        this row has 3 cells where the table has 2, so the last one is dropped. Remove the extra cells, add the column to every row, or escape a | that belongs to the text as \|.
   7:3  error   table-unclosed-code  `id
        a | inside this code span splits the cell, as it does anywhere in a table row, so the span never closes and its backticks show. Write the pipe as \|.

4 errors in 1 of 2 documents
```

`available`은 대상 문서의 앵커를 모두 나열합니다. `did you mean`은 철자가 충분히 가까운 대상이 있을 때 기존 링크 형식에 맞춰 수정안을 제안합니다. 오타나 대소문자 차이에는 답이 있지만 제목을 바꾼 경우에는 대개 가까운 이름이 없으므로, 그때는 전체 목록에서 고릅니다. 없는 문서나 이미지도 실제로 있는 문서와 이미지 파일 가운데에서 같은 방식으로 제안합니다. 파일 이름에 공백이 있으면 `start%20here.md`처럼 이스케이프해서 제안하므로, 제안을 그대로 링크 대상으로 쓸 수 있습니다.

각 문서의 항목은 파일에 나오는 순서대로 나열하며, 좌표는 원본 Markdown에서 나옵니다. 수집은 파일을 수정하면 달라지는 위치 정보를 저장된 AST에서 제거합니다. 따라서 검사기는 원본 스냅샷에서 참조의 위치를 찾습니다. 한 문서에 같은 참조가 여러 번 있으면 코드 밖에서 처음 나온 곳을 보고합니다.

## 표

잘못 작성한 표가 있어도 빌드는 실패하지 않습니다. 파서는 구분 행의 셀 수만큼만 셀을 남기고, 짧은 행은 빈 셀로 채우며, 머리 행과 구분 행의 셀 수가 다르면 표 전체를 문단으로 만듭니다. 검사기는 호스트가 쓰는 Markdown 파서(micromark 또는 사이트의 markdown-it)로 원문을 직접 파싱합니다. 그래서 인용 블록, 목록 항목, 컨테이너 안의 표도 페이지와 같게 읽고, 렌더링 결과에서 확인하기 어려운 문제도 찾아냅니다. → [표를 읽는 방식](./api-reference/node.ko.md#참조-검사)

모든 호스트는 `\|`로 이스케이프하지 않은 `|`마다 행을 나누며, 코드 스팬 안이라고 해서 예외가 아닙니다. 따라서 셀에 쓴 `` `a|b` ``는 셀 두 개가 되고, 각 셀에는 닫히지 않는 백틱이 하나씩 남습니다.

```md
| Field | Type |
| ----- | ---- |
| `id   | key` | string |
```

이 행은 셀이 세 개인 행과 파이프가 나눈 코드 스팬으로 두 번 보고되지만, 원인은 하나이므로 `` `id\|key` ``로 씁니다. 펜스 코드 블록 안과 frontmatter의 글자는 표로 보지 않습니다.

## 대소문자

`Guide.md`와 `guide.md`는 macOS와 Windows에서는 같은 파일이고, 대부분의 사이트가 돌아가는 서버에서는 다른 파일입니다. 그래서 대상과 대소문자만 다른 링크는 작성하는 동안에는 동작하다가 배포하면 깨집니다. `path-case-mismatch`는 문서, 이미지, 파일을 가리키는 이런 링크를 어느 디스크에서든 보고하고, 대상의 실제 표기를 제안으로 붙입니다.

## 번역

언어마다 라이브러리 경로의 접두어나 문서 ID의 접미사를 지정할 수 있습니다. 검사기는 접두어와 접미사를 제외한 경로가 같은 문서끼리 비교합니다.

```js
export default {
  sourceRoot: "docs",
  check: {
    translations: [
      { code: "ko", prefix: "ko/" },
      { code: "en", prefix: "en/" },
    ],
  },
}
```

`guide.md` 옆에 `guide.ko.md`를 두는 구성이라면 `[{ code: "en" }, { code: "ko", suffix: ".ko" }]`로 씁니다. 접두어와 접미사가 모두 없는 언어는 하나만 둘 수 있으며, 다른 언어에 속하지 않는 문서를 모두 받습니다.

문서 집합마다 언어별 경로가 다르면 이름을 붙인 그룹으로 나눌 수 있습니다.

```js
export default {
  sourceRoot: "docs",
  check: {
    translationGroups: [
      {
        name: "guides",
        languages: [
          { code: "ko", prefix: "guides/ko/" },
          { code: "en", prefix: "guides/en/" },
        ],
      },
      {
        name: "terms",
        languages: [
          { code: "ko", prefix: "terms/ko/" },
          { code: "en", prefix: "terms/en/" },
        ],
      },
    ],
  },
}
```

그룹 이름은 비어 있지 않아야 하며 서로 달라야 합니다. 언어 경로 패턴도 서로 겹칠 수 없습니다. 언어 코드는 그룹마다 다시 쓸 수 있습니다. `translations`와 `translationGroups`는 함께 설정할 수 없습니다.

누락된 문서와 앵커, 공개 여부는 각 그룹 안에서만 비교합니다. `cudoc/counterpart`도 같은 그룹의 번역본만 반환합니다.

검사기는 번역 문서의 차이를 세 가지 코드로 보고합니다. 대응 문서가 없는 문서는 `missing-translation`입니다. 언어를 바꾸는 링크가 `#setup`을 유지하더라도 번역본에 해당 앵커가 없으면 페이지 맨 위로 이동합니다. 한쪽에만 명시 앵커가 있으면 앵커가 없는 문서에 `translation-anchor-mismatch`를 보고합니다. 공개 문서의 대응 문서가 비공개이면 `translation-visibility`입니다.

번역 중에는 대응 문서가 없을 수 있으므로 셋 모두 경고이며, 빌드가 어디까지 허용할지는 `--strict`나 `ignore`로 정합니다.

## unstable-anchor 경고

제목이 겹치면 두 번째 제목의 자동 생성 앵커에 접미사가 붙습니다.

```md
## 개요 → #개요

## 개요 → #개요-1
```

**`#개요-1`을 가리키는 링크는 그 위에 `## 개요`를 하나 더 넣어도 깨지지 않습니다. 접미사가 바뀌므로 다른 절을 가리킵니다.** 모든 호스트가 이렇게 동작합니다. 링크가 여전히 유효하므로 잘못된 대상을 가리키는지 검사기로 확인할 수 없습니다.

검사기는 접미사가 없는 앵커도 함께 있을 때 이 링크를 경고합니다. `## Version 2`는 제목 글자 자체로 `#version-2`를 만들고, 무엇도 이 앵커를 밀어내지 않습니다. 대상 제목에 명시적 앵커를 달면 이 문제는 아예 발생하지 않습니다.

```md
## 개요 (#deployment-overview)
```

위험을 감수하기로 한 프로젝트라면 끌 수 있습니다.

```js
export default {
  sourceRoot: "docs",
  check: { ignore: ["unstable-anchor-link"] },
}
```

## unmatched-replacement 경고

`find`가 아무것도 찾지 못한 `replace` 규칙은 아무것도 실패시키지 않습니다. `replace`는 가져온 복사본을 그 페이지에 맞게 손보는 기능이므로, 임베드는 다르게 쓰일 것을 전제로 작성된 자리에 원본의 표현을 그대로 보여 줍니다. 대개 원본 쪽 표현이 바뀌었는데 이쪽 규칙이 남아 있는 경우입니다.

```
guide.md
  6:12  warning unmatched-embed-replacement was reworded away
        replacement 1 found no "was reworded away" in what this embed copies from reference, so nothing was changed. The source may have been reworded; literal rules are case-sensitive.
```

**선택된 절 어디에서도** 맞지 않은 규칙만 보고합니다. 규칙 목록은 선택된 절 전부에 적용되므로, `depth: 2`로 여러 절을 고른 상태에서 한 절만 겨냥한 규칙은 나머지 절에서 아무것도 찾지 못하는 것이 정상입니다. 규칙은 해석기가 적용하는 방식 그대로, 순서대로 앞 규칙의 결과에 대고 확인합니다. `replace`가 복사본 안에 중첩된 임베드를 다시 쓰면, 그 임베드의 규칙은 복사하는 페이지에 보고합니다. → [찾기와 바꾸기](./embedding.ko.md#찾기와-바꾸기)

## 빈 셀 경고

[열을 직접 정의한](./embedding.ko.md#열을-직접-정의하기) 표 임베드는 좌표 위치의 표, 첫 문단, 상위 제목처럼 모든 행이 가져야 할 것을 적어 둡니다. 절에 그것이 없으면 해석기는 빈 셀을 렌더링하고 아무것도 실패하지 않으므로, 검사기가 어느 열, 어느 행이 왜 비었는지 알려 줍니다.

```
guide.md
  4:11  warning empty-embed-cell     /docs/rest-api.md
        column 2 "Method" is empty for the row from docs/rest-api#charge: expected table 0 in docs/rest-api#charge, found 0 tables after skipping those headed "Requirements"
```

매핑으로 쓴 열만 보고합니다. 표로 시작하는 절의 축약형 `summary`가 비는 것은 정상입니다. 설정에 등록되지 않은 추출기를 부르는 열은 대신 `invalid-embed-spec` 오류입니다.

`select`가 출처의 어떤 절과도 맞지 않으면 그 출처에 `missing-embed-anchor` 하나를 보고하고, 행마다 빈 셀을 보고하지 않습니다. 표에는 판단할 행이 없고, 고칠 곳은 선택입니다.

## unmatched-order 경고

[트리](./embedding.ko.md#문서-트리-그리기)의 `order`는 적은 이름을 먼저 둡니다. 첫 층의 어느 줄도 가리키지 않는 항목은 아무것도 옮기지 않고, 트리는 조용히 제목 순서로 남습니다. 그래서 검사기가 그 항목과, 항목이 가리켰을 법한 제목을 함께 알려 줍니다.

```
guides/index.md
  9:11  warning unmatched-tree-order Overveiw
        order names "Overveiw", which is not on the tree's first level, so it moves nothing. An entry matches a document's file name or a line's title.
        available: "Install", "Overview"
```

항목은 확장자를 뺀 문서 파일 이름이나 줄의 제목과 유니코드 NFC로 비교합니다. `...`는 보고하지 않습니다.

## 파싱되지 않는 임베드 블록

임베드 블록은 YAML입니다. 파싱되지 않거나 cudoc에 없는 키를 쓴 블록은 블록 기준이 아니라 파일 기준 줄 번호와 함께 보고됩니다.

```
guide.md
  3:1  error   invalid-embed-spec   embed block 1
       replace[0]: unknown key "regexp". Known keys: find, replace, regex, flags
```

블록, `select`, 각 `replace` 규칙의 세 계층 모두에서 모르는 키를 거부합니다. 무시되는 키는 조용히 실패하기 때문입니다. `regex`를 `regexp`로 잘못 쓰면 정규식이 문자열로 취급되어 아무것도 찾지 못합니다.

## cyclic-embed 오류

복사한 절이 첫 번째 절을 다시 복사해 오는 무언가를 임베드하면 그 임베드는 끝나지 않습니다. 검사기는 임베드의 `replace` 규칙이 절을 다시 쓴 뒤, 해석기가 전개하는 방식대로 복사되는 모든 절 안의 임베드를 따라가며, 연쇄에 참여하는 펜스마다 그 연쇄를 보고합니다. 다음은 `guide.md`가 `reference.md#limits`를 임베드하고, 그 절이 `guide.md` 전체를 임베드하는 경우입니다.

```
guide.md
  3:1  error   cyclic-embed         embed block 1
       embed block 1 never finishes: reference#limits -> guide#* -> reference#limits. Each embed copies content that embeds the next, back to the first.

reference.md
  5:1  error   cyclic-embed         embed block 1
       embed block 1 never finishes: guide#* -> reference#limits -> guide#*. Each embed copies content that embeds the next, back to the first.

2 errors in 2 of 2 documents
```

`#*`는 문서 전체입니다. 더 좁은 절을 임베드하거나, 공유하는 글을 어느 쪽도 임베드하지 않는 문서로 옮겨 연쇄를 끊습니다.

## imported-component 오류

원본 파일이 스스로 `import`한 컴포넌트는 복사본이 놓이는 문서에서 렌더링되지 않습니다. import 문은 그 파일에 남고, 임베드하는 문서에는 그 이름의 바인딩이 없으므로 페이지가 렌더링되지 않습니다. 호스트가 이름을 알고 있는 컴포넌트는 임베드된 절 안에서도 그대로 동작하는데, MDX 호스트가 복사본을 자기 컴포넌트 매핑으로 렌더링하기 때문입니다. 이 오류는 같은 복사본이 일으키는 이식성 경고 옆에 함께 보고됩니다.

```
guide.md
  4:11  warning unportable-embed-component widget.mdx#live
        this embed copies <Chart> out of widget. Neither this host nor standalone HTML export can render them. Keep embedded sections to Markdown, or pass a renderer for each name.
  4:11  error   imported-embed-component widget.mdx#live
        this embed copies <Chart> out of widget, which imports it in its own file. guide has no such import, so the spliced copy cannot render it. Provide the component through the host's shared components, import it in guide as well, or move it out of the embedded section.
```

호스트의 공용 컴포넌트(`mdx-components.tsx`, `MDXProvider`, 테마)로 제공하거나, 임베드하는 문서에서도 import하거나, 임베드되는 절 밖으로 옮깁니다. 임베드하는 문서가 같은 이름을 import하면 보고하지 않습니다. 복사본 안에 중첩된 임베드가 가져오는 컴포넌트도 원본이나 거쳐 온 문서가 import했으면 포함하며, 오류는 페이지의 펜스 위치에 보고합니다.

## unportable-component 경고

임베드는 컴포넌트를 다른 문서로 실어 나르고, 그 문서에서는 HTML 내보내기가 한 번도 건네받은 적 없는 이름을 렌더링해야 합니다. 컴포넌트를 소유한 문서 안에서는 그 컴포넌트를 등록한 호스트가 렌더링하므로 문제가 없습니다.

`widget.mdx`에 컴포넌트가 있고 `guide.md`가 그 절을 임베드하는 경우입니다.

````md
```cudoc-embed
sources: [widget.mdx#live]
```
````

사이트는 `Chart`를 등록해 두었으므로 이 페이지를 렌더링합니다. `cudoc-export`에는 그런 등록부가 없으므로 거부합니다.

```
cudoc: no portable renderer for Chart at line ?
```

경고는 이 실패를 내보내기 시점에서 검사 시점으로 옮기고, 어떤 컴포넌트인지 이름을 알려 줍니다.

```
guide.md
  4:11  warning unportable-embed-component widget.mdx#live
        this embed copies <Chart> out of widget. Neither this host nor standalone HTML export can render them. Keep embedded sections to Markdown, or pass a renderer for each name.
```

검사 대상은 소스 문서 전체가 아니라 임베드가 실제로 복사하게 될 범위입니다. `select`나 `includeChildren: false`로 그 컴포넌트가 빠지거나 `replace` 규칙이 그 컴포넌트를 글로 바꾸면 경고도 울리지 않고, `render: { type: table }` 임베드는 글자와 서식만 옮기므로 아예 건너뜁니다. 검사는 수집이 사이트 자체의 컴파일러로 만든 사본을 읽으므로, HTML 주석이 든 Docusaurus 문서도 사이트가 렌더링하는 대로 판정합니다.

MDX 주석 `{/* … */}`은 컴포넌트가 아니며, 어느 렌더러도 그 자리에 아무것도 그리지 않습니다.

해결 방법은 두 가지입니다. 하나는 임베드하는 절을 Markdown으로만 쓰는 방법이며, 애초에 사실을 재사용할 수 있게 하는 것이 바로 이 방식입니다. 다른 하나는 HTML 내보내기와 컴포넌트가 모두 필요할 때 내보내기에 이름마다 렌더러를 넘기는 방법입니다.

```js
renderDocument(tree, { components: { Chart: (node) => "<figure>…</figure>" } })
```

HTML을 내보낼 일이 없는 프로젝트라면 끌 수 있습니다.

```js
export default {
  sourceRoot: "docs",
  check: { ignore: ["unportable-embed-component"] },
}
```

## duplicate-section 경고

같은 절을 두 번 담은 페이지는 그 절을 되풀이하는 복사 위치에서 `duplicate-embed-section`을 받습니다. 그 절은 페이지 자체의 절일 수도, 앞선 복사본의 절일 수도, 복사본 안에 중첩된 임베드가 가져온 절일 수도 있습니다. 복사본은 제목 id를 바꾸지만 컴포넌트가 가진 `id`는 바꾸지 않으므로, 페이지에 그 id가 되풀이됩니다. 그 절은 한 번만 임베드하거나 더 좁은 절을 임베드해야 합니다. `replace` 규칙이 사본에서 지운 절은 페이지에 없으므로 세지 않으며, 표 임베드는 절을 복사하지 않습니다.

## 임베드 정책

임베드가 무엇을 가져올 수 있는지 정하는 검사는 네 가지이며, 프로젝트가 필요한 것만 켭니다. 수집이 사이트 자체의 컴파일러로 블록을 만들면서 `embeds.json`에 기록한 내용, 즉 `replace`를 적용해 복사한 절과 복사본 안에 중첩된 임베드가 가져오는 내용을 읽습니다. 그래서 앵커가 있는 출처와 `select`는 실제로 가져오는 제목으로 판정합니다. → [절 고르기](./embedding.ko.md#섹션-안에서-섹션-고르기)

이전 버전의 `embeds.json`이 있으면 다시 수집할 때까지 `cudoc check`가 멈춥니다. 기록이 없는 블록은 판정할 수 없으며, 정책을 정했으면 펜스 위치에 그 정책의 코드로 오류가 됩니다. `checkReferences`가 비동기 컴파일러로 수집한 라이브러리를 준비 결과 없이 받을 때 그렇습니다. 블록이 해석하다 멈췄는데 `missing-embed-source`처럼 그 이유를 밝히는 오류가 오류로 남아 있지 않을 때도 그렇습니다. → [프로그래밍 방식](#프로그래밍-방식)

### 비공개 출처

공개 페이지가 비공개 문서의 절을 복사하거나, 표 행으로 가져오거나, 트리의 `sources`에 쓰면 `private-embed-source`입니다. 복사본 안에 중첩된 임베드가 가져오는 내용도 셉니다. 준비 단계는 그래도 복사합니다. 비공개 문서는 계속 임베드할 수 있고, 허용 여부는 검사에서 프로젝트가 정합니다. 공개 페이지가 이 검사를 통과해야 하는 사이트는 `severity`로 이 코드를 오류로 올립니다.

```js
export default {
  sourceRoot: "docs",
  private: ["internal/**"],
  check: { severity: { "private-embed-source": "error" } },
}
```

### 출처 규칙

`embedSources`는 어떤 문서가 어떤 문서의 내용을 가져올 수 있는지를 `private`와 같은 글롭 문법으로 `drafts/a.md` 같은 각 문서의 라이브러리 경로에 맞춰 정합니다. 규칙의 `sources`에 맞는 문서는 그 규칙의 `from`에 맞는 페이지에만 들어갈 수 있고, `from`이 없거나 비면 어느 페이지에도 들어갈 수 없습니다. 출처 하나에 규칙 여럿이 맞으면 `from`이 없는 규칙이 다른 규칙의 허용과 상관없이 막고, 그런 규칙이 없으면 하나만 허용해도 됩니다.

```js
check: {
  embedSources: [
    { sources: ["drafts/**"], from: ["drafts/**"] },
    { sources: ["archive/**"] },
  ],
}
```

이 설정에서 초안은 다른 초안에만 임베드할 수 있고, 보관한 페이지는 어디에도 임베드할 수 없습니다. 규칙은 복사, 표 행, 트리 줄에 똑같이 적용됩니다. 내용이 들어가는 모든 페이지에서 판정합니다. 페이지가 임베드한 절이 다시 초안을 임베드하면 그 초안도 그 페이지에 들어가므로 그 페이지 기준으로 판정합니다. 위반마다 출처, 페이지, 규칙을 밝힌 `excluded-embed-source` 오류가 납니다.

### 복사 하나에 탭 하나

`embedTabs: "single"`은 복사 하나가 탭 하나의 내용만 담게 합니다. 복사한 절이 탭 묶음 전체를 담으면 보고하고, 고른 제목들이 서로 다른 탭에 있거나 일부는 탭 안, 일부는 탭 밖에 있어도 보고합니다. 블록 하나의 여러 앵커나 여러 `sources`는 함께 세므로, 그런 복사는 탭마다 임베드 하나로 나눠야 합니다. `replace` 규칙이 만든 탭 묶음과 중첩된 임베드가 가져온 탭 묶음도 셉니다. 기본값 `any`는 아무것도 보고하지 않습니다.

### 허용 컴포넌트

`embedComponents`는 복사한 절이 담을 수 있는 컴포넌트를 `["Infobox", "Chart"]`처럼 이름으로 나열합니다. 이 옵션을 주면 다른 컴포넌트를 담은 복사는 그 이름을 밝힌 `disallowed-embed-component` 오류입니다. 이름은 `unportable-embed-component`가 보고하는 이름이며, 그 경고도 함께 보고됩니다. 복사본 안에 중첩된 임베드가 가져오는 컴포넌트도 셉니다. 표 임베드는 컴포넌트를 복사하지 않으므로 검사하지 않습니다.

## 내용 규칙

사이트 정책에 맞는지 문서의 호스트, 자산 경로, 콜아웃, 컴포넌트, MDX 표현식을 검사하며 직접 만든 규칙도 더할 수 있습니다. 모든 규칙이 소스 텍스트를 읽으므로 수집한 라이브러리와 디스크의 파일에서 같은 문제가 나옵니다.

| 옵션                     | 코드                     | 보고 대상                         |
| ------------------------ | ------------------------ | --------------------------------- |
| `forbiddenHosts`         | `forbidden-host`         | 목록의 호스트에 있는 주소         |
| `forbiddenAssetPrefixes` | `forbidden-asset-prefix` | 목록의 경로 아래에 있는 로컬 주소 |
| `requiredAssetPrefix`    | `missing-asset-prefix`   | 접두사 밖에 있는 절대 이미지 경로 |
| `allowedCallouts`        | `disallowed-callout`     | 목록에 없는 콜아웃 유형           |
| `forbiddenComponents`    | `forbidden-component`    | 목록의 MDX 컴포넌트나 HTML 태그   |
| `mdxExpressions`         | `mdx-expression`         | `true`일 때 단독 MDX 표현식       |
| `rules`                  | `custom-rule`            | 직접 만든 규칙이 보고한 결과      |

문법으로 읽은 것만 대상입니다. 코드 블록, 코드 스팬, HTML 주석, MDX 주석은 어떤 규칙에도 걸리지 않으며, MDX로 파싱되지 않는 파일은 Markdown으로 읽으므로 주소와 태그는 그대로 찾습니다.

실수 하나가 문서의 나머지를 가리지 않습니다. MDX로 파싱되지 않는 파일에서도 JSX 블록 안의 링크를 읽고, 닫히지 않은 `{`나 태그 뒤의 텍스트도 읽습니다. 닫히지 않은 `<pre>`, `<script>`, `<style>`, `<textarea>`는 다음 빈 줄에서 끝납니다.

### 호스트와 자산 경로

`forbiddenHosts: ["example.com"]`은 그 호스트와 모든 하위 도메인의 주소를 보고하고, `"*.example.com"`은 하위 도메인만 보고합니다. 포트나 스킴이 없는 `//` 주소도 같은 결과이며, 브라우저가 `https:\\example.com`과 `https:example.com`을 읽는 방식도 같습니다. `예시.kr` 같은 이름은 주소에 그대로 쓰든 퓨니코드로 쓰든 일치합니다. 링크, 이미지, 정의, 원시 HTML의 `href`와 `src`, MDX 컴포넌트의 주소 속성을 읽습니다.

HTML 주소에서는 문자 참조를 해석하고 양끝 공백을 제거한 뒤 검사합니다. 결과에는 원문 값을 표시합니다. → [내용 규칙](api-reference/node.ko.md#내용-규칙)

`forbiddenAssetPrefixes`는 `/internal/`처럼 `/`로 시작하는 경로를 나열합니다. 상대 경로는 해석된 사이트 경로로 판정하므로 `guide/a.md`의 `../internal/a.png`는 `/internal/a.png`입니다.

`requiredAssetPrefix: "/public/"`을 지정하면 이미지 절대 경로가 `/public/`으로 시작해야 합니다. Markdown 이미지와 HTML, MDX의 `<img>`에 적용하며 상대 경로와 외부 URL은 제외합니다. 접두사를 여러 개 지정하면 하나만 일치해도 됩니다.

### 콜아웃과 컴포넌트

`allowedCallouts: ["note", "warning"]`은 수집과 같은 방식으로 콜아웃을 읽으므로 `info`와 `note`, `danger`와 `caution`을 각각 같은 유형으로 봅니다. `{ exact: ["NOTE", "CAUTION"] }`은 대소문자와 철자까지 비교하므로 `[!NOTE]`는 통과하고 `[!note]`와 `[!INFO]`는 허용하지 않습니다. 편집기는 비슷한 유형을 빠른 수정으로 제안하며, `--fix`는 `[!note]`를 `[!NOTE]`로 고칩니다. 호스트의 지시문, 컨테이너, 컴포넌트는 이름을 한 가지 대소문자로만 알므로, 수정안으로도 편집기에서도 다른 대소문자를 제안하지 않습니다. `{}`나 철자가 틀린 키처럼 다른 형태로 쓰면 모든 콜아웃을 거부하지 않고 검사가 실패합니다.

읽는 형태는 `syntax.callout`을 따르며, 인용문이나 목록 항목 안에 있어도 읽습니다.

| `syntax.callout` | 읽는 형태                                                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `cudoc`          | `> [!TYPE]`만 읽음                                                                                                                |
| `host`           | 호스트 고유 형태. Docusaurus와 Starlight의 `:::type`, VitePress와 Eleventy의 `::: type`, VitePress의 `> [!TYPE]`, 콜아웃 컴포넌트 |
| `both`           | 위 두 행 모두                                                                                                                     |
| `off`            | 없음. 아무것도 읽지 않음                                                                                                          |

콜아웃 컴포넌트에 유형이 없으면 `note`로 검사합니다. 편집기는 따옴표로 감싼 유형 값을 바꿀 수 있을 때만 빠른 수정을 제안합니다. → [내용 규칙](api-reference/node.ko.md#내용-규칙)

`forbiddenComponents: ["Legacy", "iframe"]`은 MDX 컴포넌트와 원시 HTML 태그를 이름으로 지정합니다. 사용할 때마다 여는 태그의 이름 위치에 한 번씩 보고합니다.

### MDX 표현식

`mdxExpressions: true`는 본문에 쓴 `{...}` 표현식을 찾습니다. JSX 속성값과 전개 속성, 주석만 있는 표현식은 제외합니다. `{/* a */ x /* b */}`처럼 주석 사이에 코드가 있으면 보고합니다. MDX 구문 오류로 문서를 읽을 수 없을 때는 닫히지 않은 표현식도 찾습니다.

### 직접 만든 규칙

`rules`는 동기 함수를 받으므로 `.mjs` 설정이 필요합니다. 규칙마다 `name`이 있고 `source`나 `library` 중 함수가 정확히 하나 있어야 합니다.

```js
export default {
  // ...
  check: {
    rules: [
      {
        name: "no-todo",
        source: ({ text, visibleText }) => {
          const at = visibleText.indexOf("TODO")
          if (at < 0) return []
          const lines = text.slice(0, at).split("\n")
          const column = lines.at(-1).length + 1
          const line = lines.length
          return [
            {
              message: "게시하기 전에 TODO를 끝내야 합니다",
              reference: "TODO",
              position: {
                start: { line, column },
                end: { line, column: column + 4 },
              },
            },
          ]
        },
      },
      {
        name: "korean-page",
        library: ({ documents }) =>
          documents.flatMap((doc) =>
            doc.id.startsWith("en/") &&
            !documents.some((other) => other.id === `ko/${doc.id.slice(3)}`)
              ? [
                  {
                    sourcePath: `docs/ko/${doc.id.slice(3)}.md`,
                    message: `${doc.id}의 한국어 문서를 작성해야 합니다`,
                  },
                ]
              : [],
          ),
      },
    ],
  },
}
```

`source(file)`은 문서 하나의 `id`, `sourcePath`, `format`, `private`, `text`, `visibleText`, `tree`를 읽으며 수집이 실패해도 실행됩니다. `visibleText`는 코드, 원시 HTML, JSX 태그, `import`, `export`, 표현식을 공백으로 지우고 위치는 유지한 텍스트이고, 파일이 전혀 파싱되지 않으면 `tree`가 없습니다. `library(library)`는 수집한 라이브러리를 읽고, 결과마다 `documentId`로 문서를, 문서가 없는 파일은 작업 디렉터리 기준 `sourcePath`로 가리킵니다.

결과에는 `message`가 필요하고 `position`, `reference`, `suggestions`, `severity`, `fix`는 선택입니다. `reference`와 `suggestions`가 있으면 편집기의 빠른 수정이 되며, `position`이 파일 밖이면 검사가 실패합니다. 결과에 `severity`가 없으면 규칙의 `severity`를, 그것도 없으면 `error`를 쓰며, `severity: { "custom-rule": ... }`는 모든 규칙을 덮어씁니다. 규칙이 Promise를 반환하거나 예외를 던지면 규칙 이름과 함께 검사가 실패합니다.

### 수정안

고칠 값이 정해진 결과에는 `fix: { text, range? }`가 붙습니다. `text`가 범위를, 범위가 없으면 결과의 `position`을 대신합니다. 둘 다 없는 수정안은 검사를 실패시킵니다. `cudoc check --fix`는 모든 수정안을 파일에 쓰고 바꾼 내용을 보고하며, 편집기는 수정안마다 빠른 수정을 제안합니다. 직접 만든 규칙은 다음처럼 수정안을 냅니다.

```js
{
  name: "color",
  source: ({ visibleText }) => {
    const at = visibleText.indexOf("colour")
    if (at < 0) return []
    const lines = visibleText.slice(0, at).split("\n")
    const start = { line: lines.length, column: lines.at(-1).length + 1 }
    const end = { line: start.line, column: start.column + 6 }
    return [{ message: "color로 써야 합니다", position: { start, end }, fix: { text: "color" } }]
  },
}
```

`--fix`는 캐시 없이 모든 결과를 다시 찾고, 검사가 읽은 텍스트를 고칩니다. `cudoc collect` 뒤에 고친 파일은 다음 수집까지 건드리지 않으며, `--source`에서는 검사하는 동안 바뀐 파일을 건드리지 않습니다. 같은 텍스트를 바꾸는 수정안 둘은 첫 번째만 적용하므로, 나머지는 검사를 다시 실행해야 합니다. `--format json` 결과는 적용한 수정안을 `fixed`에, 남긴 수정안을 이유와 함께 `notFixed`에 담습니다. → [CLI](api-reference/node.ko.md#cli)

`cudoc collect` 뒤에 쓴 수정안은 라이브러리를 파일보다 뒤처지게 하므로, 빌드하기 전에 다시 수집해야 합니다. 그때까지 고친 절의 임베드는 예전 텍스트를 보이고, `cudoc-embed` 펜스가 있는 페이지는 오래된 임베드로 빌드에 실패합니다. 텍스트 보고서는 끝에서 이를 알리고, JSON 결과는 `recollect: true`를 씁니다. `--format github`에서는 수정 요약을 주석과 별도로 stderr에 씁니다.

### 캐시

명령은 내용 규칙의 결과를 라이브러리 옆 `<outDir>.check-cache.json`에 보관하므로, 바뀌지 않은 문서는 읽기만 하고 다시 파싱하거나 검사하지 않습니다. 문서, 옵션, 규칙의 함수 본문, 설정 파일이 바뀌면 다시 검사하며, 수정안이 있는 결과를 낸 문서는 항상 다시 검사합니다. 받은 문서 말고 다른 파일을 읽는 규칙은 오래된 결과를 남길 수 있으므로, 그런 규칙에는 `check`에 `cache: false`를 지정해야 합니다. → [내용 규칙](api-reference/node.ko.md#내용-규칙)

규칙은 함수 본문으로 캐시에 들어가며, 본문은 함수가 감싼 값을 보여 주지 않습니다. 명령은 설정 파일의 텍스트를 더하므로 그 파일의 상수는 반영되지만, 설정 파일이 가져오는 모듈의 값은 반영되지 않습니다. 팩토리로 만든 규칙이나 `checkReferences`와 `checkSources`를 직접 부르는 경우에는 그 값과 함께 바뀌는 `cacheKey`를 `check`에 주거나 `cache: false`를 지정해야 합니다.

캐시 파일은 `outDir` 안이 아니라 옆에 놓입니다. 기본값 `.cudoc/documents`에서는 `.cudoc/documents.check-cache.json`이 되어 무시한 `.cudoc/`에 들어갑니다. `outDir`를 `.cudoc/` 밖에 두면 `<outDir>.check-cache.json`을 `.gitignore`에 추가하거나, `cache`를 무시한 파일로 지정해야 합니다.

### 수집 없이 검사

`cudoc check --config cudoc.config.mjs --source`는 디스크에 저장된 파일을 직접 검사합니다. 내용 규칙과 `source` 규칙을 실행하고 수집 결과가 필요한 검사는 건너뜁니다. 수집에 실패하면 언어 서버도 원문 검사 결과만 갱신하고 나머지 진단은 유지합니다.

`check`에 내용 규칙이나 `source` 규칙이 없으면 `--source`는 아무것도 검사하지 않으며, 보고서가 그렇게 알립니다. 링크, 앵커, 임베드는 라이브러리가 필요하므로 `cudoc collect` 뒤에 `cudoc check`로 검사해야 합니다.

## 옵션

수집 설정 안의 `check`는 다음 옵션을 받습니다.

| 옵션                     | 효과                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `ignore`                 | 결과에서 제외할 진단 코드 목록. 원문 검사와 전체 검사 모두 알 수 없는 코드를 지정하면 실패함                  |
| `severity`               | 코드마다 원래 심각도 대신 쓸 심각도(`{ "unmatched-embed-replacement": "error" }` 등). 모르는 코드는 검사 실패 |
| `embedSources`           | 어떤 문서를 어디에 임베드할 수 있는지 정하는 `{ sources, from? }` 규칙. [위](#출처-규칙) 참고                 |
| `embedTabs`              | `"single"`이면 복사 하나가 탭 하나의 내용만 담음. [위](#복사-하나에-탭-하나) 참고. 기본값 `"any"`             |
| `embedComponents`        | 복사한 절이 담을 수 있는 컴포넌트. [위](#허용-컴포넌트) 참고                                                  |
| `assetDirs`              | 이미지 탐색 경로 추가. 호스트의 `public`이나 `static`에 맞춤                                                  |
| `externalPaths`          | 같은 도메인에서 다른 앱이 담당하는 루트 상대 접두어(`/sdk` 등). 그 아래 링크는 검사하지 않음                  |
| `siteOrigins`            | 사이트를 제공하는 출처(`https://docs.example.com` 등). 그 출처의 절대 URL도 검사함                            |
| `translations`           | `{ code, prefix?, suffix? }` 형태의 언어 목록. [위](#번역)처럼 번역 문서를 비교함                             |
| `translationGroups`      | 이름을 붙인 독립적인 언어 그룹. [위](#번역) 참고                                                              |
| `anchorPattern`          | 모든 명시 앵커가 전체로 맞아야 하는 정규식(`[a-z0-9]+(?:-[a-z0-9]+)*` 등)                                     |
| `requireTitle`           | 글자가 있는 `#` 제목도 frontmatter `title`도 없는 문서를 보고함                                               |
| `requireAlt`             | 대체 텍스트가 없는 이미지를 보고함                                                                            |
| `unusedAssets`           | 작업 디렉터리 기준 글롭 패턴(`public/img/**` 등). 아무것도 참조하지 않는 파일을 보고함                        |
| `forbiddenHosts`         | 주소가 가리키면 안 되는 호스트. [위](#호스트와-자산-경로) 참고                                                |
| `forbiddenAssetPrefixes` | 로컬 주소가 시작하면 안 되는 사이트 경로. [위](#호스트와-자산-경로) 참고                                      |
| `requiredAssetPrefix`    | 절대 이미지 경로가 시작해야 하는 접두사. [위](#호스트와-자산-경로) 참고                                       |
| `allowedCallouts`        | 문서가 쓸 수 있는 콜아웃 유형. [위](#콜아웃과-컴포넌트) 참고                                                  |
| `forbiddenComponents`    | 문서가 쓰면 안 되는 MDX 컴포넌트와 HTML 태그. [위](#콜아웃과-컴포넌트) 참고                                   |
| `mdxExpressions`         | `true`면 단독 MDX 표현식을 보고. [위](#mdx-표현식) 참고                                                       |
| `rules`                  | 직접 만든 동기 규칙. [위](#직접-만든-규칙) 참고                                                               |
| `cache`                  | 내용 규칙 결과를 보관할 파일. `false`면 매번 모든 문서를 읽음. [위](#캐시) 참고                               |
| `cacheKey`               | 캐시가 결과를 나눠 보관하는 문자열. 규칙이 감싼 값과 함께 바꿈. [위](#캐시) 참고                              |
| `withoutBase`            | 루트 상대 경로에서 배포 기준 경로를 떼는 함수. 함수이므로 `.mjs` 설정에서만 줄 수 있음                        |
| `sourceRoot`             | 라이브러리 자체의 루트를 덮어씀. 디렉터리가 여럿이면 `roots`가 같은 역할                                      |

`severity`로 정한 심각도는 명령줄, `--strict`, 언어 서버가 모두 그대로 봅니다.

명령줄에는 플래그 여섯 개가 더 있습니다.

| 플래그            | 효과                                                                        |
| ----------------- | --------------------------------------------------------------------------- |
| `--format json`   | CI나 에디터를 위해 전체 결과를 출력                                         |
| `--strict`        | 경고도 `1`로 종료                                                           |
| `--format github` | GitHub Actions 주석을 출력. → [GitHub Actions에서](#github-actions에서)     |
| `--only <glob>`   | 파일이 패턴에 맞는 문서만 보고. → [GitHub Actions에서](#github-actions에서) |
| `--source`        | 수집 없이 파일을 검사. → [수집 없이 검사](#수집-없이-검사)                  |
| `--fix`           | 검사가 찾은 수정안을 파일에 씀. → [수정안](#수정안)                         |

## GitHub Actions에서

`--format github`는 문제마다 GitHub Actions 주석을 써서, 풀 리퀘스트가 해당 줄에 문제를 보여 주게 합니다. 한 작업 안에서 먼저 수집하고 검사합니다.

```yaml
# .github/workflows/docs.yml
name: docs
on: [pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: npx cudoc collect --config cudoc.config.mjs
      - run: npx cudoc check --config cudoc.config.mjs --format github
```

주석은 저장소 루트(`GITHUB_WORKSPACE`) 기준의 파일과 참조의 줄, 열을 적습니다. 깨진 링크가 두 개인 가이드는 다음을 출력하고, 평소의 마지막 줄을 덧붙입니다.

```
::error file=docs/guide.md,line=3,col=14,endLine=3,endColumn=32,title=cudoc missing-anchor::reference has no anchor #limit. Did you mean: reference.md#limits
::error file=docs/guide.md,line=3,col=46,endLine=3,endColumn=54,title=cudoc missing-document::no document or file for setup.md
2 errors in 1 of 2 documents
```

위치가 없는 문제는 파일 전체에 주석을 달고, `unused-asset`은 쓰이지 않는 파일 자체에 주석을 답니다. 종료 코드는 다른 형식과 같습니다.

`--only <glob>`은 작업 디렉터리 기준 파일이나 폴더 경로가 패턴에 맞는 문서로 보고를 좁히며, `exclude`처럼 맞추므로 `--only drafts`는 `drafts` 안의 문서를 고릅니다. 패턴이 여럿이면 여러 번 줍니다. 참조는 여전히 라이브러리 전체로 해석하므로, 고른 페이지가 다른 페이지를 가리켜도 평소처럼 검사합니다. 출력과 종료 코드는 고른 문서의 문제만 세고 `unused-asset`은 빼며, 요약의 문서 수와 참조 수는 라이브러리 전체 값을 유지합니다.

풀 리퀘스트가 바꾼 파일만 검사하는 작업은 바뀐 파일마다 `--only`를 하나씩 넘기며, `name.md`만 쓰면 모든 폴더의 같은 이름에 맞으므로 맨 위의 파일은 `./name.md`로 넘깁니다. 패턴은 작업 디렉터리 밖을 가리킬 수 없고 그 밖의 문서는 고르지 않으므로, `../shared` 같은 루트의 문서를 고르려면 모든 루트를 담은 폴더에서 검사를 실행합니다.

## 코딩 에이전트에게

코딩 에이전트는 검사할 때마다 먼저 수집해야 참조를 정확히 고칩니다. 검사는 마지막 수집이 출력한 라이브러리를 읽으므로, 수집하지 않고 다시 검사하면 이전 상태를 보고합니다. `--format json`은 결과 전체를 출력하며, 문제마다 다음 필드가 있습니다.

| 필드                     | 뜻                                                      |
| ------------------------ | ------------------------------------------------------- |
| `code`, `severity`       | 무엇이 잘못되었는지와 실행을 실패시키는지               |
| `sourcePath`, `position` | 문서의 라이브러리 경로와 참조의 줄, 열 범위             |
| `reference`              | 원문에 쓴 그대로의 참조                                 |
| `message`                | 텍스트 형식이 출력하는 설명                             |
| `suggestions`            | 있으면 `reference`를 바꿔 문제를 고칠 값, 가까운 것부터 |
| `available`              | 대상이 실제로 가진 앵커나 이름                          |

`cudoc init --agents`는 자동으로 설정할 수 있을 때 사이트 최상위의 `AGENTS.md`에 참조 검사 지침을 추가합니다. 다른 Markdown 파일은 `--agents CLAUDE.md`처럼 지정합니다.

Init이 수동 추가를 안내하면 출력한 지침을 직접 추가합니다. 기존 설정 파일의 내용이 템플릿과 다르면 지침을 직접 추가합니다. → [자동 쓰기 조건](./api-reference/node.ko.md#cli)

지침을 직접 추가하려면 사이트가 수집하거나 게시하거나 덮어쓰는 폴더 밖의 Markdown 파일에 아래 블록을 복사합니다. 해당 폴더에 그 파일로 이어지는 심볼릭 링크가 없는지 확인합니다. 필요하면 `npm` 명령을 사이트의 패키지 관리자와 스크립트 이름에 맞게 바꿉니다.

```md
## Checking documentation references

- After editing documents, run `npm run collect`, then `npm run --silent check -- --format json`, whose output is the JSON alone.
- When collection fails, fix the error it names first. A missing embed source or section stops it, and a check then reads the previous library.
- Always collect again before checking again; the check reads the last collection.
- `sourcePath` is the document's path in the library. Under `roots` in `cudoc.config.mjs`, drop the `base` of the root it starts with and join the rest to that root's `dir`; under `sourceRoot`, join it to that folder, and `check.roots` or `check.sourceRoot` take their place when set. An `unused-asset` issue names its file from the working directory.
- For each issue with a `position`, open that file there and fix `reference`. `suggestions` and `available` name targets that exist, not the one the author meant: open the target, compare each candidate's heading and text with the sentence around `reference`, and ask the author when it stays unclear.
- An `unused-asset` issue has no `position`: link the file it names from a document, or delete the file.
- Repeat until a check of every document, without `--only`, exits 0. Do not silence a code in `check.ignore` to make it pass.
```

### 깨진 앵커에서 종료 코드 0까지

이 기록은 문서 두 개인 사이트에서 블록을 적힌 대로 따릅니다. `docs/api/guide.md`는 재시도 한도를 없는 앵커인 `../limits.md#limit`로 링크하고, `docs/limits.md`에는 `#limits`(초당 요청)와 `#limit-retries`(429 뒤 재시도) 절이 있습니다. `npm run --silent check -- --format json`은 다음을 출력하고 1로 끝납니다.

```json
{
  "issues": [
    {
      "code": "missing-anchor",
      "severity": "error",
      "message": "limits has no anchor #limit",
      "reference": "../limits.md#limit",
      "available": ["top", "limits", "limit-retries"],
      "suggestions": ["../limits.md#limits"],
      "documentId": "api/guide",
      "sourcePath": "api/guide.md",
      "position": {
        "start": {
          "line": 3,
          "column": 63,
          "offset": 80
        },
        "end": {
          "line": 3,
          "column": 81,
          "offset": 98
        }
      }
    }
  ],
  "documentCount": 2,
  "checkedReferences": 1
}
```

첫 제안인 `#limits`는 철자가 가장 가까운 id이고, 요청 한도 절입니다. 에이전트는 루트와 `sourcePath`로 찾은 `docs/limits.md`를 열고, 재시도 문장에 맞는 제목이 "Retries after a 429"임을 확인합니다. `../limits.md#limit-retries`로 고치고 `npm run collect`를 다시 실행하면, 검사는 `"issues": []`를 출력하고 0으로 끝납니다.

## 프로그래밍 방식

`checkReferences`는 넘겨받은 라이브러리에 같은 검사를 실행하고, `formatCheckResult`는 그 결과를 명령줄이 출력하는 형식 그대로 씁니다. 임베드 정책이 호스트 빌드가 끼우는 내용을 읽도록, `collectDocuments`가 돌려주는 라이브러리의 준비 결과도 함께 넘깁니다.

```js
import { collectDocuments } from "@cudoment/cudoc/node/watch"
import { checkReferences } from "@cudoment/cudoc/node/check"
import { formatCheckResult } from "@cudoment/cudoc/node/report"

const { library, prepared } = await collectDocuments(config)
const result = checkReferences(
  library,
  { ignore: ["unstable-anchor-link"] },
  prepared,
)
if (result.issues.length) console.log(formatCheckResult(result))
```

감시와 함께 쓸 때 유용합니다. `cudoc collect --watch`가 실행하는 [`watchDocuments`](./api-reference/node.ko.md#감시)는 회차마다 `onPass`로 결과를 알려 주므로, 사이트는 거기서 그 회차의 라이브러리를 검사할 수 있습니다. → [Node API 레퍼런스](./api-reference/node.ko.md#참조-검사)

## 편집기에서

`cudoc lsp`는 같은 검사를 표준 입출력의 언어 서버로 제공하므로, 언어 서버를 실행할 수 있는 편집기라면 어디서나 쓸 수 있습니다.

```sh
cudoc lsp --config cudoc.config.mjs
```

편집기가 연결될 때와 저장할 때마다 `cudoc collect`가 읽는 설정으로 라이브러리를 `cudoc collect --watch`처럼 증분 수집하고, 설정의 `check` 옵션으로 검사합니다. 각 문제는 해당 파일의 해당 줄에 표시되며, 검사가 제안하는 수정(비슷한 문서 이름, 변수, 대소문자)은 참조 부분만 바꾸는 빠른 수정으로 제공됩니다. 파일이 검사한 대로 저장되어 있으면 문제의 [수정안](#수정안)이 먼저 나옵니다.

`translations`나 `translationGroups`를 설정하면 `cudoc/counterpart` 요청이 문서의 다른 언어 버전을 반환하므로, 번역본을 옆에 여는 명령을 만들 수 있습니다.

VS Code처럼 서버 대신 파일을 감시하는 편집기에서는 체크아웃처럼 디스크의 파일이 바뀔 때에도 회차를 실행합니다. 서버가 `outDir`에 직접 쓰는 파일, `.next`나 `_site` 같은 빌드 폴더, 같은 작업 공간에 열린 다른 사이트의 라이브러리가 바뀔 때에는 실행하지 않습니다.

컴파일되지 않는 문서나 원본이 없는 임베드는 수집을 멈춥니다. 이때 편집기는 그 이유를 해당 줄의 오류로 표시하고, 다른 문서에는 마지막 검사의 문제를 그대로 둡니다.

설정으로는 사이트가 수집할 때 쓰는 설정을 컴파일러까지 그대로 넘깁니다. 모든 호스트 가이드의 `cudoc.config.mjs`가 그 설정입니다. 기본 export는 수집기의 설정 전체이며, 그 옆에 `check` 옵션을 둡니다. Next.js를 뺀 모든 호스트에서 `compiler`와 `compilerId`를 적고, Next.js는 `host: "next"`가 둘 없이 수집합니다.

서버는 수집한 라이브러리를 `outDir`에 저장하므로, 사이트 빌드는 편집기가 마지막으로 검사한 라이브러리를 읽습니다. 검사만 설정한 파일을 넘기면 그 컴파일러가 라이브러리를 수집한 컴파일러와 다르므로, 서버는 사이트가 읽는 라이브러리를 바꾸지 않고 아무것도 수집하지 않은 채 두 컴파일러를 밝힌 오류를 기록합니다. 이 거부는 `outDir`에 그 라이브러리가 있어야 동작합니다. 새로 클론했거나 `.cudoc`을 지운 뒤에는 서버가 받은 파일로 수집하므로, 사이트를 먼저 한 번 빌드합니다.

### VS Code에서

cudoc 확장 프로그램 `cudoment.cudoc`은 프로젝트에 설치된 언어 서버를 실행합니다. 패키지 `cudoc-<version>.vsix`는 `vscode-v<version>` [릴리스](https://github.com/cudoment/cudoc/releases)마다 붙어 있습니다. **Extensions: Install from VSIX…** 명령이나 `code --install-extension cudoc-1.10.2.vsix`로 설치합니다.

설정 파일이 있는 작업 영역 폴더마다 서버를 하나씩, 그 파일의 폴더에서 프로젝트가 설치한 `@cudoment/cudoc`로 실행합니다. 이 패키지는 1.2.0 이상이어야 하며, 서버는 Node.js 22 이상으로 실행합니다. 찾을 위치는 두 설정이 정합니다.

| 설정               | 기본값             | 의미                                    |
| ------------------ | ------------------ | --------------------------------------- |
| `cudoc.configPath` | `cudoc.config.mjs` | 작업 영역 폴더 기준의 설정 모듈입니다   |
| `cudoc.nodePath`   | `node`             | 서버를 실행하는 Node.js 실행 파일입니다 |

설정이 사이트의 컴파일러를 가져와 실행하므로, 제한 모드에서는 확장 프로그램이 동작하지 않습니다. 작업 영역을 신뢰해야 시작합니다. 설정 파일이 없는 폴더는 그대로 두며, 서버를 시작하지 못한 다른 이유는 **cudoc** 출력 채널과 알림에 표시합니다.

설정의 기본 export에 `compiler`가 없으면 확장 프로그램은 `host`가 `markdown`, `html`, `next`일 때만 시작합니다. `host`와 `compiler`를 모두 적지 않은 파일로는 일반 Markdown 사이트의 설정과 [빌드에 넣기](#빌드에-넣기)의 검사 전용 설정을 구분할 수 없으므로 시작하지 않습니다. 일반 Markdown 사이트라면 `host: "markdown"`을 적습니다. 그 밖의 사이트라면 호스트 가이드처럼 사이트가 수집할 때 쓰는 `compiler`와 `compilerId`를 파일에 넣습니다.

명령 팔레트에는 cudoc 명령이 세 가지 있습니다.

- **cudoc: Restart Language Server**는 설정이나 설치한 패키지가 바뀐 뒤 모든 서버를 다시 시작합니다.
- **cudoc: Open Translation**은 `cudoc/counterpart`로 현재 문서의 번역본을 옆에 엽니다.
- **cudoc: Show Output**은 서버의 기록과 서버가 없는 폴더의 이유를 보여 줍니다.

## 하지 않는 것

다음 세 가지는 검사 밖에 있습니다.

- **외부 링크 도달성 확인.** 위에 적은 대로 범위 밖입니다.
- **저장하지 않은 글의 검사.** 검사는 디스크의 파일을 읽으므로, `cudoc check`와 마찬가지로 편집기에서도 저장할 때 실행됩니다. 편집기 밖에서 변경마다 검사하려면 `onPass`에서 `checkReferences`를 부릅니다.
- **수정안 추측.** `--fix`는 고칠 값이 정해진 수정안만 씁니다. 비슷한 이름처럼 그럴듯한 수정은 작성자가 고르는 빠른 수정으로 남습니다.
