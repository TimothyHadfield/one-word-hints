# One Word Hints: progress

## START HERE
**Live now: build 13 (2027-01-01), the current shared kits** (online e980ca45, profile 2.5.2, fx 1.0.4). Back calls off a join that is still waiting for the host (`NET.joining`), and leaving it says nothing. Checks: `manager-data/briefs/kit-rollout-2026-12-31.md`.
**Build 5 (2026-12-30), a fix from a new-user test.** Older build notes follow.
- **Back button** (`js/back.mjs`, the same file in all 8 mini games): the phone's Back closes what is open one layer at a time (rules, My stats, Settings, the Online screen) and asks "Quit this game?" / "Leave the room?" instead of leaving the site. `wireBack()` in app.mjs lists the layers: a new panel needs a line there.
- Letter tails (g, p, y) on the small button lines are no longer cut.
- Checks: new `tests/back-ui.mjs` 36 (fails on build 4), `npm test`, mutation, `tests/local-ui.mjs`, `tests/gotit-ui.mjs`. Not run: the real-Firestore test; Back in a live room on two real phones.
- **Tim's calls (plainest built):** the two questions' wording.

Built 2026-12-16 by one builder from `Code Projects/manager-data/briefs/one-word-hints-brief-2026-12-16.md`. **Live, build 4** (Settings shows "Build 4"): every secret word is one word, Marvel + Christmas added, the "Got it" glitch fixed, home wording "Online: your own phones" / "Together: one phone". Build 3 = polish pass (`docs/review-2026-12-16.md`).

- Live: https://timothyhadfield.github.io/one-word-hints/ (repo TimothyHadfield/one-word-hints, Pages from main / root)
- Tim's words: `direction.md`. File map and rules for working here: `CLAUDE.md`.
- The game: one hinter, the rest guess. Per word: one-word hint, guess; right = the word cost 1-3 hints; still wrong after the 3rd hint = 4 (1-hint penalty) and move on. 2 players = a team, fewest hints. 3+ = every right guesser gets a point, most points wins; the hinter's total hints shown separately; the hinter rotates on Play again.

## What is built
- **Rules** (`js/words.mjs`): forgiving matching (case, spaces, punctuation, accents, simple plurals). Hint check: one word (no spaces; hyphens ok), can't be or contain the word (plural forms and spaced words too). Costs 1/2/3, miss = 4.
- **Words** (`js/wordlist.mjs`): 24 categories, 63-75 words each (Marvel 75, Christmas 70), plus Random (each word once, 1,396 words). **Every word is one word, a-z only, no spaces or hyphens** (Tim 12-16; a unit test fails on any multi-word entry). Lower case like the rest, Marvel names too. Draws use only the game's rng, no repeats.
- **One phone** (works with no accounts): Players 2-8, Words 5/10/15/20, Category, Hinter, names. The hinter holds the phone: the word big (one tap hides it), 3 hint dots, Got it / Missed (2 players) or tap who got it + Got it / Nobody (3+). Word list with cost badges, scores for 3+, done screen with total, winner, best per category + word count (stored on the device), Play again (next hinter).
- **Online** (`_online` kit, gameId `one-word-hints`, online.js stamp 9e5f984d with Find players + 2-digit codes): the host picks category + words in the lobby; the hinter types hints (checked), guessers type guesses, hidden until all are in, then shown together (right ones green). Turn timeout off (`turnTimeoutSec: 0`). A seat the kit hands to a computer passes (guesser = wrong guess, hinter = gives the word up for 4).
- **Build 3 polish:** one phone, every new list (Start, Play again) waits behind "Pass to <hinter>" (`covered` in app.mjs, not saved: a reload shows the word); each finished word pops up with its cost ("first hint!" / "in 2 hints" / "missed · +4"); the top-bar count shows `/best` for this category+length and turns red past it; done screen shows hints a word, first-hint words, and "New best, was N" / ties / first game (`owh:end` in localStorage keeps the best before this game); "Last hint" on the 3rd hint; home tagline.
- **2026-12-30: profile kit 2.4.2 + shared `online.js` a77165e1** (build 8): the phone's Back closes My stats and Rules, and My stats no longer lists the same average twice. `js/profile.js` and `css/profile.css` copied unchanged; friend-match parts stay off here.
- **2026-12-30: game-pwa kit 1.5.0** (build 6): the "New version" check no longer fires on a deploy that didn't happen. A newer server date is only a hint now; the live files must really differ (`js/pwa.js`, `sw.js`, `tools/pwa-check.mjs` copied unchanged).
- Game log (`_profile`, co-op style `par: false`, score = total hints, low is good), 3 achievements. PWA kit (offline one-phone play, update pill). Sound kit. House look copied from Same Word / Bottle Pour.

