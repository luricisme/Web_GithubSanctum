// Which comment box is next or previous, for the j and k keys and the buttons beside the tabs (spec
// FR-037). It counts from the box I am at while that box is on screen, and from what is on screen once
// I have scrolled away from it.

export const ANY_COMMENT = "article[data-comment-id]";
export const AI_COMMENT = `${ANY_COMMENT}[data-source="ai"]`;

const shown = (element: Element) => element.getClientRects().length > 0;

/** The boxes of the view on show, in reading order, one per comment, also those in a closed file. */
export function commentBoxes(selector: string): HTMLElement[] {
  const byId = new Map<string, HTMLElement>();
  for (const box of document.querySelectorAll<HTMLElement>(selector)) {
    if (box.closest('[role="tabpanel"][data-state="inactive"]')) continue;
    const id = box.dataset.commentId ?? "";
    const other = byId.get(id);
    // A split diff keeps a second, unified copy for narrow screens: take the one on show.
    if (!other || (!shown(other) && shown(box))) byId.set(id, box);
  }
  return [...byId.values()];
}

/** Where a box is on the screen; a box in a closed file is where that file is. */
function placeOf(box: Element): DOMRect {
  let seen = box;
  for (
    let node = box.closest("details");
    node;
    node = node.parentElement?.closest("details") ?? null
  )
    if (!node.open) seen = node;
  return seen.getBoundingClientRect();
}

const onScreen = (box: Element) => {
  const { top, bottom } = placeOf(box);
  return bottom > 0 && top < window.innerHeight;
};

// The box of the last step, and whether the page is still scrolling to it: a second quick press counts
// from there although it is not on screen yet.
let last: HTMLElement | null = null;
let scrolling = false;

/** The box one step away, or null when I am at the last (or first) one. */
export function stepTo(
  boxes: readonly HTMLElement[],
  step: 1 | -1,
): HTMLElement | null {
  const focused =
    document.activeElement?.closest<HTMLElement>(ANY_COMMENT) ?? null;
  const here = [focused, last].find(
    (box) => box?.isConnected && (scrolling || onScreen(box)),
  );
  const after = (box: HTMLElement) =>
    here
      ? here.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING
      : placeOf(box).bottom > 0;
  const before = (box: HTMLElement) =>
    here
      ? here.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_PRECEDING
      : placeOf(box).top < 0;
  const found = step === 1 ? boxes.find(after) : boxes.findLast(before);
  // Scrolled past every box: the nearest one.
  const target = found ?? (here ? null : boxes.at(step === 1 ? -1 : 0)) ?? null;
  if (target) {
    last = target;
    scrolling = true;
    document.addEventListener("scrollend", () => (scrolling = false), {
      once: true,
    });
  }
  return target;
}
