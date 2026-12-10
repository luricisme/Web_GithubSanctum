import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Self-hosted (no network at build or run time); next/font adds metric-matched fallback metrics.
// tokens.css reads the family through --font-face-body.
const fontBody = localFont({
  src: "../fonts/chivo-mono-latin-wght-normal.woff2",
  weight: "400 800",
  display: "swap",
  variable: "--font-face-body",
});

export const metadata: Metadata = {
  title: "GithubSanctum",
  description: "A local-first workspace for your GitHub pull requests.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={fontBody.variable}>
      <body>{children}</body>
    </html>
  );
}
