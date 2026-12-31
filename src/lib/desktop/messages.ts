import { z } from "zod";

// Every message between the desktop shell and the server inside it
// (specs/014-desktop-app/contracts/desktop-shell.md, "Bridge"), and the key set they carry
// (data-model.md, "Saved key set"). Both sides parse what they receive with these.

/** The `app_meta` row that is there once the first-start screen was finished or skipped. */
export const FIRST_START = "first_start";

const filled = z.string().trim().min(1);
const httpsUrl = z.url({ protocol: /^https$/ });

const githubKeys = z.object({ token: filled });
const jiraKeys = z.object({
  baseUrl: httpsUrl,
  email: filled,
  apiToken: filled,
});
const zephyrKeys = z.object({
  baseUrl: httpsUrl,
  accessKey: filled,
  secretKey: filled,
});

export const keySetSchema = z.object({
  version: z.literal(1),
  github: githubKeys.optional(),
  jira: jiraKeys.optional(),
  zephyr: zephyrKeys.optional(),
});
export type KeySet = z.infer<typeof keySetSchema>;
export const NO_KEYS: KeySet = { version: 1 };

export const initSchema = z.object({
  type: z.literal("init"),
  databaseUrl: z.url({ protocol: /^postgres(ql)?$/ }),
  keys: keySetSchema,
  session: filled,
  exePath: filled,
  dataDir: filled,
});
export type InitMessage = z.infer<typeof initSchema>;

/** One service's new values, or null to remove them. */
export const saveKeysSchema = z.discriminatedUnion("service", [
  z.object({ service: z.literal("github"), value: githubKeys.nullable() }),
  z.object({ service: z.literal("jira"), value: jiraKeys.nullable() }),
  z.object({ service: z.literal("zephyr"), value: zephyrKeys.nullable() }),
]);
export type SaveKeys = z.infer<typeof saveKeysSchema>;

/** What the server asks the shell. `id` pairs the answer with the question. */
export const requestSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("saveKeys"), id: filled, save: saveKeysSchema }),
  z.object({
    type: z.literal("notify"),
    id: filled,
    title: filled,
    lines: z.array(z.string()),
  }),
  z.object({ type: z.literal("openDataFolder"), id: filled }),
]);
export type Request = z.infer<typeof requestSchema>;

/** The shell's answer to each request. */
export const replySchemas = {
  saveKeys: z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true) }),
    z.object({
      ok: z.literal(false),
      reason: z.enum(["encryption_unavailable", "write_failed"]),
    }),
  ]),
  notify: z.enum(["shown", "failed"]),
  openDataFolder: z.null(),
};
export type Reply<T extends Request["type"]> = z.infer<
  (typeof replySchemas)[T]
>;

/** What the shell sends after `init`: an answer, or the one question it asks. */
export const fromShellSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("reply"), id: filled, result: z.unknown() }),
  z.object({ type: z.literal("busy?"), id: filled }),
]);

/** The server's answer to `busy?`: what is running, as sentences. */
export const busySchema = z.object({
  type: z.literal("busy"),
  id: filled,
  running: z.array(z.string()),
});
