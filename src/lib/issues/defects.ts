/** Clarified 2026-12-16: an open defect is a Bug or Defect with no resolution set. */
export function isOpenDefect(
  type: string,
  resolution: string | null | undefined,
): boolean {
  const kind = type.trim().toLowerCase();
  return (
    (kind === "bug" || kind === "defect") &&
    (resolution === null ||
      resolution === undefined ||
      resolution.trim() === "")
  );
}
