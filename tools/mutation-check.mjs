// Breaks the rules one at a time (in a temp copy) and checks the tests catch every break.
// node tools/mutation-check.mjs
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { spawnSync } from "node:child_process";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const M = [
  ["js/words.mjs", '.toLowerCase()', '', "case not ignored"],
  ["js/words.mjs", '.replace(/[^a-z0-9]/g, "")', '.replace(/[^a-z0-9 ]/g, "")', "spaces not ignored"],
  ["js/words.mjs", '.normalize("NFD")', '', "accents not ignored"],
  ["js/words.mjs", 'k = k.slice(0, -1);', '', "plural s not folded"],
  ["js/words.mjs", 'k = k.slice(0, -3) + "y";', '', "plural ies not folded"],
  ["js/words.mjs", '!k.endsWith("ss")', 'true', "double s treated as plural"],
  ["js/words.mjs", 'k.length > 3 && k.endsWith("s")', 'k.length > 1 && k.endsWith("s")', "short words lose their s"],
  ["js/words.mjs", 'if (/\\s/.test(t)) return "One word only.";', '', "two-word hints allowed"],
  ["js/words.mjs", '(rawKey(t).includes(w) || wordKey(t).includes(w))', '(rawKey(t) === w)', "hint may contain the word"],
  ["js/words.mjs", ' || wordKey(t).includes(w)', '', "hint plural with a changed ending allowed"],
  ["js/words.mjs", 'return got ? Math.max(1, Math.min(MAX_HINTS, hints)) : MISS_COST;', 'return got ? hints : MAX_HINTS;', "a miss costs 3, not 4"],
  ["js/words.mjs", 'MISS_COST = MAX_HINTS + PENALTY', 'MISS_COST = MAX_HINTS + PENALTY + 1', "penalty of 2"],
  ["js/words.mjs", 'MAX_HINTS = 3', 'MAX_HINTS = 4', "four hints allowed"],
  ["js/words.mjs", '.filter((i) => (points[i] || 0) === top)', '.filter((i) => (points[i] || 0) === top).slice(0, 1)', "ties don't share"],
  ["js/wordlist.mjs", 'if (!seen.has(k)) { seen.add(k); out.push(w); }', 'out.push(w);', "random repeats words"],
  ["js/wordlist.mjs", 'return pool.slice(0, count);', 'return Array.from({ length: count }, () => pool[Math.floor(rng() * pool.length)]);', "draw can repeat words"],
  ["js/wordlist.mjs", 'if (c) return c.words.slice();', '', "category ignored"],
  ["js/game.mjs", 'got.forEach((i) => { s.points[i]++; });', 'if (got.length) s.points[got[0]]++;', "only the first right guesser scores"],
  ["js/game.mjs", 'else if (s.hints.length >= MAX_HINTS)', 'else if (s.hints.length > MAX_HINTS)', "a 4th hint is allowed"],
  ["js/game.mjs", 's.total += cost;', '', "total not kept"],
  ["js/game.mjs", 'if (s.guessers.every((i) => s.guesses[i] != null))', 'if (s.guessers.some((i) => s.guesses[i] != null))', "reveal before all guesses are in"],
  ["js/game.mjs", 'locked: s.guessers.map((i) => s.guesses[i] != null)', 'locked: s.guesses', "guesses leak to the public view"],
  ["js/game.mjs", 'if (seat === s.hinter) return { word: s.words[s.idx] };', 'return { word: s.words[s.idx] };', "guessers see the word"],
  ["js/game.mjs", 'newGame(s, s.people[(k + 1) % s.people.length], rng);', 'newGame(s, s.hinter, rng);', "the hinter doesn't rotate"],
  ["js/game.mjs", "seats[i].kind !== \"computer\" && ", "", "computer seats play"],
  ["js/game.mjs", 'if (why) throw new Error(why);', '', "hint check skipped online"],
];
let caught = 0;
for (const [file, from, to, what] of M) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "owh-mut-"));
  for (const d of ["js", "tests"]) fs.cpSync(path.join(root, d), path.join(tmp, d), { recursive: true });
  fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
  const f = path.join(tmp, file), src = fs.readFileSync(f, "utf8");
  if (!src.includes(from)) { console.log("MISSING  " + what); fs.rmSync(tmp, { recursive: true, force: true }); continue; }
  fs.writeFileSync(f, src.replace(from, to));
  const r = spawnSync(process.execPath, ["--test", "tests/words.test.mjs", "tests/game.test.mjs"], { cwd: tmp, encoding: "utf8" });
  const ok = r.status !== 0; if (ok) caught++;
  console.log((ok ? "caught   " : "MISSED   ") + what);
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`${caught} of ${M.length} breaks caught`); process.exitCode = caught === M.length ? 0 : 1;
