// Element ids on the PR page. They come from GitHub ids and from file positions, never from text a
// person wrote, and are reduced to characters that are safe in an id and in a selector.

const unsafe = /[^A-Za-z0-9_-]/g;

/** The id of a thread box; `prefix` tells apart the second copy the narrow split fallback needs. */
export const threadDomId = (threadId: string, prefix = "") =>
  `${prefix}thread-${threadId.replace(unsafe, "-")}`;

export const fileDomId = (index: number) => `file-${index}`;

/** The id of a general comment or review in the timeline. */
export const timelineDomId = (itemId: string) =>
  `timeline-${itemId.replace(unsafe, "-")}`;

// The ring on the item the panel last jumped to; the frame sets `data-current="true"` on it.
export const CURRENT_RING =
  "data-[current=true]:outline-2 data-[current=true]:outline-offset-2 data-[current=true]:outline-focus data-[current=true]:outline-solid";
