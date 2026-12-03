import { h } from "vue"
import { useData } from "vitepress"
import DefaultTheme from "vitepress/theme"
import "@cudoment/cudoc/styles.css"
import "./style.css"

// The demo's notice, from `themeConfig.demo`: the release that built these
// pages and where the tour, the guide, the source and the other demos are.
const Notice = () =>
  h("p", {
    class: "demo-notice",
    innerHTML: useData().theme.value.demo.html,
  })

export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      "home-hero-before": () => h(Notice),
      "doc-before": () => h(Notice),
    }),
}
