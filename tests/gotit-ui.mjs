// The "Got it" glitch (Tim 12-16): right after Got it / Missed, the finished-word chip must sit inside the
// stage and never cover the next word, the hint dots or the buttons. One phone, 2 players and 4 players,
// at 393 px portrait (WebKit), 852x393 landscape (WebKit) and 1280 laptop (Chromium).
// node tests/gotit-ui.mjs <url> [outDir]
import { createRequire } from "node:module"; import path from "node:path"; import os from "node:os"; import fs from "node:fs";
const require = createRequire(import.meta.url);
const pw = require(path.join(os.homedir(), ".claude/tools/node_modules/playwright"));
const url = process.argv[2] || "http://127.0.0.1:8131/", out = process.argv[3] || null;
if (out) fs.mkdirSync(out, { recursive: true });
const bad = [], ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad.push(t); };

// Measured in the page: where the chip is, and what it overlaps.
const measure = () => {
  const r = (e) => e && e.getBoundingClientRect();
  const hit = (a, b) => a && b && a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const chip = document.querySelector(".wres"), stage = document.querySelector(".stage");
  if (!chip) return { none: true };
  const c = r(chip), s = r(stage), cs = getComputedStyle(chip);
  const others = { word: ".secret", dots: ".stage .pips", got: "[data-act=got]", miss: "[data-act=miss]", topbar: ".topbar", pickers: ".pickers", trail: ".trail-wrap" };
  const covers = Object.entries(others).filter(([, sel]) => [...document.querySelectorAll(sel)].some((e) => e !== chip && !chip.contains(e) && hit(c, r(e)))).map(([k]) => k);
  // inside the stage's visible area, by the laid-out box (the pop-in animation briefly scales it to 112%)
  const st = chip.offsetTop - stage.scrollTop, sl = chip.offsetLeft;
  const inside = chip.offsetParent === stage && st >= 0 && st + chip.offsetHeight <= stage.clientHeight + 1 && sl >= 0 && sl + chip.offsetWidth <= stage.clientWidth + 1;
  return { position: cs.position, z: cs.zIndex, inside, covers, rect: [c.left, c.top, c.width, c.height].map(Math.round) };
};

async function run(tag, engine, ctxOpt) {
  const b = await pw[engine].launch(), ctx = await b.newContext({ ...ctxOpt, serviceWorkers: "block" }), page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  const shot = (n) => (out ? page.screenshot({ path: path.join(out, `gotit-${tag}-${n}.png`) }) : null);
  const check = async (label) => {
    const m = await page.evaluate(measure);
    ok(!m.none, `${tag} ${label}: the finished word shows`);
    if (m.none) return;
    ok(m.position !== "fixed" && m.position !== "absolute", `${tag} ${label}: the chip stays in the stage's flow (position ${m.position}, z ${m.z})`);
    ok(m.inside, `${tag} ${label}: the chip is inside the stage ${JSON.stringify(m.rect)}`);
    ok(!m.covers.length, `${tag} ${label}: the chip covers nothing${m.covers.length ? " (covers " + m.covers.join(", ") + ")" : ""}`);
  };
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  try {
    await page.goto(url); await page.waitForFunction(() => window.OneWordHints);
    await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForFunction(() => window.OneWordHints);
    // 2 players
    await page.fill('[data-name="0"]', "Ana"); await page.fill('[data-name="1"]', "Ben");
    await page.selectOption("#cat", "marvel");
    await page.click("[data-act=local]"); await page.click(".passer");
    await page.click("[data-act=got]");
    await shot("2p-a-instant"); await check("2 players, right after Got it");
    await page.waitForTimeout(150); await shot("2p-b-150ms"); await check("2 players, mid-animation");
    await page.waitForTimeout(600); await shot("2p-c-done"); await check("2 players, settled");
    await page.click("[data-act=miss]"); await page.click("[data-act=miss]"); await page.click("[data-act=miss]");
    await shot("2p-d-missed"); await check("2 players, after a miss");
    ok(await fits(), `${tag} 2 players: no sideways scroll`);
    // 4 players
    await page.click("#tabs [data-tab=settings]"); await page.click("#v-settings [data-act=quit]");
    for (let k = 0; k < 2; k++) await page.click("[data-step=players][data-d='1']");
    for (const [i, n] of ["Hal", "Annabelle", "Bobby", "Cyrus"].entries()) await page.fill(`[data-name="${i}"]`, n);
    await page.selectOption("#hinterSel", "0"); await page.selectOption("#cat", "christmas");
    await page.click("[data-act=local]"); await page.click(".passer");
    await page.click("[data-pick='1']"); await page.click("[data-pick='3']"); await page.click("[data-act=got]");
    await shot("4p-a-instant"); await check("4 players, right after Got it");
    await page.waitForTimeout(700); await shot("4p-b-settled"); await check("4 players, settled");
    ok(await fits(), `${tag} 4 players: no sideways scroll`);
  } catch (e) { ok(false, `${tag}: ${String(e.message).split("\n")[0]}`); await shot("x-fail"); }
  ok(!errs.length, `${tag}: no page errors ${errs.slice(0, 2).join(" | ")}`);
  await b.close();
}
await run("393", "webkit", { ...pw.devices["iPhone 15"], viewport: { width: 393, height: 659 } });
await run("land", "webkit", { ...pw.devices["iPhone 15 landscape"], viewport: { width: 852, height: 393 } });
await run("1280", "chromium", { viewport: { width: 1280, height: 800 } });
console.log(bad.length ? `\n${bad.length} FAILED` : "\nall ok"); process.exitCode = bad.length ? 1 : 0;
