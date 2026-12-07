// What next.config.ts says about the demo: the release that built it and
// where the tour, the guide, the source and the other demos are.
export const demo: {
  title: string;
  notice: string;
  links: { text: string; url: string }[];
} = JSON.parse(process.env.CUDOC_DEMO!);

export function Notice() {
  return (
    <p className="bg-zinc-900 px-6 py-2 text-center text-sm text-zinc-50">
      {demo.notice}:{" "}
      {demo.links.map((link, index) => (
        <span key={link.url}>
          {index ? ", " : ""}
          <a href={link.url} className="underline underline-offset-2">
            {link.text}
          </a>
        </span>
      ))}
    </p>
  );
}
