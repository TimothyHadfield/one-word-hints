// Three phones in one room, on the REAL shared Firestore project (like _online/test/two-browsers.mjs).
// node tests/two-browsers.mjs <url> [outDir] [--engine webkit|chromium]
// Host makes a room (2-digit code), two friends join (one by "Find players"), the host picks Animals / 5 words, starts.
// Word 1: the host types a hint; a hint containing the word is refused; the friends' guesses stay hidden until both are in;
// one right + one wrong -> 1 point, cost 1. Word 2: nobody 3 times -> cost 4. Then the host leaves (the kit's expiry sweeps the room).
import { createRequire } from "node:module"; import path from "node:path"; import os from "node:os"; import fs from "node:fs";
const require = createRequire(import.meta.url);
const pw = require(path.join(os.homedir(), ".claude/tools/node_modules/playwright"));
const url = process.argv[2] || "http://127.0.0.1:8132/", out = process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : null;
const engine = process.argv.includes("--engine") ? process.argv[process.argv.indexOf("--engine") + 1] : "webkit";
if (out) fs.mkdirSync(out, { recursive: true });
const bad = [], ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad.push(t); };
const b = await pw[engine].launch();
const dev = { ...pw.devices["iPhone 15"], viewport: { width: 393, height: 659 } };
if (engine !== "webkit") delete dev.isMobile;
const mk = async (tag) => { const ctx = await b.newContext(dev), page = await ctx.newPage(); page.setDefaultTimeout(30000); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); }); await page.goto(url); await page.waitForFunction(() => window.OneWordHints); return { page, errs, tag }; };
const shot = (p, n) => (out ? p.page.screenshot({ path: path.join(out, `${p.tag}-${n}.png`) }) : null);
const H = await mk("host"), A = await mk("ann"), B = await mk("bo");
const pub = (p) => p.page.evaluate(() => window.OneWordHints.snap && window.OneWordHints.snap.pub);
const waitPub = (p, fn, arg) => p.page.waitForFunction(([f, a]) => { const s = window.OneWordHints.snap; return !!(s && s.pub && new Function("p", "a", "return " + f)(s.pub, a)); }, [fn, arg], { timeout: 30000 });
const hint = async (h) => { await H.page.locator("#hint").fill(h); await H.page.locator("[data-act=givehint]").click(); };
const guess = async (p, g) => { await p.page.locator("#guess").fill(g); await p.page.locator("[data-act=lockguess]").click(); };
let code = "";
try {
  await H.page.click("[data-act=online]"); await H.page.fill("#netName", "Hosty"); await H.page.click("[data-act=netcreate]");
  await H.page.waitForSelector("#netCodeShow"); code = (await H.page.textContent("#netCodeShow")).trim();
  ok(/^[1-9][0-9]$/.test(code), "room made, 2-digit code " + code);
  await H.page.selectOption("#netCat", "animals"); await H.page.click("[data-act=netcount][data-d='-1']");
  await H.page.waitForFunction(() => /5/.test(document.querySelector(".stepper .num").textContent));
  await A.page.click("[data-act=online]"); await A.page.fill("#netName", "Ann"); await A.page.fill("#netCode", code); await A.page.click("[data-act=netjoin]");
  // Bo finds the room with "Find players"
  await B.page.click("[data-act=online]"); await B.page.fill("#netName", "Bo");
  const find = B.page.locator("button", { hasText: /Find players/i });
  await find.waitFor(); await find.click();
  const row = B.page.locator(`[data-room="${code}"]`).first();
  await row.waitFor({ timeout: 20000 }); await shot(B, "0-find"); await row.click();
  await H.page.waitForFunction(() => /Ann/.test(document.querySelector(".net-people").textContent) && /Bo/.test(document.querySelector(".net-people").textContent));
  ok(true, "Ann (by code) and Bo (by Find players) are in the host's lobby");
  ok(/Animals/.test(await A.page.textContent(".setup")) && /5 words/.test(await A.page.textContent(".setup")), "friends see Animals · 5 words");
  await shot(H, "1-lobby"); await shot(A, "1-lobby");
  await H.page.click("[data-act=netstart]");
  await H.page.waitForSelector(".secret .w");
  const w1 = (await H.page.textContent(".secret .w")).trim();
  ok(w1.length > 1, "the hinter sees the word " + w1);
  await A.page.waitForSelector(".hints-big");
  ok(!(await A.page.textContent("#v-play")).includes(w1) && !(await B.page.textContent("#v-play")).includes(w1), "the friends don't see the word");
  await shot(H, "2-word"); await shot(A, "2-wait");
  await hint(w1 + "s");
  ok(/can't contain/.test(await H.page.textContent(".say-err")), "a hint containing the word is refused");
  await hint("zzq");
  await A.page.waitForSelector("#guess"); await B.page.waitForSelector("#guess");
  ok(/zzq/.test(await A.page.textContent(".hints-big")), "the friends see the hint");
  await guess(A, w1.toUpperCase());
  await B.page.waitForFunction(() => document.querySelectorAll(".pchip.in").length === 1);
  ok(!(await B.page.textContent("#v-play")).includes(w1.toUpperCase()) && !(await H.page.textContent("#v-play")).includes(w1.toUpperCase()), "Ann's guess is hidden until all are in");
  await shot(A, "3-locked"); await shot(B, "3-guess");
  await guess(B, "nope");
  for (const p of [H, A, B]) await waitPub(p, "p.done.length === 1");
  const p1 = await pub(H);
  ok(p1.done[0].cost === 1 && p1.points[1] === 1 && p1.points[2] === 0, "word 1: cost 1, Ann 1 point, Bo 0");
  await A.page.waitForSelector(".grp.win");
  ok(/first hint!/.test(await B.page.textContent(".stage .wres")) && (await B.page.textContent(".stage .wres")).includes(w1), "Bo sees both guesses and the word after the reveal");
  await shot(B, "4-reveal"); await shot(H, "4-reveal");
  // word 2: nobody three times -> 4
  for (let k = 0; k < 3; k++) {
    await H.page.waitForSelector("#hint"); await hint(["zzq", "qqz", "xqz"][k]);
    await A.page.waitForSelector("#guess"); await guess(A, "no" + k);
    await B.page.waitForSelector("#guess"); await guess(B, "nah" + k);
    await waitPub(H, "p.tries.length === a + 1 || p.done.length === 2", k);
  }
  for (const p of [H, A, B]) await waitPub(p, "p.done.length === 2");
  const p2 = await pub(A);
  ok(p2.done[1].cost === 4 && p2.total === 5, "word 2: missed after 3 hints = 4, total 5 on every phone");
  ok(/missed \+1/.test(await A.page.textContent(".trail")), "the miss shows in the word list");
  await shot(A, "5-miss");
  for (const p of [H, A, B]) ok(await p.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), p.tag + ": no sideways scroll");
} catch (e) { ok(false, String(e.message).split("\n")[0]); if (out) { await shot(H, "x"); await shot(A, "x"); await shot(B, "x"); } }
try { await H.page.click("#tabs [data-tab=settings]"); await H.page.click("[data-act=netleave]"); } catch (e) { /* ignore */ }
for (const p of [H, A, B]) ok(!p.errs.length, p.tag + ": no page errors " + p.errs.slice(0, 2).join(" | "));
await b.close();
console.log(bad.length ? `\n${bad.length} FAILED` : "\nall ok"); process.exitCode = bad.length ? 1 : 0;
