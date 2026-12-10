import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GithubSanctum",
  description: "A local-first workspace for your GitHub pull requests.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
