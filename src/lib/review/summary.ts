import { SEVERITIES } from "@/lib/rules/limits";
import { MAX_SUMMARY } from "./limits";

// A summary for the review, drafted from the comments without an AI run (research R16): how many
// comments on how many files, by severity, and a line per file when there are only a few. It is a
// proposal in an editable box. It carries no signature or footer (decision D13). Pure.

type Summarised = { path: string; severity: string | null };

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

export function draftSummary(comments: readonly Summarised[]): string {
  if (comments.length === 0) return "";
  const perFile = new Map<string, number>();
  for (const c of comments) perFile.set(c.path, (perFile.get(c.path) ?? 0) + 1);
  const counts = SEVERITIES.map(
    (severity) =>
      [
        severity,
        comments.filter((c) => c.severity === severity).length,
      ] as const,
  )
    .filter(([, n]) => n > 0)
    .map(([severity, n]) => `${n} ${severity}`);
  const head = `${plural(comments.length, "comment", "comments")} on ${plural(perFile.size, "file", "files")}${counts.length > 0 ? `: ${counts.join(", ")}` : ""}.`;
  const lines =
    perFile.size <= 5
      ? [...perFile].map(([path, n]) => `- ${path} (${n})`)
      : [];
  return [head, ...lines].join("\n").slice(0, MAX_SUMMARY);
}
