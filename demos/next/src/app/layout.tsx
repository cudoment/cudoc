import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "@cudoment/cudoc/styles.css";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "cudoc on Next.js", template: "%s - cudoc on Next.js" },
  description:
    "The cudoc host demo for Next.js: the create-next-app starter with a Markdown handbook and a feature tour.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
