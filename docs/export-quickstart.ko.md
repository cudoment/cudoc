# 내보내기 시작하기

[English](./export-quickstart.md) | **한국어** | [전체 가이드](./README.ko.md)

새로 쓴 Markdown 폴더나 MkDocs, Hugo 같은 도구가 쓰던 폴더를 명령 한 번으로 HTML 사이트, PDF, Word로 만듭니다.

필요한 것은 Node.js 22 이상과 npm뿐이며, 사이트 생성기도 프레임워크도 설정 파일도 필요 없습니다. 첫 절은 빈 디렉터리에서 시작하고, 마지막 절은 같은 명령을 이미 있는 폴더에 실행합니다.

## 빈 디렉터리에서 시작하기

명령 두 번과 문서 두 개면 사이트 하나가 완성됩니다. 두 패키지를 설치합니다:

```sh
npm install @cudoment/cudoc cudoc-export
```

문서 두 개를 만듭니다. 공유할 사실은 `docs/reference.md` 한 곳에 둡니다:

```md
# 레퍼런스

## 한도 (#limits)

분당 100회까지 요청할 수 있습니다.

## 인증 (#authentication)

요청마다 액세스 토큰을 함께 보냅니다.
```

`docs/index.md`는 그 내용을 다시 적는 대신 가져다 씁니다:

````md
# 제품 가이드

> [!NOTE] 이 가이드에 대하여
> 아래 표는 레퍼런스 문서에서 만들어집니다.

```cudoc-embed
sources: [reference.md]
select: { depth: 2 }
render: { type: table }
```
````

빌드합니다:

```sh
npx cudoc-export build docs --out-dir site
```

`site/index.html`은 내비게이션과 제목 목차를 갖춘 사이트이며, 요약 표의 각 행은 `reference.html`의 해당 절로 이어집니다. 생성기가 문서를 수집하고 임베드를 처리해 HTML, 스타일, 로컬 자산을 씁니다. 문서를 고치고 같은 명령을 한 번 더 실행하면 그 문서를 가져다 쓰는 페이지가 전부 따라 바뀝니다.

`site/` 디렉터리를 통째로 건네거나 아무 정적 호스트에나 올릴 수 있습니다. 출력물에는 서버도 번들러도 CDN도 필요 없으므로 `file://`로 열어도 URL로 열 때와 똑같이 동작합니다.

## PDF와 Word 더하기

PDF는 헤드리스 브라우저로 인쇄하며, cudoc-export가 이 브라우저를 한 번 설치합니다:

```sh
npx cudoc-export install-browser
npx cudoc-export build docs --out-dir site --format html --format pdf --format docx
```

이제 `site/`에는 각 페이지 옆에 `index.pdf`와 `index.docx`가 있고, 사이트와 같은 문서와 디자인 토큰으로 만들어집니다. npm 12 이상은 의존 패키지의 설치 스크립트를 건너뛰므로 브라우저는 별도 명령으로 설치합니다. → [PDF와 Word](./export.ko.md#pdf와-word)

## 이미 있는 폴더 내보내기

지금 쓰는 도구가 읽는 폴더에 같은 명령을 실행합니다. MkDocs는 `docs/`, Hugo는 `content/`입니다:

```sh
npx cudoc-export build docs --out-dir site --format html --format pdf --format docx
```

표준 Markdown은 쓴 그대로 렌더링됩니다. 제목, 목록, 표, 코드, 그림, 파일 사이의 링크가 그렇습니다. cudoc은 그 위에 자체 확장을 읽으므로, 콜아웃이나 임베드를 더하는 즉시 페이지에 나타납니다.

대상이 폴더 안에 없는 링크나 그림은 글자나 대체 텍스트를 남기고, 명령은 그 목록을 표준 오류에 출력합니다. 첫 누락에서 멈추려면 `--missing-targets error`를 더합니다. → [내보내기 링크와 자산](./api-reference/adapters.ko.md#내보내기-링크와-자산)

Markdown이 아닌 도구 고유의 문법은 페이지에 글자로 남습니다. 2026-12-03에 각 도구의 공식 문서를 통째로 내보냈고, 글자로 남은 것은 다음과 같습니다:

| 폴더                          | 내보낸 결과                                                                    | 글자로 남은 것                                 |
| ----------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------- |
| MkDocs Material, `docs/`      | HTML, PDF, Word. `docs/` 밖의 그림 6개는 대체 텍스트로 남음                    | 35쪽의 `!!!`, `???` 알림과 39쪽의 `=== "…"` 탭 |
| Hugo 공식 문서, `content/en/` | HTML. 용어집 링크 `(g)`처럼 Hugo의 렌더 훅이 바꾸는 링크 1,173개는 글자로 남음 | 478쪽의 `{{% include %}}` 같은 단축 코드       |

그 부분이 그려지기를 원하면 cudoc의 콜아웃, 탭, 임베드로 바꿔 씁니다. → [Markdown 문법](./syntax.ko.md)

내비게이션 파일이 없으면 사이트는 모든 문서를 폴더별로 나열합니다. `navigation` 목록으로 순서와 제목을 정합니다. → [내비게이션](./export.ko.md#내비게이션)

## 다음으로

한 번의 빌드가 더 만드는 결과는 내보내기 가이드에서 이어집니다:

- [HTML의 세 가지 형태](./export.ko.md#html의-세-가지-형태): 사이트, 파일 하나로 완결되는 페이지, 리뷰 페이지
- [완성 예시](./export.ko.md#완성-예시): 네 가지로 내보낸 핸드북과 그 PDF, Word
- [사이트 설정](./export.ko.md#사이트-설정): 내비게이션, 언어, 모양
