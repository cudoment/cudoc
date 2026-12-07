import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";

// The documents under docs/, each served at /docs/<path>: the handbook,
// which `npm run sync` copies in, and the feature tour.
const DOCS = path.join(process.cwd(), "docs");

const fileOf = (slug: string[] = []) =>
  slug.length ? slug.join("/") : "index";

export function generateStaticParams() {
  return fs
    .readdirSync(DOCS, { recursive: true })
    .map((file) => String(file).split(path.sep).join("/"))
    .filter((file) => file.endsWith(".md"))
    .map((file) => file.replace(/\.md$/, ""))
    .map((file) => ({ slug: file === "index" ? [] : file.split("/") }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: PageProps<"/docs/[[...slug]]">): Promise<Metadata> {
  const { slug } = await params;
  const text = fs.readFileSync(path.join(DOCS, `${fileOf(slug)}.md`), "utf8");
  return { title: text.match(/^title: (.+)$/m)?.[1] };
}

export default async function Page({
  params,
}: PageProps<"/docs/[[...slug]]">) {
  const { slug } = await params;
  const { default: Content } = await import(`../../../../docs/${fileOf(slug)}.md`);
  return <Content />;
}
