# One Word Hints: chat log

## 2026-12-16 — built from scratch (builder)
- Brief: `manager-data/briefs/one-word-hints-brief-2026-12-16.md` (+ the 12-15 wave brief). Reference: Same Word (structure, online wiring, tests) and Bottle Pour (family look).
- Built rules, 22 word lists, one phone + online with Find players (build 1, live), then a running hint count in the top bar (build 2, live f4bfb0e).
- Verified: unit 11/11, mutation 26/26, local UI both widths on live, three phones online on live, PWA 18/18.
- Left for Tim: name, word shown by default, partial-word hints allowed, hinter order, achievements, icon (progress.md).

## 2026-12-16 — polish pass, build 3 (builder)
- Brief: `manager-data/briefs/minigames-polish-brief-2026-12-16.md` (Tim gave design freedom for this pass). Review: `docs/review-2026-12-16.md`.
- Found Play again showed the new hinter's first word to the old hinter; added a pass cover. Plus: word result pop, pace vs best in the top bar, New best on done, Last hint mark, home tagline. Live 968be43.
- Verified: local-ui (new checks seen failing on build 2) local + live, unit 11, mutation 26/26, pwa 18/18, three phones online on live.

## 2026-12-16 — build 4: one-word lists, Marvel + Christmas, Got it glitch, home wording (builder)
- Tim: "make sure all the words are 1 word, not 2 words? Also add marvel and christmas as categories. also after you click got it the word has like a glitch where it covers the next word". Plus the in-person/remote brief (`manager-data/briefs/minigames-inperson-remote-brief-2026-12-16.md`).
- Lists: 521 multi-word entries (incl. Random) replaced with single words; Marvel 75, Christmas 70; all 24 categories 63-75 words.
- Glitch: the result chip used class `pop` for its animation, but `.pop` is the floating pop-up style (`position: fixed; z-index: 70`), so it floated over the next word. Renamed to `popin`. New `tests/gotit-ui.mjs` (36 fails on build 3, 0 after).
- Home: "Online: your own phones" / "Together: one phone"; Find players now above Make a room.

## 2026-12-30 — new-user fix, build 5 (builder, manager's brief)
- Asked: Back left the site while a panel or a game was open. Fixed; `js/back.mjs` and `tests/back-ui.mjs` are the same files in all 8 mini games.

## 2027-01-01 — shared kits, build 13 (builder rollout-C)
- online e980ca45, profile 2.5.2, fx 1.0.4; Back calls off a join in progress, no message after leaving one.
