import { stripControl } from "@/lib/pr/text";

// Jira text as plain text for the AI to read (API v2 gives wiki markup, API v3 gives an ADF document).
// Pure. The result is still third-party text: callers cut it and `issueToMarkdown` breaks `<<<`.

type AdfNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
};

const tidy = (text: string) =>
  stripControl(text)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

function wiki(text: string): string {
  let out = text.replace(/\r\n?/g, "\n");
  // code and preformatted blocks keep their inner text
  out = out.replace(
    /\{(?:code|noformat)(?::[^}]*)?\}([\s\S]*?)\{(?:code|noformat)\}/g,
    "$1",
  );
  // colour, panel, quote and other macros: drop the tags, keep the content
  out = out.replace(
    /\{(?:color|panel|quote|anchor|status|toc|loadfile|attachments)(?::[^}]*)?\}/g,
    "",
  );
  out = out.replace(/\[~(?:accountid:)?[^\]]*\]/g, "@user");
  out = out.replace(/\[([^\]|]+)\|([^\]]+)\]/g, "$1 ($2)");
  out = out.replace(/\[(https?:[^\]]+)\]/g, "$1");
  out = out.replace(/!([^!\s]+)(?:\|[^!]*)?!/g, "(image $1)");
  out = out
    .split("\n")
    .map((line) => {
      const heading = /^h[1-6]\.\s+(.*)$/.exec(line);
      if (heading) return heading[1];
      if (/^\s*\|\|?.*\|\s*$/.test(line))
        return line
          .split(/\|\|?/)
          .map((cell) => cell.trim())
          .filter(
            (cell, index, all) =>
              cell !== "" || (index > 0 && index < all.length - 1),
          )
          .join(" | ")
          .trim();
      return line.replace(/^\s*[*#-]+\s+/, "- ");
    })
    .join("\n");
  out = out.replace(
    /(^|[\s(])\*(\S(?:[^*\n]*\S)?)\*(?=[\s).,;:!?]|$)/gm,
    "$1$2",
  );
  out = out.replace(/(^|[\s(])_(\S(?:[^_\n]*\S)?)_(?=[\s).,;:!?]|$)/gm, "$1$2");
  return out;
}

function adf(node: AdfNode, depth = 0): string {
  const children = (separator = "") =>
    (node.content ?? []).map((child) => adf(child, depth)).join(separator);
  switch (node.type) {
    case "text":
      return node.text ?? "";
    case "hardBreak":
      return "\n";
    case "mention":
      return String(node.attrs?.text ?? "@user");
    case "inlineCard":
    case "blockCard":
      return String(node.attrs?.url ?? "");
    case "emoji":
      return String(node.attrs?.text ?? node.attrs?.shortName ?? "");
    case "paragraph":
    case "heading":
    case "codeBlock":
      return `${children()}\n`;
    case "bulletList":
      return (node.content ?? [])
        .map((item) => `- ${adf(item, depth + 1).trim()}\n`)
        .join("");
    case "orderedList":
      return (node.content ?? [])
        .map((item, index) => `${index + 1}. ${adf(item, depth + 1).trim()}\n`)
        .join("");
    case "tableRow":
      return `${(node.content ?? []).map((cell) => adf(cell, depth).trim()).join(" | ")}\n`;
    default:
      return children();
  }
}

/** Plain text of a Jira text field: a wiki-markup string, an ADF document, or nothing. */
export function plain(
  input: string | Record<string, unknown> | null | undefined,
): string {
  if (input === null || input === undefined) return "";
  if (typeof input === "string") return tidy(wiki(input));
  return tidy(adf(input as AdfNode));
}
