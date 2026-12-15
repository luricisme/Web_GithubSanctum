import type { Metadata } from "next";
import localFont from "next/font/local";
import { AppNav } from "@/components/sections/shell/AppNav";
import { THEME_SCRIPT } from "@/lib/theme/script";
import "./globals.css";

// Self-hosted (no network at build or run time); next/font adds metric-matched fallback metrics for
// the body face, which keeps the layout from jumping when it loads. tokens.css reads the families
// through --font-face-body and --font-face-mono. Only the Latin subset is shipped, as before.
const fontBody = localFont({
  src: "../fonts/figtree-latin-wght-normal.woff2",
  weight: "300 900",
  display: "swap",
  variable: "--font-face-body",
});

// Code only: a monospace fallback needs no size adjustment (every monospace face is about 0.6em wide).
const fontMono = localFont({
  src: "../fonts/jetbrains-mono-latin-wght-normal.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-face-mono",
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: "GithubSanctum",
  description: "A local-first workspace for your GitHub pull requests.",
};

// The inline script applies a stored light or dark choice before the first paint, so there is no
// flash of the other theme. It sets an attribute before React hydrates, hence suppressHydrationWarning
// on <html> (specs/008-design-refresh/contracts/theme-persistence.md).
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${fontBody.variable} ${fontMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <AppNav />
        {children}
      </body>
    </html>
  );
}
