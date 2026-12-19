// A basic filter for the nicknames students show to their class.
//
// It catches common profanity, sexual terms and slurs, including simple
// disguises (f4ck, sh!t, a$$, b i t c h). It is deliberately small: it can't
// catch everything, which is why the instructor can also remove a player.
// Used by both servers when someone joins a session.

/**
 * Matched anywhere inside the name once it's normalised. Long enough that
 * they don't appear inside ordinary names.
 */
const ANYWHERE = [
  "fuck", "bitch", "whore", "slut", "nigger", "nigga", "faggot", "retard",
  "pussy", "penis", "vagina", "dildo", "porn", "molest", "wanker", "twat",
  "bastard", "asshole", "arsehole", "motherf", "cocksuck", "blowjob", "handjob", "jizz",
  "chink", "tranny", "hitler", "kkk",
];

/**
 * Matched only as a whole word: these also sit inside real names and words
 * (Dickens, Cassidy, Hancock, Scunthorpe, Harshit, Nazir, Spicer, therapist), so
 * they're never matched inside a longer word.
 */
const WHOLE_WORD = [
  "ass", "arse", "dick", "cock", "tit", "tits", "fag", "cum", "sex", "rape", "rapist", "hoe",
  "piss", "cunt", "cunts", "spic", "nazi", "shit", "shits", "shitty", "shithead", "bullshit",
];

const LOOKALIKES: Record<string, string> = {
  "0": "o", "1": "i", "!": "i", "|": "i", "3": "e", "4": "a", "@": "a", "5": "s", "$": "s",
  "7": "t", "+": "t", "8": "b", "9": "g",
};

/** Lower-case, map look-alike characters to letters, and drop accents. */
function normalise(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[01!|3@4$57+89]/g, (c) => LOOKALIKES[c] ?? c);
}

/** True if the name is fine to show to a class. */
export function isAllowedName(name: string): boolean {
  const n = normalise(name);
  // Every letter run together: catches "f u c k", "f.u.c.k" and "fuuuck".
  const squashed = n.replace(/[^a-z]/g, "");
  // Collapse runs of three or more (fuuuck), not doubles: Shiitake, Matt.
  const variants = [squashed, squashed.replace(/(.)\1{2,}/g, "$1")];
  // "v" standing in for "u" (fvck), checked separately so real names keep their v.
  variants.push(...variants.map((v) => v.replace(/v/g, "u")));
  if (ANYWHERE.some((w) => variants.some((v) => v.includes(w)))) return false;
  // Whole words only for the short list.
  const words = n.split(/[^a-z]+/).filter(Boolean);
  const wordsOnce = words.map((w) => w.replace(/(.)\1{2,}/g, "$1"));
  return !WHOLE_WORD.some((w) => words.includes(w) || wordsOnce.includes(w));
}

export const NAME_NOT_ALLOWED = "Please choose a different name — your class will see it.";
