import type { ReactElement, ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { removedLinesFromHunk, suggestionLines } from "@/lib/pr/suggestion";
import { SuggestionBlock } from "./SuggestionBlock";

// Text from GitHub as safe formatting (research R6, spec FR-007). A server component: the Markdown
// packages never reach the browser. Raw HTML is dropped, links are absolute http, https or mailto
// only and open in a new tab, an image is never loaded (it becomes a link), and every element gets
// the app's own classes: no component below spreads the props it receives, so nothing in the text
// can set a class, id, style or handler.

const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

function safeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return SAFE_PROTOCOLS.has(url.protocol) ? url.href : null;
  } catch {
    // A relative address would resolve against this app, not GitHub.
    return null;
  }
}

const LINK = "break-words text-accent underline hover:text-ink";

function textOf(node: ReactNode): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(textOf).join("");
  return "";
}

type Context = { diffHunk?: string; replaces: number };

function componentsFor({ diffHunk, replaces }: Context): Components {
  return {
    h1: ({ children }) => (
      <p className="mt-4 mb-1 font-bold text-ink">{children}</p>
    ),
    h2: ({ children }) => (
      <p className="mt-4 mb-1 font-bold text-ink">{children}</p>
    ),
    h3: ({ children }) => (
      <p className="mt-3 mb-1 font-bold text-ink">{children}</p>
    ),
    h4: ({ children }) => (
      <p className="mt-3 mb-1 font-bold text-ink">{children}</p>
    ),
    h5: ({ children }) => (
      <p className="mt-3 mb-1 font-bold text-ink">{children}</p>
    ),
    h6: ({ children }) => (
      <p className="mt-3 mb-1 font-bold text-ink">{children}</p>
    ),
    p: ({ children }) => <p className="my-2 break-words">{children}</p>,
    a: ({ href, children }) =>
      typeof href === "string" && href !== "" ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className={LINK}
        >
          {children}
        </a>
      ) : (
        <span>{children}</span>
      ),
    img: ({ src, alt }) => {
      const label = `Image: ${alt ?? ""}`.trim();
      return typeof src === "string" && src !== "" ? (
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className={LINK}
        >
          {label}
        </a>
      ) : (
        <span>{label}</span>
      );
    },
    ul: ({ children }) => <ul className="my-2 list-disc pl-5">{children}</ul>,
    ol: ({ children }) => (
      <ol className="my-2 list-decimal pl-5">{children}</ol>
    ),
    li: ({ children }) => (
      <li className="my-0.5 break-words has-[input]:list-none has-[input]:-ml-5">
        {children}
      </li>
    ),
    input: ({ checked, type }) =>
      type === "checkbox" ? (
        <input
          type="checkbox"
          checked={Boolean(checked)}
          disabled
          readOnly
          aria-label={checked ? "Done" : "Not done"}
          className="mr-2 align-middle"
        />
      ) : null,
    blockquote: ({ children }) => (
      <blockquote className="my-2 bw-l-bar border-rule pl-3 text-muted">
        {children}
      </blockquote>
    ),
    hr: () => <hr className="my-3 border-rule" />,
    table: ({ children }) => (
      <div className="my-2 max-w-full overflow-x-auto" tabIndex={0}>
        <table className="border-collapse text-sm">{children}</table>
      </div>
    ),
    th: ({ children }) => (
      <th className="bw-hair border-rule bg-paper-2 px-2 py-1 text-left font-bold">
        {children}
      </th>
    ),
    td: ({ children }) => (
      <td className="bw-hair border-rule px-2 py-1">{children}</td>
    ),
    code: ({ children }) => (
      <code className="rounded-control bg-paper-2 px-1 font-mono text-sm break-words">
        {children}
      </code>
    ),
    pre: ({ children }) => {
      const code = children as ReactElement<{
        className?: string;
        children?: ReactNode;
      }> | null;
      const text = textOf(code?.props?.children);
      if (
        code?.props?.className?.split(/\s+/).includes("language-suggestion")
      ) {
        return (
          <SuggestionBlock
            removed={diffHunk ? removedLinesFromHunk(diffHunk, replaces) : []}
            added={suggestionLines(text)}
          />
        );
      }
      return (
        <pre
          className="my-2 max-w-full overflow-x-auto rounded-control bg-paper-2 p-3 font-mono text-sm"
          tabIndex={0}
        >
          {text}
        </pre>
      );
    },
    // Footnote containers carry ids and classes from the text's labels.
    section: ({ children }) => <div className="mt-3 text-xs">{children}</div>,
    sup: ({ children }) => <sup>{children}</sup>,
  };
}

type Props = {
  source: string;
  /** The diff hunk of the thread a suggestion belongs to, to show the lines it replaces. */
  diffHunk?: string;
  /** How many lines the suggestion replaces (1 unless the comment spans a range). */
  replaces?: number;
};

// A text nested far deeper than any person writes can exhaust the parser's stack; it is then shown
// as plain text instead of failing the page.
function formatted(source: string, context: Context): ReactNode {
  try {
    return ReactMarkdown({
      skipHtml: true,
      remarkPlugins: [remarkGfm],
      urlTransform: safeUrl,
      components: componentsFor(context),
      children: source,
    });
  } catch {
    return <p className="my-2 whitespace-pre-wrap break-words">{source}</p>;
  }
}

export function Markdown({ source, diffHunk, replaces = 1 }: Props) {
  return (
    <div
      data-prose=""
      className="max-w-prose min-w-0 text-base break-words text-ink"
    >
      {formatted(source, { diffHunk, replaces })}
    </div>
  );
}
