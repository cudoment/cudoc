// @ts-check
import { defineConfig } from "astro/config"
import starlight from "@astrojs/starlight"
import { unified } from "@astrojs/markdown-remark"
import cudocStarlight from "cudoc-starlight"
import { documentOptions } from "./cudoc.config.mjs"

export default defineConfig({
  // cudoc is a set of remark plugins, which only Astro's unified() processor runs.
  markdown: { processor: unified() },
  integrations: [
    starlight({
      title: "cudoc on Starlight",
      sidebar: [
        { label: "Documents", items: [{ autogenerate: { directory: "." } }] },
      ],
    }),
    cudocStarlight(documentOptions),
  ],
})
