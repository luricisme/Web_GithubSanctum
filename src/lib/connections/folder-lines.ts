// The result lines of the repos-folder check (contracts/setup-page.md, Repositories item 4), as
// fixed words so they are the same wherever they are shown.

export type FolderCheckData = {
  exists: boolean;
  isDirectory: boolean;
  writable: boolean;
  clones: { repository: string; path: string }[];
  wouldClone: string[];
};

export function folderLines(check: FolderCheckData): string[] {
  if (!check.exists) return ["Not found"];
  if (!check.isDirectory) return ["Folder exists", "Not a folder"];
  const lines = ["Folder exists", check.writable ? "Writable" : "Not writable"];
  for (const clone of check.clones) {
    lines.push(`Clone found at ${clone.path} (${clone.repository})`);
  }
  for (const repository of check.wouldClone) {
    lines.push(`Would be cloned on first use: ${repository}`);
  }
  return lines;
}

/** A folder can be saved only when it exists, is a folder and can be written to. */
export function folderUsable(check: FolderCheckData): boolean {
  return check.exists && check.isDirectory && check.writable;
}
