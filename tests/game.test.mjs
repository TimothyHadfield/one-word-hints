import { test } from "node:test";
import assert from "node:assert/strict";
import { game } from "../js/game.mjs";

const rt = (s) => JSON.parse(JSON.stringify(s));
const seats = (names) => names.map((name) => ({ kind: "human", name }));
const seeded = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hint = (s, h) => game.apply(rt(s), s.hinter, { t: "hint", h }, Math.random);
const guess = (s, seat, g) => game.apply(rt(s), seat, { t: "guess", g }, Math.random);
const mark = (s, got) => game.apply(rt(s), s.hinter, { t: "mark", got }, Math.random);
const word = (s) => game.privateView(s, s.hinter).word;
// every string value inside an object (not its keys)
const strings = (o) => (typeof o === "string" ? [o] : o && typeof o === "object" ? Object.values(o).flatMap(strings) : []);
// a hint that is surely allowed for the word in play
const safeHint = (s, k = 0) => ["zzq", "qqz", "xqz", "zqx"][k];

test("2 players (co-op online): costs 1, 2, 3 and a miss = 4; the team total adds up", () => {
  let s = game.setup(2, { cat: "animals", count: 5 }, seeded(1), seats(["Ana", "Ben"]));
  assert.equal(s.words.length, 5); assert.equal(s.hinter, 0); assert.deepEqual(s.guessers, [1]);
  // word 1: right on hint 1
  s = hint(s, safeHint(s)); s = guess(s, 1, word(s) + "S");
  assert.equal(s.done[0].cost, 1);
  // word 2: right on hint 2
  s = hint(s, safeHint(s)); s = guess(s, 1, "nope"); assert.equal(s.phase, "hint"); assert.equal(s.idx, 1);
  s = hint(s, safeHint(s, 1)); s = guess(s, 1, word(s).toUpperCase());
  assert.equal(s.done[1].cost, 2);
  // word 3: right on hint 3
  for (let k = 0; k < 2; k++) { s = hint(s, safeHint(s, k)); s = guess(s, 1, "nope"); }
  s = hint(s, safeHint(s, 2)); s = guess(s, 1, word(s));
  assert.equal(s.done[2].cost, 3);
  // word 4: missed after the 3rd hint -> 4, and the game moves on
  for (let k = 0; k < 3; k++) { s = hint(s, safeHint(s, k)); s = guess(s, 1, "nope"); }
  assert.equal(s.done[3].cost, 4); assert.equal(s.done[3].got.length, 0); assert.equal(s.idx, 4); assert.equal(s.hints.length, 0);
  // word 5: right on hint 1
  s = hint(s, safeHint(s)); s = guess(s, 1, word(s));
  assert.equal(s.phase, "done");
  assert.equal(s.total, 1 + 2 + 3 + 4 + 1); assert.equal(s.best, 11);
  assert.deepEqual(s.done.map((d) => d.cost), [1, 2, 3, 4, 1]);
});

