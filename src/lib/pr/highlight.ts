// Syntax colouring of a file's diff (spec FR-031, research R15). Server side only: DiffTable calls it,
// so no grammar reaches the browser.
import groovy from "highlight.js/lib/languages/groovy";
import { common, createLowlight } from "lowlight";
import type { DiffLine, Hunk, SyntaxKind, Token } from "./patch";

const lowlight = createLowlight({ ...common, groovy });
lowlight.registerAlias({ groovy: ["gradle", "gvy"] });

// shortcut: a patch past this stays plain; raise it if large files need colour and the page keeps up.
const MAX_CHARS = 100_000;

// highlight.js scopes to our five colours; any other scope takes the colour around it.
const KINDS: Record<string, SyntaxKind> = {
  keyword: "keyword",
  meta: "keyword",
  "selector-tag": "keyword",
  name: "keyword",
  string: "string",
  regexp: "string",
  number: "number",
  literal: "number",
  symbol: "number",
  comment: "comment",
  quote: "comment",
  doctag: "comment",
  title: "title",
  type: "title",
  built_in: "title",
  attr: "title",
  attribute: "title",
};

type Node = ReturnType<typeof lowlight.highlight>["children"][number];

/** The coloured pieces of each line of `code`. */
function tokenize(language: string, code: string): Token[][] {
  const lines: Token[][] = [[]];
  const walk = (nodes: readonly Node[], kind: SyntaxKind | null) => {
    for (const node of nodes) {
      if (node.type === "text") {
        node.value.split("\n").forEach((part, index) => {
          if (index > 0) lines.push([]);
          if (part) lines[lines.length - 1].push([kind, part]);
        });
      } else if (node.type === "element") {
        const classes = node.properties.className;
        const scope = Array.isArray(classes) ? String(classes[0]) : "";
        walk(node.children, KINDS[scope.replace(/^hljs-/, "")] ?? kind);
      }
    }
  };
  walk(lowlight.highlight(language, code).children, null);
  return lines;
}

/** The same hunks with `tokens` on their lines, when the file's language is known. */
export function highlightHunks(path: string, hunks: Hunk[]): Hunk[] {
  const language = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  const size = hunks.reduce(
    (sum, hunk) => sum + hunk.lines.reduce((n, l) => n + l.text.length, 0),
    0,
  );
  if (!lowlight.registered(language) || size > MAX_CHARS) return hunks;
  return hunks.map((hunk) => {
    const found = new Map<DiffLine, Token[]>();
    // Each side apart; context lines are on both and take the new side's colours.
    for (const other of ["add", "remove"] as const) {
      const side = hunk.lines.filter(
        (line) => line.kind !== other && line.kind !== "note",
      );
      const tokens = tokenize(language, side.map((l) => l.text).join("\n"));
      side.forEach((line, index) => {
        if (other === "remove" || line.kind === "remove")
          found.set(line, tokens[index]);
      });
    }
    return {
      ...hunk,
      lines: hunk.lines.map((line) => {
        const tokens = found.get(line);
        return tokens?.some(([kind]) => kind) ? { ...line, tokens } : line;
      }),
    };
  });
}
