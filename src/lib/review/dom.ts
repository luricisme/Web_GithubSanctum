// Element ids of the draft comment boxes. They come from the comment's number, never from text a
// person or the AI wrote. `prefix` tells apart the second copy the narrow split fallback renders.
export const commentDomId = (id: number, prefix = "") =>
  `${prefix}draft-comment-${id}`;
