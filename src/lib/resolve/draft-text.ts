import { stripControl } from "@/lib/pr/text";

// The text the flow drafts without the AI (specs/009-resolve-comments-flow/research.md R5 and R7): the commit
// message and the replies. Nothing here adds a trailer, signature or tool mention (D13). Pure.

export type HandledItem = {
  targetKind: "thread" | "general" | "finding";
  path: string | null;
  line: number | null;
  /** Login of the reviewer, for a general comment. */
  author?: string | null;
  explanation: string;
  noChange: boolean;
};

const SUBJECT_MAX = 72;
const BULLET_MAX = 110;

const oneLine = (text: string) =>
  stripControl(text).replace(/\s+/g, " ").trim();

/** The first sentence of a paragraph, cut to a length that reads well in a commit body. */
export function firstSentence(text: string, max = BULLET_MAX): string {
  const line = oneLine(text);
  const stop = line.search(/[.!?](\s|$)/);
  const sentence = stop >= 0 ? line.slice(0, stop + 1) : line;
  return sentence.length > max
    ? `${sentence.slice(0, max - 1).trimEnd()}…`
    : sentence;
}

function where(item: HandledItem): string {
  if (item.targetKind === "general")
    return item.author ? `comment by @${item.author}` : "general comment";
  if (item.path) return item.line ? `${item.path}:${item.line}` : item.path;
  return item.targetKind === "finding" ? "self-review" : "review comment";
}

/** Subject and body of the commit for the proposals that carry a change. */
export function draftCommitMessage(items: HandledItem[]): {
  subject: string;
  body: string;
  text: string;
} {
  const changes = items.filter((i) => !i.noChange);
  const fromFindings = changes.filter((i) => i.targetKind === "finding").length;
  const subject =
    fromFindings === 0
      ? "Address review comments"
      : fromFindings === changes.length
        ? "Fix issues found in self-review"
        : "Address review comments and self-review findings";
  const body = changes
    .map((i) => `- ${where(i)}: ${firstSentence(i.explanation) || "changed"}`)
    .join("\n");
  const cut =
    subject.length > SUBJECT_MAX ? subject.slice(0, SUBJECT_MAX) : subject;
  return { subject: cut, body, text: body ? `${cut}\n\n${body}` : cut };
}

/** A reply for a change: what the AI said was changed, then a link to the commit. */
export function draftChangeReply(
  reply: string,
  commit: { sha: string; url: string | null },
): string {
  const short = commit.sha.slice(0, 7);
  const link = commit.url
    ? `Fixed in ${short}: ${commit.url}`
    : `Fixed in ${short}.`;
  const text = stripControl(reply).trim();
  return text ? `${text}\n\n${link}` : link;
}

/** A reply for a no-change answer is the explanation itself. */
export const draftNoChangeReply = (reply: string) => stripControl(reply).trim();

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})(?:\[bot\])?$/;
const QUOTE_MAX = 300;

/** The PR conversation comment that answers a general comment: a quote, a mention, then the reply. */
export function quoteForGeneralReply(
  original: string,
  author: string | null,
  reply: string,
): string {
  const clean = stripControl(original).trim();
  const cut =
    clean.length > QUOTE_MAX
      ? `${clean.slice(0, QUOTE_MAX).trimEnd()}…`
      : clean;
  const quote = cut
    .split(/\r?\n/)
    .map((line) => `> ${line}`.trimEnd())
    .join("\n");
  const mention = author && LOGIN.test(author) ? `@${author} ` : "";
  return `${quote}\n\n${mention}${reply.trim()}`;
}
