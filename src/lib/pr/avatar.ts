// The avatar of a GitHub login: initials and one of five pastel colours, from the login alone
// (specs/008-design-refresh/data-model.md "Avatar"). Nothing is stored or fetched, so no picture is
// ever requested from another site (local-first).

export type AvatarColour = 1 | 2 | 3 | 4 | 5;

export type Avatar = { initials: string; index: AvatarColour };

const LETTER = /\p{L}/u;

/** The first letter of up to the first two segments of a login, split on `-`, `_` and `.`. */
function initialsOf(login: string): string {
  const letters: string[] = [];
  for (const segment of login.split(/[-_.]+/)) {
    const first = [...segment].find((c) => LETTER.test(c));
    if (first) letters.push(first.toLocaleUpperCase("en"));
    if (letters.length === 2) break;
  }
  return letters.join("");
}

// A small multiplicative hash: stable across runs, and spread well enough over five buckets.
function hash(text: string): number {
  let h = 0;
  for (const c of text) h = (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0;
  return h;
}

export function avatarOf(login: string): Avatar {
  const initials = initialsOf(login);
  if (initials === "") return { initials: "?", index: 1 };
  return { initials, index: ((hash(login) % 5) + 1) as AvatarColour };
}
