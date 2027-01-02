import { stripControl } from "@/lib/pr/text";
import { isIssueKey, type LoadedIssue } from "./schema";

// The file an issue becomes for the AI (specs/011-linked-issues/contracts/run-and-prompt.md, "Issue files").
// Pure. Everything after the first line is text written by other people: control characters are removed
// and `<<<` is broken so a file cannot close the data block of a later read (same rule as `asData`).

const FILE_NAME = /^issues\/[A-Z][A-Z0-9]{1,19}-\d{1,7}\.md$/;

export const isSafeIssueFileName = (name: string): boolean =>
  FILE_NAME.test(name);

/** `issues/<KEY>.md`, only for a key that matches the key pattern. */
export function safeIssueFileName(key: string): string {
  if (!isIssueKey(key)) throw new Error("not an issue key");
  return `issues/${key}.md`;
}

const clean = (text: string) => stripControl(text).replaceAll("<<<", "< < <");
const oneLine = (text: string) =>
  clean(text)
    .replace(/\s*\n\s*/g, " ")
    .trim();

export function issueToMarkdown(issue: LoadedIssue): string {
  const head = [issue.key, issue.type, issue.status]
    .concat(issue.resolution ? [issue.resolution] : [])
    .map(oneLine)
    .join(" · ");
  const out: string[] = [`# ${head}`, `Summary: ${oneLine(issue.summary)}`];
  out.push(
    issue.linkedFrom
      ? `Origin: linked from ${issue.linkedFrom.key} (${oneLine(issue.linkedFrom.relation)})`
      : `Origin: found in the pull request${
          issue.sourceFiles.length > 0
            ? ` (files: ${issue.sourceFiles.map(oneLine).join(", ")})`
            : ""
        }`,
  );
  if (issue.openDefect) out.push("Open defect: yes");
  if (issue.labels.length > 0)
    out.push(`Labels: ${issue.labels.map(oneLine).join(", ")}`);
  out.push("", "## Description", clean(issue.description).trim() || "(none)");
  if (issue.comments.length > 0) {
    out.push("", "## Comments (newest last)");
    for (const c of issue.comments)
      out.push(
        `- ${oneLine(c.created)} · ${oneLine(c.author)}: ${oneLine(c.text)}`,
      );
  }
  if (issue.links.length > 0) {
    out.push("", "## Links");
    for (const l of issue.links) out.push(`- ${oneLine(l.relation)} ${l.key}`);
  }
  if (issue.steps && issue.steps.length > 0) {
    out.push("", "## Test steps");
    for (const s of issue.steps)
      out.push(
        `${s.index}. Step: ${oneLine(s.step)} | Data: ${oneLine(s.data)} | Expected: ${oneLine(s.result)}`,
      );
  }
  return `${out.join("\n")}\n`;
}
