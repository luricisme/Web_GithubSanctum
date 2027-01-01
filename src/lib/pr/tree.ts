// The changed files as a folder tree (feature 015, FR-005). Pure: paths in, tree out. `index` is the place of
// the file in the list that was given, so a caller can go back to it. Paths are only split, never resolved.

export type TreeFile = { kind: "file"; name: string; index: number };
export type TreeFolder = {
  kind: "folder";
  /** One name, or several joined with "/" when a folder holds only one folder. */
  name: string;
  path: string;
  children: TreeNode[];
};
export type TreeNode = TreeFile | TreeFolder;

type Building = TreeFolder & { folders: Map<string, Building> };

const folder = (name: string, path: string): Building => ({
  kind: "folder",
  name,
  path,
  children: [],
  folders: new Map(),
});

function finish(node: Building): TreeFolder {
  let { name } = node;
  let current = node;
  while (current.children.length === 1 && current.folders.size === 1) {
    [current] = current.folders.values();
    name = `${name}/${current.name}`;
  }
  return {
    kind: "folder",
    name,
    path: current.path,
    children: current.children.map((child) =>
      child.kind === "folder" ? finish(child as Building) : child,
    ),
  };
}

/** Folders and files stay in the order they first appear in, which is GitHub's own order of the files. */
export function fileTree(paths: readonly string[]): TreeNode[] {
  const root = folder("", "");
  paths.forEach((path, index) => {
    const parts = path.split("/");
    const name = parts.pop() ?? path;
    let at = root;
    for (const part of parts) {
      let next = at.folders.get(part);
      if (!next) {
        next = folder(part, at === root ? part : `${at.path}/${part}`);
        at.folders.set(part, next);
        at.children.push(next);
      }
      at = next;
    }
    at.children.push({ kind: "file", name, index });
  });
  return root.children.map((child) =>
    child.kind === "folder" ? finish(child as Building) : child,
  );
}

/** The files from top to bottom of the tree: the order the diffs are shown in. */
export const treeOrder = (nodes: readonly TreeNode[]): number[] =>
  nodes.flatMap((node) =>
    node.kind === "file" ? [node.index] : treeOrder(node.children),
  );
