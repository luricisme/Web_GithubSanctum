import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "@/components/sections/pr/Markdown";
import { removedLinesFromHunk, suggestionLines } from "@/lib/pr/suggestion";

const render = (source: string, props: { diffHunk?: string } = {}) =>
  renderToStaticMarkup(createElement(Markdown, { source, ...props }));

const HOSTILE = [
  "<script>window.__pwned = 1</script>",
  '<img src=x onerror="window.__pwned=1">',
  '<a href="javascript:window.__pwned=1">raw link</a>',
  "[x](javascript:window.__pwned=1)",
  "[y](JaVaScRiPt:window.__pwned=1)",
  "[z](  javascript:window.__pwned=1)",
  "[d](data:text/html,<script>window.__pwned=1</script>)",
  "[rel](/relative/path) [frag](#top)",
  "![tracker](https://tracker.example/pixel.png)",
  "<!-- a hidden comment -->",
  "<style>body{display:none}</style>",
  '<div onclick="x()" class="evil" id="evil">text</div>',
].join("\n\n");

describe("Markdown: hostile text", () => {
  const html = render(HOSTILE);

  it("creates no script, style, image or event handler", () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<style/i);
    expect(html).not.toMatch(/<img/i);
    expect(html).not.toMatch(/\son[a-z]+=/i);
    expect(html).not.toContain("hidden comment");
  });

  it("keeps no javascript:, data: or relative address", () => {
    expect(html).not.toMatch(/javascript:/i);
    expect(html).not.toMatch(/href="data:/i);
    expect(html).not.toMatch(/href="(?!https?:|mailto:)/i);
  });

  it("lets no class or id from the text through", () => {
    expect(html).not.toContain("evil");
  });

  it("shows an image as the link 'Image: <alt>'", () => {
    expect(html).toMatch(
      /<a href="https:\/\/tracker\.example\/pixel\.png"[^>]*>Image: tracker<\/a>/,
    );
  });

  it("opens every link in a new tab with the safe rel", () => {
    const links = html.match(/<a [^>]*>/g) ?? [];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toContain('target="_blank"');
      expect(link).toContain('rel="noopener noreferrer nofollow"');
    }
  });

  it("allows mailto links", () => {
    expect(render("[mail](mailto:dev@example.com)")).toContain(
      'href="mailto:dev@example.com"',
    );
  });
});

describe("Markdown: formatting", () => {
  it("formats tables, task lists, code, quotes and lists", () => {
    const html = render(
      [
        "| a | b |",
        "|---|---|",
        "| `code` | **bold** |",
        "",
        "- [x] done",
        "- [ ] open",
        "",
        "> quoted",
        "",
        "```ts\nconst a = 1;\n```",
        "",
        "1. one",
        "2. two",
        "",
        "~~gone~~",
      ].join("\n"),
    );
    expect(html).toContain("<table");
    expect(html).toContain("<th");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<code");
    expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
    expect(html).toMatch(/<input[^>]*disabled/);
    expect(html).toContain("<blockquote");
    expect(html).toContain("<pre");
    expect(html).toContain("const a = 1;");
    expect(html).toContain("<ol");
    expect(html).toContain("<del>gone</del>");
  });

  it("scales headings down to plain bold paragraphs", () => {
    const html = render("# Big\n\n###### Small");
    expect(html).not.toMatch(/<h[1-6]/);
    expect(html).toContain("Big");
    expect(html).toContain("Small");
  });

  it("renders a very deeply nested quote and 100 KB of text without failing", () => {
    expect(() => render(`${"> ".repeat(200)}deep`)).not.toThrow();
    // Deeper than the parser can follow: shown as plain text, never a failed page.
    const tooDeep = render(`${"> ".repeat(30_000)}deep`);
    expect(tooDeep).toContain("deep");
    expect(tooDeep).not.toContain("<blockquote");
    const big = render("Line of filler text. ".repeat(5000));
    expect(big.length).toBeGreaterThan(100_000);
    expect(big).not.toMatch(/<script/);
  }, 30_000);
});

describe("Markdown: suggestions", () => {
  const hunk = "@@ -1,3 +1,3 @@\n context\n-gone\n+  return a * b;";

  it("shows 'Suggested change' with the old and new lines and no apply control", () => {
    const html = render("Try:\n\n```suggestion\n  return round(a * b);\n```", {
      diffHunk: hunk,
    });
    expect(html).toContain("Suggested change");
    expect(html).toContain("return a * b;");
    expect(html).toContain("return round(a * b);");
    expect(html).not.toMatch(/<button/i);
    expect(html).not.toMatch(/apply|commit suggestion/i);
  });

  it("shows only the new lines when the old ones are not known", () => {
    const html = render("```suggestion\nnew line\n```");
    expect(html).toContain("Suggested change");
    expect(html).toContain("new line");
    expect(html).not.toContain("Removed:");
  });

  it("derives the replaced lines from the hunk, skipping removed lines", () => {
    expect(removedLinesFromHunk(hunk)).toEqual(["  return a * b;"]);
    expect(removedLinesFromHunk(hunk, 2)).toEqual([
      " context".slice(1),
      "  return a * b;",
    ]);
    expect(removedLinesFromHunk("", 1)).toEqual([]);
    expect(removedLinesFromHunk(hunk, 0)).toEqual([]);
  });

  it("splits a suggestion into lines without a trailing empty one", () => {
    expect(suggestionLines("a\nb\n")).toEqual(["a", "b"]);
    expect(suggestionLines("")).toEqual([]);
    expect(suggestionLines("\n")).toEqual([]);
  });
});
