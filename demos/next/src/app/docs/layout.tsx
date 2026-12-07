import Link from "next/link";
import { Notice, demo } from "../notice";

// The handbook and the tour: the notice bar, a header and the Markdown,
// styled by @tailwindcss/typography as the Next.js MDX guide suggests.
export default function DocsLayout({ children }: LayoutProps<"/docs">) {
  return (
    <div className="flex flex-col flex-1 bg-white font-sans dark:bg-black">
      <Notice />
      <header className="border-b border-black/[.08] dark:border-white/[.145]">
        <nav className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-4 text-sm font-medium">
          <Link href="/" className="font-semibold text-black dark:text-zinc-50">
            {demo.title}
          </Link>
          <Link href="/docs/">Handbook</Link>
          <Link href="/docs/tour/">Feature tour</Link>
          <a href={demo.links[1].url}>Guide</a>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-3xl px-6 py-12">
        <article className="prose prose-zinc max-w-none dark:prose-invert">
          {children}
        </article>
      </main>
    </div>
  );
}
