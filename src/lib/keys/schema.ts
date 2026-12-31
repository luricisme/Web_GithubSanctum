import { z } from "zod";
import type { SaveKeys } from "@/lib/desktop/messages";
import { parseOrigin } from "@/lib/env";
import { KEY_FIELDS, type KeyService } from "./messages";

// What the user enters for a service (specs/014-desktop-app/contracts/keys-ui.md, "Form"). Server
// only. An error names the field and never repeats what was entered.

export type NewKeys = {
  [S in KeyService]: {
    service: S;
    value: NonNullable<Extract<SaveKeys, { service: S }>["value"]>;
  };
}[KeyService];

export type FieldErrors = Record<string, string>;

const inputSchema = z.object({
  service: z.enum(["github", "jira", "zephyr"]),
  fields: z.record(z.string(), z.string()),
});

function wrong(
  service: KeyService,
  name: string,
  label: string,
  value: string,
): string | null {
  if (!value) return `Enter the ${label}.`;
  if (name === "baseUrl") {
    if (!/^https:\/\//i.test(value))
      return `The ${label} must start with https://.`;
    if (!parseOrigin(value, false, service === "zephyr"))
      return service === "jira"
        ? "The Jira address must be only the site, such as https://your-site.atlassian.net."
        : "The Zephyr address must be a complete address, such as https://prod-api.zephyr4jiracloud.com/connect.";
  }
  // It is sent in a request header, which takes nothing else.
  if (name === "token" && !/^[\x21-\x7e]+$/.test(value))
    return `The ${label} has a character no token has. Copy it again.`;
  return null;
}

/** Null when the input is not from the form at all. */
export function parseKeys(
  input: unknown,
): { keys: NewKeys } | { errors: FieldErrors } | null {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return null;
  const { service, fields } = parsed.data;
  const value: Record<string, string> = {};
  const errors: FieldErrors = {};
  for (const { name, label } of KEY_FIELDS[service]) {
    const text = (fields[name] ?? "").trim();
    const error = wrong(service, name, label, text);
    if (error) errors[name] = error;
    value[name] =
      name === "baseUrl"
        ? (parseOrigin(text, false, service === "zephyr") ?? "")
        : text;
  }
  if (Object.keys(errors).length > 0) return { errors };
  return { keys: { service, value } as NewKeys };
}
