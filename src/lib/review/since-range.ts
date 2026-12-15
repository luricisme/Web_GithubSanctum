import { parsePatch } from "@/lib/pr/patch";
import { sinceKey } from "@/lib/ai/anchor";

// "Only changes since my last review" (specs/007-ai-review-line-comments/research.md R6): the RIGHT lines
// that were added or changed between the commit of my last review and the head, from the unified diff
// of that range. A finding in this mode must end on one of them. Lines removed since then are not
// offered: they have no stable old line number against the PR base. Pure.

/** `path\0line` keys of every added line of a `git diff <last> <head>` text. */
export function addedLinesSince(diff: string): Set<string> {
  const keys = new Set<string>();
  for (const file of diff.split(/^diff --git /m).slice(1)) {
    const lines = file.split("\n");
    let newName: string | null = null;
    let first = -1;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line.startsWith("@@")) {
        first = i;
        break;
      }
      if (line.startsWith("+++ ")) {
        const name = line.slice(4).replace(/\t.*$/, "").trim();
        newName =
          name === "/dev/null" || name.startsWith('"')
            ? null
            : name.replace(/^b\//, "");
      } else if (line.startsWith("rename to ") && newName === null)
        newName = line.slice(10).trim();
    }
    if (!newName || first < 0) continue;
    for (const hunk of parsePatch(lines.slice(first).join("\n")))
      for (const l of hunk.lines)
        if (l.kind === "add" && l.newLine !== null)
          keys.add(sinceKey(newName, l.newLine));
  }
  return keys;
}