## Checks run (2026-12-16)
- Build 4: `npm test` 13 pass (new: one-word check, 521 multi-word entries on build 3; Marvel/Christmas present + in Random), mutation 26/26. `node tests/gotit-ui.mjs <url>` (new: after Got it / Missed the result chip stays inside the stage and covers nothing; 2 and 4 players at 393 portrait, 852x393 landscape, 1280) 36 fails on build 3, all ok after; `tests/local-ui.mjs` all ok. On live build 4 (`da38c8c`): gotit-ui all ok, pwa-check 18/18, `two-browsers.mjs` all ok (three phones, Find players + code; hints, guesses and judging all on screen, so remote play needs no talking).
- Build 3: `node tests/local-ui.mjs` all ok on local and on live build 3 (new checks for the pass cover, result pop, last hint, done stats, first game, `/11` pace, New best; seen failing on live build 2). `npm test` 11 pass, mutation 26/26, pwa-check 18/18 live (pwa-check.json now taps the pass cover), `tests/two-browsers.mjs` all ok on live build 3 (one earlier run timed out on a click, rerun passed).
- `npm test`: 11 pass (matching, hint check, costs, word lists, draws, co-op 1+2+3+4+1=11, 3-player points and secrecy, one-phone marks and rotation, computer seats, 300 random games).
- `node tools/mutation-check.mjs`: 26 of 26 breaks caught (each test seen failing against broken code).
- `node tests/local-ui.mjs <live url>`: all ok, WebKit 393x659 and Chromium 1280x800 (hide/show, costs, reload, best, game log, 4 players, no page scroll).
- `node tests/two-browsers.mjs <live url>`: all ok, three WebKit phones on real Firestore: 2-digit code, join by code and by Find players, hint containing the word refused, guesses hidden until all in, 1 point to the right guesser, 3 misses = 4, total 5 on every phone.
- `node tools/pwa-check.mjs`: 18/18 (WebKit, live).

## NOT verified
- A real iPhone (only Safari's engine headless); the iOS keyboard over the hint/guess box.
- Online with 4+ phones, a full online game to the end + Play again online, host hand-over, a player leaving mid-game (unit-tested only).
- 8 players on one phone at 393px (names grid scrolls inside the setup panel; not screenshotted).
- Challenge games (`_profile`): not wired (co-op / no computer, same as Same Word).

## Decisions waiting for Tim (defaults are in place)
1. Name "One Word Hints" (repo `one-word-hints`).
2. One phone: the word shows by default, one tap hides it (not hidden by default).
3. Hints allowed to be part of the word ("cream" for "ice cream"); only hints that contain the whole word are refused.
4. Online: the host hints first, then it rotates; on one phone the Hinter is picked on the home screen and rotates on Play again.
5. Achievements: "First list", "Sharp" (10+ words at 1.5 hints a word or fewer), "No misses".
6. Icon: amber speech bubble with three hint dots on navy.
7. (build 3) A pass cover before each new list on one phone (one extra tap per game).
8. (build 3) Pace vs best shown during the game (`6 hints/11`), red once past the best.
9. (build 3) No per-word timer (would add pressure, but changes the game's feel). Default: none.
10. (build 4) Marvel words are lower case like every other list ("thor", "wakanda"). Two-word names (Iron Man, Spider-Man, Black Panther) left out; "stark", "parker", "strange" etc. stand in.
11. (build 4) Home wording shared by the 8 mini games: "Online: your own phones" (near or far · type hints and guesses) and "Together: one phone".
12. (build 4) The pass cover before each new list stays on one phone (one tap a game; it stops the old hinter seeing the new word).

## Standing instructions
- No computer player. No commercial version's name, wording or look.
- Kit files are unchanged copies (list in CLAUDE.md).
- Bump `data-version` and every `?v=` in index.html on each deploy.

## Traps
- The parent folder is not a repo: run git only inside `One_Word_Hints` (or its worktree).
- The kit never marks a room "finished" (`isOver` is always false) so Play again works.
- `tests/two-browsers.mjs` uses the real shared Firestore (a throwaway room, left at the end, swept by the kit's expiry). Don't loop it.
- **`.pop` is the floating pop-up style (`position: fixed`)**: never use `pop` as an animation class name (it caused the build-3 "Got it" glitch). The result chip uses `popin`.
- A test that searches JSON for a word hits object keys ("cat" is a key); the tests look at string values only.

## Rejected
- (none yet)
