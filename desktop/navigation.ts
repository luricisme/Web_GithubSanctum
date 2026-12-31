export type Decision = "stay" | "browser" | "refuse";

/** Where a link or a navigation goes (FR-026): the app's own pages, the browser, or nowhere. */
export function decide(url: string, appOrigin: string): Decision {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return "refuse";
  }
  if (target.origin === appOrigin && !target.username) return "stay";
  return target.protocol === "https:" ? "browser" : "refuse";
}
