// One Word Hints: the game in the shape the shared online kit wants (js/online.js = _online/online.js).
// The one-phone game drives the same functions directly.
//
// One hinter, the rest guessers. For each word on the list the hinter gives a one-word hint and every
// guesser guesses (online: typed, kept secret until all are in, then shown together). Anyone right
// gets a point and the word ends; it cost the hints given (1-3). Nobody right: another hint, up to 3;
// still nobody after the 3rd: the word costs 4 (3 + 1 penalty) and the game moves on.
// The hinter (and a 2-player team) wants the lowest total; guessers want the most points.
//
// One phone (options.local): the hinter holds the phone, hints and guesses are said out loud, and the
// hinter taps who got it ({ t: "mark", got: [seats] }; none = missed). Each tap counts one hint.
//
// A computer seat (an open seat the host started with) sits out: there is no computer player. A seat
// the kit hands to a computer mid-game (its person left) passes: a guesser's pass is a wrong guess,
// the hinter's pass gives the word up (it costs 4).
import { wordKey, cleanWord, isRight, hintProblem, wordCost, MAX_HINTS, MISS_COST } from "./words.mjs";
import { drawWords, COUNTS } from "./wordlist.mjs";

const clean = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);
export const MIN_PLAYERS = 2, MAX_PLAYERS = 8;

export const game = {
  id: "one-word-hints", minSeats: 2, maxSeats: MAX_PLAYERS,

  // options: { cat: category id or "random", count: 5|10|15|20, hinter: seat (default first person), local: bool }
  setup(n, options, rng, seats) {
    const o = options || {}, people = [];
    for (let i = 0; i < n; i++) if (!seats || !seats[i] || (seats[i].kind !== "computer" && seats[i].kind !== "empty")) people.push(i);
    if (people.length < MIN_PLAYERS) throw new Error("One Word Hints needs at least 2 players.");
    const s = {
      v: 1, n, local: !!o.local,
      names: Array.from({ length: n }, (_, i) => clean(seats && seats[i] && seats[i].name, 20) || "Player " + (i + 1)),
      people, cat: String(o.cat || "random"), count: COUNTS.includes(+o.count) ? +o.count : 10,
      points: Array(n).fill(0), best: null, gameNo: 0, skip: [],
    };
    newGame(s, people.includes(+o.hinter) ? +o.hinter : people[0], rng);
    return s;
  },

  toAct(s) {
    if (s.phase === "done") return s.people.filter((i) => !s.skip.includes(i));
    if (s.phase === "hint") return [s.hinter];
    return s.guessers.filter((i) => s.guesses[i] == null);
  },

  apply(s, seat, a, rng) {
    if (!a || !game.toAct(s).includes(seat)) throw new Error("Not your turn.");
    if (a.t === "again") {
      if (s.phase !== "done") throw new Error("The game isn't over.");
      if (a.g != null && a.g !== s.gameNo) throw new Error("A new game already started.");
      const k = s.people.indexOf(s.hinter);
      newGame(s, s.people[(k + 1) % s.people.length], rng);   // the next person hints
      return s;
    }
    if (s.phase === "done") {
      if (a.t === "pass") { s.skip.push(seat); return s; }
      throw new Error("That move isn't allowed now.");
    }
    const word = s.words[s.idx];
    if (s.phase === "hint") {
      if (a.t === "hint" && !s.local) {
        const why = hintProblem(a.h, word);
        if (why) throw new Error(why);
        s.hints.push(cleanWord(a.h)); s.phase = "guess"; s.guesses = Array(s.n).fill(null);
        return s;
      }
      if (a.t === "mark" && s.local) {
        const got = Array.isArray(a.got) ? a.got.filter((i, k, arr) => s.guessers.includes(i) && arr.indexOf(i) === k) : [];
        s.hints.push("");
        settle(s, got, null);
        return s;
      }
      if (a.t === "pass") { endWord(s, [], MISS_COST); return s; }   // the hinter left: give the word up
      throw new Error("That move isn't allowed now.");
    }
    // guessing
    if (a.t === "guess" || a.t === "pass") {
      const g = a.t === "pass" ? "" : cleanWord(a.g);
      if (a.t === "guess" && !wordKey(g)) throw new Error("Type a guess.");
      s.guesses[seat] = g;
      if (s.guessers.every((i) => s.guesses[i] != null)) {
        const got = s.guessers.filter((i) => isRight(s.guesses[i], word));
        settle(s, got, s.guesses.slice());
      }
      return s;
    }
    throw new Error("That move isn't allowed now.");
  },

  publicView(s) {
    return { n: s.n, names: s.names, people: s.people, hinter: s.hinter, guessers: s.guessers, local: s.local,
      cat: s.cat, count: s.count, idx: s.idx, phase: s.phase, hints: s.hints, tries: s.tries,
      locked: s.guessers.map((i) => s.guesses[i] != null), done: s.done, points: s.points, total: s.total,
      best: s.best, gameNo: s.gameNo };
  },

  // The hinter sees the word in play; a guesser sees only their own locked guess.
  privateView(s, seat) {
    if (s.phase === "done") return {};
    if (seat === s.hinter) return { word: s.words[s.idx] };
    return s.phase === "guess" && s.guesses[seat] != null ? { guess: s.guesses[seat] } : {};
  },

  bot() { return { t: "pass" }; },

  isOver() { return false; },   // after the last word the table stays open for "Play again"
};

function newGame(s, hinter, rng) {
  s.gameNo++; s.hinter = hinter; s.guessers = s.people.filter((i) => i !== hinter);
  s.words = drawWords(s.cat, s.count, rng); s.idx = 0; s.phase = "hint";
  s.hints = []; s.tries = []; s.guesses = Array(s.n).fill(null); s.done = []; s.total = 0; s.skip = [];
  s.points = Array(s.n).fill(0);
}

// One hint has been answered. got = guessers who were right; guesses = what each typed (null for one phone).
function settle(s, got, guesses) {
  s.tries.push({ hint: s.hints.at(-1), guesses, got });
  if (got.length) { got.forEach((i) => { s.points[i]++; }); endWord(s, got, wordCost(s.hints.length, true)); }
  else if (s.hints.length >= MAX_HINTS) endWord(s, [], wordCost(s.hints.length, false));
  else { s.phase = "hint"; s.guesses = Array(s.n).fill(null); }
}

function endWord(s, got, cost) {
  s.done.push({ word: s.words[s.idx], hints: s.hints, tries: s.tries, got, cost });
  s.total += cost; s.idx++; s.hints = []; s.tries = []; s.guesses = Array(s.n).fill(null);
  if (s.idx >= s.words.length) { s.phase = "done"; s.best = s.best == null ? s.total : Math.min(s.best, s.total); }
  else s.phase = "hint";
}
