// Matching a clone to a pull request by its remote (spec FR-001). The remote a user cloned from can
// be spelled many ways, and the test world uses local bare repositories, so this is its own
// normaliser and not the GitHub-only `parseOriginUrl` of feature 003 (research F1). Pure, no I/O.

export type RemoteOptions = {
  /** Local paths compare without case. Default: true on Windows. */
  caseInsensitivePaths?: boolean;
};

const DEFAULT_PORTS: Record<string, string> = {
  "http:": "80",
  "https:": "443",
  "ssh:": "22",
  "git:": "9418",
};

const DRIVE = /^[A-Za-z]:[\\/]/;
const SCP = /^(?:[^@\s/\\:]+@)?([^:\s/\\]+):(?!\/\/)(?!\\)(.+)$/;

function caseInsensitive(options?: RemoteOptions): boolean {
  return options?.caseInsensitivePaths ?? process.platform === "win32";
}

function cleanSegments(path: string): string[] {
  return path.split("/").filter((segment) => segment !== "");
}

function hostedKey(host: string, path: string): string | null {
  // A host that starts with "-" would be read by ssh as an option ("-oProxyCommand=...").
  if (host === "" || host.startsWith("-")) return null;
  const segments = cleanSegments(path);
  if (segments.length === 0 || segments.some((s) => s === "." || s === ".."))
    return null;
  const last = segments.length - 1;
  segments[last] = segments[last].replace(/\.git$/i, "");
  if (segments[last] === "") return null;
  return `${host}/${segments.join("/")}`.toLowerCase();
}

function localKey(path: string, options?: RemoteOptions): string | null {
  let text = path.replace(/\\/g, "/");
  const unc = text.startsWith("//");
  text = text.replace(/\/{2,}/g, "/");
  if (unc) text = `/${text}`;
  const segments: string[] = [];
  for (const segment of text.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (segments.length === 0) return null;
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  if (segments.length === 0) return null;
  const joined = (DRIVE.test(path) ? "" : "/") + segments.join("/");
  const prefix = unc ? "/" : "";
  const key = `file:${prefix}${joined}`;
  return caseInsensitive(options) ? key.toLowerCase() : key;
}

function fromFileUrl(url: URL, options?: RemoteOptions): string | null {
  let path = decodeURIComponent(url.pathname);
  if (/^\/[A-Za-z]:/.test(path)) path = path.slice(1);
  if (url.host) path = `//${url.host}${path}`;
  return localKey(path, options);
}

/**
 * One comparable key for a remote, or null when it is not a remote that can be compared.
 * Hosted remotes give `host[:port]/path` in lower case without credentials, default port or `.git`;
 * local paths and `file://` URLs give `file:<absolute path>` (lower case only when asked).
 */
export function normaliseRemoteUrl(
  url: string,
  options?: RemoteOptions,
): string | null {
  const text = url.trim();
  if (text === "" || /\s/.test(text) || text.includes("\0")) return null;

  if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(text)) {
    let parsed: URL;
    try {
      parsed = new URL(text);
    } catch {
      return null;
    }
    if (parsed.protocol === "file:") return fromFileUrl(parsed, options);
    if (!(parsed.protocol in DEFAULT_PORTS)) return null;
    const port =
      parsed.port && parsed.port !== DEFAULT_PORTS[parsed.protocol]
        ? `:${parsed.port}`
        : "";
    return hostedKey(
      `${parsed.hostname}${port}`,
      decodeURIComponent(parsed.pathname),
    );
  }

  if (DRIVE.test(text) || text.startsWith("\\\\") || text.startsWith("/")) {
    return localKey(text, options);
  }

  const scp = SCP.exec(text);
  if (scp) return hostedKey(scp[1], scp[2]);

  return null;
}

export function sameRepository(
  a: string,
  b: string,
  options?: RemoteOptions,
): boolean {
  const left = normaliseRemoteUrl(a, options);
  return left !== null && left === normaliseRemoteUrl(b, options);
}

/** The raw `url` of `[remote "origin"]` in a `.git/config` text, or null. */
export function originUrlFromGitConfig(configText: string): string | null {
  let inOrigin = false;
  for (const raw of configText.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inOrigin = /^\[remote\s+"origin"\]$/i.test(line);
      continue;
    }
    if (!inOrigin) continue;
    const match = /^url\s*=\s*(.+)$/i.exec(line);
    if (match) return match[1].trim();
  }
  return null;
}
