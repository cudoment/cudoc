// A complete export of a small documentation set: the site, a bound PDF and a
// Word file from one configuration. Build it from this directory with
//   npm run showcase
// which writes showcase-output/, the copy committed beside these sources,
// together with the standalone, review and hosted review samples.
export default {
  sourceRoot: "showcase",
  outDir: "showcase-output",
  libraryDir: ".cudoc/showcase-library",
  title: "Northlight Weather API",
  // What the site lists on the left, and so what it publishes.
  navigation: "showcase/nav.yml",
  // English files carry no suffix; Korean ones end in `.ko.md`.
  locales: { en: "English", ko: "한국어" },
  header: {
    links: [{ title: "GitHub", url: "https://github.com/cudoment/cudoc" }],
  },
  // The foot of every page. The link leads each language's pages to their
  // own version of the document.
  footer: {
    text: {
      en: "Northlight is a fictional product.",
      ko: "Northlight는 가상의 제품입니다.",
    },
    links: [
      {
        title: { en: "Getting started", ko: "시작하기" },
        doc: "getting-started.md",
      },
    ],
  },
  toc: { depth: 3 },
  // Linked after the built-in stylesheet, with the picture it loads.
  css: ["theme/brand.css"],
  // Authors write cudoc's own markers; no host syntax is in play here.
  syntax: {
    headingAnchor: "cudoc",
    badge: "cudoc",
    callout: "cudoc",
    tableCellList: "cudoc",
    link: "cudoc",
    tableNote: "cudoc",
  },
  calloutTypes: ["success"],
  // One value for the API host in every sample, and the tool that built this
  // copy, which the host demos built from the same documents name instead.
  variables: {
    "api.host": "api.northlight.example",
    "site.builder": "cudoc-export",
  },
  // A link the overview and the guide both make, defined once. A relative
  // address is read from the document that uses it.
  linkReferences: { "rate limits": "reference/limits.md#windows" },
  // A long list in a narrow cell is split across two columns.
  tableColumnLayout: [
    {
      section: { depth: 5, titles: ["Requirements"] },
      columnHeaders: ["Prerequisites"],
      split: { minItems: 4, columns: 2 },
    },
  ],
  // Parameter tables keep their description column readable in every format,
  // and date columns do not wrap.
  tableColumnWidths: [
    {
      widths: {
        Description: "18rem",
        Meaning: "16rem",
        Announced: "8rem",
        Effective: "8rem",
      },
    },
  ],
  tokens: {
    colors: {
      light: { accent: "#155e75", accentSoft: "#e0f2fe" },
      dark: { accent: "#67e8f9", accentSoft: "#164e63" },
    },
  },
  // Readers of the site can choose the theme.
  themeSwitch: true,
  formats: ["html", "pdf", "docx"],
  granularity: "both",
  links: "relative",
  page: {
    paper: "A4",
    header: { left: "{title}", right: "{date}" },
    footer: { center: "{page} / {pages}" },
    // A fixed date keeps the output identical from one build to the next.
    date: "2026-09-22",
    linkUrls: true,
    wideTables: { minColumns: 6 },
  },
  volume: {
    fileName: "northlight-handbook",
    cover: { image: "showcase/assets/cover.png" },
    contents: { title: "Contents", pageNumbers: true },
  },
}
