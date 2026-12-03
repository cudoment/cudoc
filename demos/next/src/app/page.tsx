import Image from "next/image";
// Imported rather than named from public/, so its address carries the
// `basePath` the demo is published under.
import nextLogo from "../../public/next.svg";
import Link from "next/link";
// The three cudoc features every host demo puts on its home page.
import features from "../../../content/features.json";
import { Notice, demo } from "./notice";

export default function Home() {
  return (
    <div className="flex flex-col flex-1 items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <div className="w-full">
        <Notice />
      </div>
      <main className="flex flex-1 w-full max-w-3xl flex-col items-center justify-between gap-16 py-32 px-16 bg-white dark:bg-black sm:items-start max-sm:px-6">
        <div className="flex w-full flex-wrap items-center justify-between gap-4">
          <Image
            className="dark:invert h-5 w-[100px]"
            src={nextLogo}
            alt="Next.js logo"
            width={100}
            height={20}
            priority
          />
          <nav className="flex gap-5 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            <Link href="/docs/tour/">Tour</Link>
            <Link href="/docs/">Handbook</Link>
            <a href={demo.links[1].url}>Guide</a>
          </nav>
        </div>
        <div className="flex flex-col items-center gap-6 text-center sm:items-start sm:text-left">
          <h1 className="max-w-md text-3xl font-semibold leading-10 tracking-tight text-black dark:text-zinc-50">
            {demo.title}
          </h1>
          <p className="max-w-md text-lg leading-8 text-zinc-600 dark:text-zinc-400">
            One Markdown handbook, with sections reused across pages, richer
            tables and checked links, built by Next.js with{" "}
            <a
              href="https://nextjs.org/docs/app/guides/mdx"
              className="font-medium text-zinc-950 underline underline-offset-2 dark:text-zinc-50"
            >
              @next/mdx
            </a>
            . Read the{" "}
            <Link
              href="/docs/"
              className="font-medium text-zinc-950 underline underline-offset-2 dark:text-zinc-50"
            >
              Northlight handbook
            </Link>
            .
          </p>
        </div>
        <div className="flex w-full flex-col gap-4 text-base font-medium sm:flex-row">
          <Link
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground px-5 text-background transition-colors hover:bg-[#383838] dark:hover:bg-[#ccc] md:w-[210px]"
            href="/docs/tour/"
          >
            Take the feature tour
          </Link>
          <a
            className="flex h-12 w-full items-center justify-center rounded-full border border-solid border-black/[.08] px-5 transition-colors hover:border-transparent hover:bg-black/[.04] dark:border-white/[.145] dark:hover:bg-[#1a1a1a] md:w-[210px]"
            href={demo.links[1].url}
          >
            Read the setup guide
          </a>
        </div>
        <div className="grid w-full gap-6 sm:grid-cols-3">
          {features.map(({ title, description, tour, url }) => (
            <div key={title} className="flex flex-col gap-3">
              <h2 className="text-base font-semibold text-black dark:text-zinc-50">
                {title}
              </h2>
              <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                {description}
              </p>
              {tour ? (
                <Link
                  className="text-sm font-medium underline underline-offset-2"
                  href={`/docs/tour/#${tour}`}
                >
                  See it in the tour
                </Link>
              ) : (
                <a
                  className="text-sm font-medium underline underline-offset-2"
                  href={url}
                >
                  Open the handbook as a PDF
                </a>
              )}
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
