// One Word Hints: the pure rules. No DOM, no randomness. Shared by the page, the online game and the tests.

// The key two words are compared by: case, spaces, punctuation and accents ignored, simple plurals
// folded to the singular (cats/cat, boxes/box, cherries/cherry, glasses/glass). Nothing fuzzier.
export function wordKey(w) {
  let k = rawKey(w);
  if (k.length > 4 && k.endsWith("ies")) k = k.slice(0, -3) + "y";
  else if (k.length > 4 && /(ss|sh|ch|x|z)es$/.test(k)) k = k.slice(0, -2);
  else if (k.length > 3 && k.endsWith("s") && !k.endsWith("ss")) k = k.slice(0, -1);
  return k;
}
// Letters and digits only, lower case, accents dropped (no plural folding).
export function rawKey(w) { return String(w == null ? "" : w).normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, ""); }

// What a player typed, tidied for showing: one line, single spaces, at most 30 characters.
export const MAX_LEN = 30;
export function cleanWord(w) { return String(w == null ? "" : w).replace(/\s+/g, " ").trim().slice(0, MAX_LEN); }

// Is this guess the secret word?
export function isRight(guess, word) { const g = wordKey(guess); return !!g && g === wordKey(word); }

// Why a hint can't be used for this word, or "" if it can.
// One word (no spaces), and it can't be the word or contain it (plurals, case, spaces, punctuation ignored).
export function hintProblem(hint, word) {
  const t = cleanWord(hint);
  if (!rawKey(t)) return "Type a hint.";
  if (/\s/.test(t)) return "One word only.";
  const w = wordKey(word);
  if (w && (rawKey(t).includes(w) || wordKey(t).includes(w))) return "The hint can't contain the word.";
  return "";
}

// Scoring. A word costs the hints it took (1 to 3). Still missed after the 3rd hint: 3 + 1 penalty = 4.
export const MAX_HINTS = 3, PENALTY = 1, MISS_COST = MAX_HINTS + PENALTY;
export function wordCost(hints, got) { return got ? Math.max(1, Math.min(MAX_HINTS, hints)) : MISS_COST; }
export const totalHints = (costs) => (costs || []).reduce((a, c) => a + c, 0);

// The guessers with the most points (ties share the win). points: array by seat.
export function leaders(points, guessers) {
  const top = Math.max(...guessers.map((i) => points[i] || 0));
  return guessers.filter((i) => (points[i] || 0) === top);
}
