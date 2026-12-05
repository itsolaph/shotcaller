// Arcade initials: exactly three letters A-Z, with a small blocklist.

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// Three-letter strings that should not appear on a public booth screen.
// Kept deliberately small and obvious; identity words are not blocked.
const BLOCKED = new Set([
  'ASS', 'FUK', 'FUC', 'FCK', 'FUX', 'FKU', 'SHT', 'CUM', 'JIZ', 'DIK', 'DIC', 'COK', 'KOK',
  'KKK', 'NIG', 'NGR', 'FAG', 'TIT', 'VAG', 'SEX', 'XXX', 'WTF', 'PUS', 'NAZ', 'HOE', 'SUK',
  'KYS', 'RAP', 'CNT', 'CUN', 'TWT', 'FAP', 'BJS', 'PIS', 'PSS', 'AZZ', 'BCH',
]);

/** Uppercase, A-Z only, exactly 3 characters (pads with 'A'). */
export function normalizeInitials(raw: string): string {
  const letters = raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
  return letters.padEnd(3, 'A');
}

export function isCleanInitials(raw: string): boolean {
  const s = normalizeInitials(raw);
  if (BLOCKED.has(s)) return false;
  // Also catch digit-free leetspeak-ish neighbours by collapsing common swaps.
  const folded = s.replace(/Q/g, 'K').replace(/C/g, 'K').replace(/Z/g, 'S');
  for (const bad of BLOCKED) {
    const fb = bad.replace(/Q/g, 'K').replace(/C/g, 'K').replace(/Z/g, 'S');
    if (fb === folded) return false;
  }
  return true;
}

/** What actually goes on the board: the initials, or a neutral stand-in if blocked. */
export function safeInitials(raw: string): string {
  return isCleanInitials(raw) ? normalizeInitials(raw) : 'IGL';
}

export function cycleLetter(letter: string, step: number): string {
  const i = LETTERS.indexOf(letter.toUpperCase());
  const from = i < 0 ? 0 : i;
  return LETTERS.charAt((from + step + LETTERS.length * 10) % LETTERS.length);
}
