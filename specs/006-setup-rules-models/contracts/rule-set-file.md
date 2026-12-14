# Contract: Rule set file (Markdown, format version 1)

One rule set per file, UTF-8, LF line endings (CRLF is accepted on import). Plain Markdown that reads
well without the app. This closes the open question in `docs/product.md` section 11. Implemented by
`exportRuleSet` and `parseRuleSetFile` in `src/lib/rules/markdown.ts` (pure, no I/O).

## Layout

````text
---
sanctum-rule-set: 1
name: "TypeScript basics"
---

## Prefer unknown over any
- severity: major
- files: ["**/*.ts", "src/api/**"]

Why the rule exists, as plain text. May have several paragraphs.

### Good example
```ts
const x: unknown = JSON.parse(text);
```

### Bad example
```ts
const x: any = JSON.parse(text);
```

## Next rule
- severity: nit

Rationale.
````

## Grammar

- **Header**: the file starts with a line `---`, then `key: value` lines, then `---`. `sanctum-rule-set`
  is required and must be `1`. `name` is required, a JSON string, 1 to 80 characters after trimming.
  Other keys are ignored and listed as the warning "Ignored header field: <key>" (room for a later
  shared version). A missing or different version is refused ("Unknown format version").
- **Rule**: a line starting with `## ` begins a rule; the rest of the line, trimmed, is the title
  (1 to 120 characters). Text before the first rule, after the header, is ignored with a warning.
- **Fields**: directly after the title, a list of `- key: value` lines. `severity` is required and
  one of `blocker`, `major`, `minor`, `nit`. `files` is optional, a JSON array of 1 to 20 strings,
  each a valid file-scope pattern ([research.md](../research.md) R9). Another key is ignored with a
  warning.
- **Rationale**: the text after the fields (a blank line first) up to the first `### Good example`,
  `### Bad example` or `## ` line, trimmed. Empty is allowed.
- **Examples**: after the heading `### Good example` or `### Bad example`, one fenced code block
  (backticks, three or more, optional language word on the opening line, which is ignored); the text
  inside is the example. Each heading appears at most once per rule, in any order. Text outside the
  fence is ignored with a warning.
- **Escaping**: on export, every rationale line that matches `^\\*#` gets one extra leading
  backslash; on import, every rationale line matching `^\\+#` loses one. So a rationale can contain
  lines such as `## not a rule` and survives a round trip. Titles and header values are single-line
  by validation; a title is exported as is (a title that starts with `#` after trimming is refused on
  save, since it could not be read back).
- **Fences**: on export the fence is one backtick longer than the longest run of backticks in the
  example, never shorter than three.
- **Limits**: file at most 256 KiB, at most 100 rules, text limits as in the data model. Over a limit
  is a refusal naming the limit.

## Round trip

Values are normalised once on save: CRLF to LF, trailing whitespace of the whole value trimmed, patterns
normalised, an empty example stored as none. `parse(export(set))` returns the same name, the same rules
in the same order and the same normalised values (SC-003, tested with every severity, patterns,
awkward characters, headings and fences inside text, and an empty set).

## Refusals

Each refusal is `{ where, message }` where `where` is a 1-based line number and, when inside a rule,
its title. Nothing is created when there is one. Examples: not UTF-8 or containing a NUL; no header;
unknown version; a rule without `severity`; a bad severity; a bad pattern; a title over the limit;
more than one `### Good example`; an unclosed code fence; too large.