test("a hint can't be the word; a guess can't be empty; turns are enforced", () => {
  let s = game.setup(2, { cat: "animals", count: 5 }, seeded(2), seats(["A", "B"]));
  assert.throws(() => hint(s, word(s)), /can't contain/);
  assert.throws(() => hint(s, "two words"), /One word/);
  assert.throws(() => guess(s, 1, "cat"), /Not your turn/, "no guessing before a hint");
  s = hint(s, "zzq");
  assert.throws(() => hint(s, "qqz"), /Not your turn/, "one hint at a time");
  assert.throws(() => guess(s, 1, " "), /Type a guess/);
  assert.throws(() => game.apply(rt(s), 1, { t: "mark", got: [1] }, Math.random), /isn't allowed/, "online guessers can't mark");
});

test("3+ players: everyone guesses, guesses stay secret until all are in, every right guesser scores", () => {
  let s = game.setup(4, { cat: "jobs", count: 5 }, seeded(3), seats(["Hal", "Ann", "Bo", "Cy"]));
  assert.deepEqual(s.guessers, [1, 2, 3]);
  s = hint(s, "zzq");
  assert.deepEqual(game.toAct(s), [1, 2, 3]);
  const w = word(s);
  s = guess(s, 1, w); s = guess(s, 2, "wrong");
  const pub = JSON.stringify(game.publicView(s));
  assert.ok(!pub.includes(JSON.stringify(w)) && !pub.includes("wrong"), "no word or guess in the public view before all are in");
  assert.deepEqual(game.privateView(s, 1), { guess: w }); assert.deepEqual(game.privateView(s, 3), {});
  assert.deepEqual(game.privateView(s, 2), { guess: "wrong" });
  assert.deepEqual(game.publicView(s).locked, [true, true, false]);
  assert.throws(() => guess(s, 1, "again"), /Not your turn/, "a locked guess can't change");
  s = guess(s, 3, w + "s");
  assert.deepEqual(s.points, [0, 1, 0, 1], "both right guessers get a point, the hinter none");
  assert.equal(s.done[0].cost, 1); assert.deepEqual(s.done[0].got, [1, 3]);
  const t = s.done[0].tries[0];
  assert.deepEqual(t.guesses.slice(1), [w, "wrong", w + "s"], "all guesses shown together after the reveal");
  // next word: nobody on hint 1, one right on hint 2
  s = hint(s, "zzq"); for (const i of [1, 2, 3]) s = guess(s, i, "nah");
  assert.equal(s.phase, "hint"); assert.equal(s.tries.length, 1);
  s = hint(s, "qqz"); s = guess(s, 1, "nah"); s = guess(s, 2, word(s)); s = guess(s, 3, "nah");
  assert.deepEqual(s.points, [0, 1, 1, 1]); assert.equal(s.done[1].cost, 2); assert.equal(s.total, 3);
});

test("one phone: the hinter taps who got it; each tap is one hint; 3 misses cost 4", () => {
  let s = game.setup(3, { cat: "random", count: 5, local: true, hinter: 1 }, seeded(4), seats(["A", "B", "C"]));
  assert.equal(s.hinter, 1); assert.deepEqual(s.guessers, [0, 2]);
  assert.throws(() => hint(s, "zzq"), /isn't allowed/, "no typed hints on one phone");
  s = mark(s, [0, 2]); assert.deepEqual(s.points, [1, 0, 1]); assert.equal(s.done[0].cost, 1);
  s = mark(s, []); s = mark(s, [2, 2, 1]);
  assert.deepEqual(s.points, [1, 0, 2], "the hinter and repeats are ignored"); assert.equal(s.done[1].cost, 2);
  s = mark(s, []); s = mark(s, []); s = mark(s, []);
  assert.equal(s.done[2].cost, 4); assert.equal(s.idx, 3);
  s = mark(s, []); s = mark(s, []); s = mark(s, [0]); s = mark(s, [0]);
  assert.equal(s.phase, "done"); assert.equal(s.total, 1 + 2 + 4 + 3 + 1);
  // play again: the next person hints, scores reset, the best stays, a new list
  const first = s.words.slice();
  s = game.apply(rt(s), 0, { t: "again", g: 1 }, seeded(5));
  assert.equal(s.hinter, 2); assert.deepEqual(s.guessers, [0, 1]); assert.deepEqual(s.points, [0, 0, 0]);
  assert.equal(s.total, 0); assert.equal(s.best, 11); assert.equal(s.gameNo, 2); assert.notDeepEqual(s.words, first);
  assert.throws(() => game.apply(rt(s), 0, { t: "again", g: 1 }, Math.random), /Not your turn|isn't over/, "a second tap does nothing");
});

test("computer seats sit out; a seat handed to a computer passes", () => {
  const st = [{ kind: "human", name: "A" }, { kind: "computer", name: "C2" }, { kind: "human", name: "B" }, { kind: "human", name: "D" }];
  let s = game.setup(4, { count: 5 }, seeded(6), st);
  assert.deepEqual(s.people, [0, 2, 3]); assert.deepEqual(s.guessers, [2, 3]);
  s = hint(s, "zzq");
  s = guess(s, 2, word(s));
  s = game.apply(rt(s), 3, game.bot({}, 3), Math.random);   // D left: a computer passes for D
  assert.deepEqual(s.points, [0, 0, 1, 0]); assert.equal(s.done.length, 1);
  s = game.apply(rt(s), 0, game.bot({}, 0), Math.random);   // the hinter left: the word is given up
  assert.equal(s.done[1].cost, 4); assert.equal(s.total, 5);
  assert.throws(() => game.setup(3, {}, Math.random, [st[0], st[1], st[1]]), /at least 2/);
});

test("random games: never stuck, JSON-safe, the word stays with the hinter, totals add up", () => {
  for (let g = 0; g < 300; g++) {
    const n = 2 + (g % 7), rng = seeded(g + 100), local = g % 3 === 0;
    let s = game.setup(n, { cat: g % 2 ? "random" : "food", count: [5, 10, 15, 20][g % 4], local }, rng, seats(Array.from({ length: n }, (_, i) => "P" + i)));
    for (let step = 0; step < 2000 && s.phase !== "done"; step++) {
      const who = game.toAct(s); assert.ok(who.length > 0, "someone can always act");
      const seat = who[Math.floor(rng() * who.length)], w = word(s);
      for (const j of s.guessers) assert.ok(!JSON.stringify(game.privateView(s, j)).includes(JSON.stringify(w)) || s.guesses[j] === w, "guessers never get the word");
      assert.ok(!strings(game.publicView(s)).includes(w) || s.done.some((d) => d.word === w) || s.tries.some((t) => (t.guesses || []).includes(w)), "the word is not public");
      if (s.phase === "hint") s = local ? mark(s, s.guessers.filter(() => rng() < 0.3)) : hint(s, "zzq");
      else s = guess(s, seat, rng() < 0.3 ? w : "nope");
      assert.deepEqual(rt(s), s);
    }
    assert.equal(s.phase, "done");
    assert.equal(s.done.length, s.count);
    assert.equal(s.total, s.done.reduce((a, d) => a + d.cost, 0));
    assert.ok(s.done.every((d) => (d.got.length ? d.cost === d.hints.length && d.cost <= 3 : d.cost === 4)));
    assert.equal(s.points.reduce((a, b) => a + b, 0), s.done.reduce((a, d) => a + d.got.length, 0), "one point per right guesser per word");
  }
});
