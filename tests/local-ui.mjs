// One phone, headless: a 2-player game (costs 1, 2, 3, miss = 4, 1) and a 4-player word, at iPhone size (WebKit) and laptop (Chromium).
// node tests/local-ui.mjs <url> [outDir]
import { createRequire } from "node:module"; import path from "node:path"; import os from "node:os"; import fs from "node:fs";
const require = createRequire(import.meta.url);
const pw = require(path.join(os.homedir(), ".claude/tools/node_modules/playwright"));
const url = process.argv[2] || "http://127.0.0.1:8131/", out = process.argv[3] || null;
if (out) fs.mkdirSync(out, { recursive: true });
const bad = [], ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad.push(t); };

async function run(tag, engine, ctxOpt) {
  const b = await pw[engine].launch(), ctx = await b.newContext({ ...ctxOpt, serviceWorkers: "block" }), page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  const shot = (n) => (out ? page.screenshot({ path: path.join(out, `${tag}-${n}.png`) }) : null);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.documentElement.scrollHeight <= innerHeight + 1);
  const onScreen = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && r.width > 0; }, sel);
  const got = () => page.click("[data-act=got]"), miss = () => page.click("[data-act=miss]");
  try {
    await page.goto(url); await page.waitForFunction(() => window.OneWordHints);
    await page.evaluate(() => { localStorage.clear(); }); await page.reload(); await page.waitForFunction(() => window.OneWordHints);
    await shot("0-home"); ok(await fits(), `${tag}: home fits, no scroll`);
    await page.fill('[data-name="0"]', "Ana"); await page.fill('[data-name="1"]', "Ben");
    await page.click("[data-step=count][data-d='-1']");
    await page.selectOption("#cat", "animals");
    ok(/Ana/.test(await page.textContent("#hinterSel")), `${tag}: the hinter list uses the names`);
    await page.click("[data-act=local]");
    ok(/Pass to Ana/.test(await page.textContent(".stage")) && !(await page.$(".secret")) && !(await page.$("[data-act=got]")), `${tag}: a new list waits behind "Pass to Ana" (no word, no buttons)`);
    await shot("1a-pass");
    await page.click(".passer");
    const w1 = (await page.textContent(".secret .w")).trim();
    ok(w1.length > 1 && await onScreen(".secret"), `${tag}: the hinter sees the word (${w1})`);
    ok(await onScreen("[data-act=got]") && await onScreen("[data-act=miss]"), `${tag}: Got it / Missed on screen`);
    await shot("1-word");
    await page.click(".secret"); ok(!(await page.textContent(".stage")).includes(w1) && /Tap to show/.test(await page.textContent(".secret")), `${tag}: one tap hides the word`);
    await shot("2-hidden");
    await page.click(".secret"); ok((await page.textContent(".secret .w")).trim() === w1, `${tag}: a tap shows it again`);
    await got();                                   // word 1: 1 hint
    ok((await page.textContent(".wres")).includes(w1) && /first hint!/.test(await page.textContent(".wres")), `${tag}: the finished word pops up with its result`);
    await miss(); await got();                     // word 2: 2 hints
    ok(/in 2 hints/.test(await page.textContent(".wres")), `${tag}: a 2-hint word says so`);
    ok(/Hint 1 of 3/.test(await page.textContent(".topbar")), `${tag}: the next word starts at hint 1`);
    await miss(); await miss();
    ok(/\+4, next word/.test(await page.textContent("[data-act=miss]")), `${tag}: the 3rd hint warns about the penalty`);
    ok(/Last hint/.test(await page.textContent(".stage .warn")), `${tag}: the stage marks the last hint`);
    await shot("3-third");
    await got();                                   // word 3: 3 hints
    await page.reload(); await page.waitForFunction(() => window.OneWordHints);
    ok(/6 hints/.test(await page.textContent(".topbar .need")), `${tag}: a reload keeps the game (6 hints so far)`);
    await miss(); await miss(); await miss();      // word 4: missed = 4
    ok(/missed · \+4/.test(await page.textContent(".wres.miss")) && /missed \+1/.test(await page.textContent(".trail")), `${tag}: the miss shows with its penalty`);
    await got();                                   // word 5: 1 hint
    await page.waitForSelector(".stage .result.win");
    ok(/5 words in 11 hints/.test(await page.textContent(".stage")), `${tag}: 1+2+3+4+1 = 11 hints`);
    ok(/2\.2 hints a word/.test(await page.textContent(".stage")) && /2 first-hint words/.test(await page.textContent(".stage")), `${tag}: done shows hints a word and first-hint words`);
    ok(/First game for Animals, 5 words/.test(await page.textContent(".stage")), `${tag}: the first game says it's the first`);
    await page.waitForTimeout(700); await shot("4-done"); ok(await fits(), `${tag}: done fits, no scroll`);
    const rec = await page.evaluate(() => Profile.log().at(-1));
    ok(rec && rec.sc === 11 && rec.m === "friends", `${tag}: game log has the game ${JSON.stringify(rec)}`);
    ok(/Ben hints next/.test(await page.textContent("[data-act=again]")), `${tag}: play again names the next hinter`);
    await page.click("[data-act=again]");
    ok(/Pass to Ben/.test(await page.textContent(".stage")) && !(await page.$(".secret")), `${tag}: play again hides the new list behind "Pass to Ben"`);
    await page.click(".passer");
    ok(/Ben hints/.test(await page.textContent(".trail-wrap")) && /0 hints\/11/.test(await page.textContent(".topbar")), `${tag}: a new game with Ben hinting, best 11 beside the count`);
    await shot("3b-pace");
    for (let k = 0; k < 3; k++) await miss();      // word 1 missed = 4
    for (let k = 0; k < 3; k++) await got();       // words 2-4: 1 each = 7 so far
    await miss(); await miss();                    // 7 + 2 used = 9, still under 11
    ok(!(await page.$(".need.over")), `${tag}: the count isn't red while under the best`);
    await got();                                   // word 5: 3 hints = 10
    await page.waitForSelector(".stage .result.win");
    ok(/New best\s*was 11/.test(await page.textContent(".stage")), `${tag}: 10 beats 11: New best, was 11`);
    await page.waitForTimeout(700); await shot("4b-newbest");
    await page.click("#tabs [data-tab=settings]"); await page.click("#v-settings [data-act=quit]");
    // 4 players, long names
    for (let k = 0; k < 2; k++) await page.click("[data-step=players][data-d='1']");
    for (const [i, n] of ["Hal", "Annabelle", "Bobby", "Cyrus"].entries()) await page.fill(`[data-name="${i}"]`, n);
    await page.selectOption("#hinterSel", "0"); await page.selectOption("#cat", "random");
    await shot("5-home4"); ok(await fits(), `${tag}: 4-player home fits`);
    await page.click("[data-act=local]"); await page.click(".passer");
    ok(await page.isDisabled("[data-act=got]"), `${tag}: Got it waits for who got it`);
    await page.click("[data-pick='1']"); await page.click("[data-pick='3']");
    await shot("6-pick4");
    ok(await onScreen("[data-act=got]"), `${tag}: Got it on screen with 3 guessers`);
    await got();
    ok(/Annabelle\s*1/.test(await page.textContent(".scores")) && /Cyrus\s*1/.test(await page.textContent(".scores")) && /Bobby\s*0/.test(await page.textContent(".scores")), `${tag}: both right guessers got a point`);
    await page.click("[data-act=miss]");
    await shot("7-score4"); ok(await fits(), `${tag}: 4-player table fits`);
  } catch (e) { ok(false, `${tag}: ${String(e.message).split("\n")[0]}`); await shot("x-fail"); }
  ok(!errs.length, `${tag}: no page errors ${errs.slice(0, 2).join(" | ")}`);
  await b.close();
}
await run("393", "webkit", { ...pw.devices["iPhone 15"], viewport: { width: 393, height: 659 } });
await run("1280", "chromium", { viewport: { width: 1280, height: 800 } });
console.log(bad.length ? `\n${bad.length} FAILED` : "\nall ok"); process.exitCode = bad.length ? 1 : 0;
