// The avatar of a GitHub login: its first letter and one of five pastel colours, from the login alone
// (specs/008-design-refresh/data-model.md "Avatar"). Nothing is stored or fetched, so no picture is
// ever requested from another site (local-first).

export type AvatarColour = 1 | 2 | 3 | 4 | 5;

export type Avatar = { initial: string; index: AvatarColour };

const LETTER = /\p{L}/u;

// A small multiplicative hash: stable across runs, and spread well enough over five buckets.
function hash(text: string): number {
  let h = 0;
  for (const c of text) h = (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0;
  return h;
}

export function avatarOf(login: string): Avatar {
  const letter = LETTER.exec(login)?.[0];
  if (!letter) return { initial: "?", index: 1 };
  return {
    initial: letter.toLocaleUpperCase("en"),
    index: ((hash(login) % 5) + 1) as AvatarColour,
  };
}
