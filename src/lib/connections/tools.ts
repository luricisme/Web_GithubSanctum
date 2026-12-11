// Pure parsing for the Git and Copilot CLI rows and the repos-folder scan. Nothing here runs a
// program or touches the disk, so every case is testable with plain strings.

/** `GitHub Copilot CLI 1.0.121.` -> `1.0.121`, or null when no version is in the text. */
export function parseCopilotVersion(output: string): string | null {
  const match = /\b(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)/.exec(output);
  return match ? match[1] : null;
}

/** Removes whole-line `//` comments, which the Copilot CLI writes at the top of its config. */
export function stripLineComments(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
}

/**
 * The signed-in account named in Copilot's own config (`loggedInUsers[].login`). Only that field is
 * read; a missing, unreadable or unexpected file means the sign-in cannot be verified, never that
 * someone is signed in.
 */
export function parseCopilotLogin(configText: string): string | null {
  let data: unknown;
  try {
    data = JSON.parse(stripLineComments(configText));
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const users = (data as { loggedInUsers?: unknown }).loggedInUsers;
  if (!Array.isArray(users)) return null;
  for (const user of users) {
    const login =
      typeof user === "object" && user !== null
        ? (user as { login?: unknown }).login
        : undefined;
    if (typeof login === "string" && /^[A-Za-z0-9-]{1,39}$/.test(login)) {
      return login;
    }
  }
  return null;
}

/** True when the output of `git config --get-all credential.helper` names a helper. */
export function hasCredentialHelper(output: string): boolean {
  return output.split(/\r?\n/).some((line) => line.trim() !== "");
}

/**
 * `owner/name` (lower-case) from a GitHub remote URL: `https://github.com/o/r(.git)` or
 * `git@github.com:o/r(.git)`. Anything else, including other hosts, gives null.
 */
export function parseOriginUrl(url: string): string | null {
  const text = url.trim();
  const match =
    /^https:\/\/(?:[^@/]+@)?github\.com\/([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/i.exec(
      text,
    ) ??
    /^git@github\.com:([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?$/i.exec(
      text,
    );
  return match ? `${match[1]}/${match[2]}`.toLowerCase() : null;
}

/** The `[remote "origin"] url` of a `.git/config` text, or null. */
export function originFromGitConfig(config: string): string | null {
  let inOrigin = false;
  for (const raw of config.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inOrigin = /^\[remote\s+"origin"\]$/i.test(line);
      continue;
    }
    if (!inOrigin) continue;
    const match = /^url\s*=\s*(.+)$/i.exec(line);
    if (match) return parseOriginUrl(match[1]);
  }
  return null;
}
