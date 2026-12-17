import { test } from "node:test";
import assert from "node:assert/strict";
import { wordKey, isRight, hintProblem, wordCost, totalHints, leaders, MISS_COST } from "../js/words.mjs";
import { CATEGORIES, poolFor, drawWords, COUNTS } from "../js/wordlist.mjs";

// a small seeded rng (mulberry32) so draws can be replayed
const seeded = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

test("guess matching is forgiving: case, spaces, punctuation, accents, simple plurals", () => {
  assert.ok(isRight("Elephant", "elephant"));
  assert.ok(isRight(" hot-dog! ", "hot dog"));
  assert.ok(isRight("HOTDOGS", "hot dog"));
  assert.ok(isRight("cherries", "cherry"));
  assert.ok(isRight("boxes", "box"));
  assert.ok(isRight("glasses", "glass"));
  assert.ok(isRight("jalapeño", "jalapeno"));
  assert.ok(isRight("cats", "cat"));
  assert.ok(!isRight("cat", "bat"));
  assert.ok(!isRight("bu", "bus"), "short words keep their s: bus is not bu");
  assert.ok(!isRight("", "cat")); assert.ok(!isRight("!!", "cat"));
  assert.ok(!isRight("snowmen", "snowman"), "nothing fuzzier than simple plurals");
  assert.equal(wordKey("Glass"), "glass", "a double s is not a plural");
});

test("a hint is one word and can't be or contain the word", () => {
  assert.equal(hintProblem("bark", "dog"), "");
  assert.equal(hintProblem("", "dog"), "Type a hint.");
  assert.equal(hintProblem("  ?! ", "dog"), "Type a hint.");
  assert.equal(hintProblem("loyal pet", "dog"), "One word only.");
  assert.equal(hintProblem("Dog", "dog"), "The hint can't contain the word.");
  assert.equal(hintProblem("dogs", "dog"), "The hint can't contain the word.");
  assert.equal(hintProblem("hotdog", "dog"), "The hint can't contain the word.");
  assert.equal(hintProblem("Doghouse!", "dog"), "The hint can't contain the word.");
  assert.equal(hintProblem("cherries", "cherry"), "The hint can't contain the word.", "plural with a changed ending");
  assert.equal(hintProblem("icecream", "ice cream"), "The hint can't contain the word.", "spaces in the word don't hide it");
  assert.equal(hintProblem("ice-cream", "ice cream"), "The hint can't contain the word.");
  assert.equal(hintProblem("cream", "ice cream"), "", "part of the word is allowed");
  assert.equal(hintProblem("well-known", "dog"), "", "a hyphen is still one word");
});

test("word costs: 1, 2 or 3 hints when guessed; a miss after 3 hints costs 4", () => {
  assert.equal(wordCost(1, true), 1); assert.equal(wordCost(2, true), 2); assert.equal(wordCost(3, true), 3);
  assert.equal(wordCost(3, false), 4); assert.equal(MISS_COST, 4);
  assert.equal(totalHints([1, 2, 3, 4]), 10);
  assert.deepEqual(leaders([0, 3, 1, 3], [1, 2, 3]), [1, 3], "a tie shares the win");
  assert.deepEqual(leaders([5, 0, 2, 1], [1, 2, 3]), [2], "the hinter's seat is not a guesser");
});

test("the word lists: 20+ categories, 60+ words each, no repeats in a category, plain words", () => {
  assert.ok(CATEGORIES.length >= 20, "categories: " + CATEGORIES.length);
  const ids = new Set();
  for (const c of CATEGORIES) {
    assert.ok(!ids.has(c.id), "unique id " + c.id); ids.add(c.id);
    assert.ok(c.words.length >= 60, `${c.name}: ${c.words.length} words`);
    const keys = c.words.map(wordKey), dup = keys.filter((k, i) => keys.indexOf(k) !== i);
    assert.deepEqual(dup, [], `${c.name}: repeated ${dup.join(", ")}`);
    for (const w of c.words) assert.match(w, /^[a-z]+( [a-z]+)*$/, `${c.name}: odd word "${w}"`);
  }
  const all = poolFor("random"), keys = all.map(wordKey);
  assert.equal(new Set(keys).size, keys.length, "Random has each word once");
  assert.ok(all.length > 1000, "Random pool: " + all.length);
});

test("every secret word is one word: no spaces, no hyphens (Tim 12-16)", () => {
  const multi = [];
  for (const c of CATEGORIES) for (const w of c.words) if (!/^[a-z]+$/.test(w)) multi.push(`${c.name}: "${w}"`);
  for (const w of poolFor("random")) if (!/^[a-z]+$/.test(w)) multi.push(`Random: "${w}"`);
  assert.deepEqual(multi, [], `${multi.length} multi-word entries`);
});

test("Marvel and Christmas categories exist with 40+ / 60+ words", () => {
  const m = CATEGORIES.find((c) => c.id === "marvel"), x = CATEGORIES.find((c) => c.id === "christmas");
  assert.ok(m && m.name === "Marvel", "Marvel category");
  assert.ok(x && x.name === "Christmas", "Christmas category");
  assert.ok(m.words.length >= 40, "Marvel words: " + m.words.length);
  assert.ok(x.words.length >= 60, "Christmas words: " + x.words.length);
  const rk = new Set(poolFor("random").map(wordKey));
  for (const w of m.words.concat(x.words)) assert.ok(rk.has(wordKey(w)), "in Random: " + w);
});

test("draws: the right number, no repeats, only from the category, replayable from the rng", () => {
  for (const c of CATEGORIES) for (const n of COUNTS) {
    const d = drawWords(c.id, n, seeded(n * 7 + c.id.length));
    assert.equal(d.length, n);
    assert.equal(new Set(d.map(wordKey)).size, n, `${c.id} ${n}: no repeats`);
    assert.ok(d.every((w) => c.words.includes(w)), `${c.id}: only its own words`);
  }
  for (let k = 0; k < 200; k++) {
    const d = drawWords("random", 20, seeded(k));
    assert.equal(new Set(d.map(wordKey)).size, 20, "random draw has no repeats");
  }
  assert.deepEqual(drawWords("animals", 10, seeded(42)), drawWords("animals", 10, seeded(42)), "same rng, same list");
  assert.notDeepEqual(drawWords("animals", 10, seeded(1)), drawWords("animals", 10, seeded(2)));
  // every word of a category can be drawn (the shuffle reaches the end of the pool)
  const seen = new Set(); for (let k = 0; k < 400; k++) drawWords("body", 20, seeded(k)).forEach((w) => seen.add(w));
  assert.equal(seen.size, CATEGORIES.find((c) => c.id === "body").words.length);
});
