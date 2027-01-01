// One Word Hints: the page. Home (online room or one phone), the lobby, the table (both modes), settings.
// The rules live in words.mjs, wordlist.mjs and game.mjs; the online room is the shared kit js/online.js,
// loaded only when someone opens a room or comes back to one.
import { game, MIN_PLAYERS, MAX_PLAYERS } from "./game.mjs";
import { hintProblem, cleanWord, wordKey, leaders, MAX_HINTS, MAX_LEN } from "./words.mjs";
import { CATEGORIES, RANDOM, COUNTS, catName } from "./wordlist.mjs";
import { backButton, panels, askHTML } from "./back.mjs";

const FX = window.FX, Profile = window.Profile;
const ONLINE_URL = "./online.js?v=e980ca45";   // node _online/tools/stamp.mjs
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
const BUILD = (document.querySelector("script[data-version]") || { dataset: {} }).dataset.version || "0";
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
const CAT_IDS = [RANDOM.id].concat(CATEGORIES.map((c) => c.id));

// ------------------------------------------------------------------ storage (always try/catch)
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
};
const SET_DEF = { players: 2, names: [], hinter: 0, cat: "random", count: 10, netName: "" };
const settings = Object.assign({}, SET_DEF, store.get("owh:settings", {}));
settings.players = clamp(settings.players, MIN_PLAYERS, MAX_PLAYERS, 2);
settings.hinter = clamp(settings.hinter, 0, settings.players - 1, 0);
if (!Array.isArray(settings.names)) settings.names = [];
if (!CAT_IDS.includes(settings.cat)) settings.cat = "random";
if (!COUNTS.includes(settings.count)) settings.count = 10;
const saveSettings = () => store.set("owh:settings", settings);

// lowest total hints per category + word count (both modes)
const bestKey = (cat, count) => cat + "|" + count;
function bestFor(cat, count) { const b = store.get("owh:best", {}); return b[bestKey(cat, count)] || null; }
function saveBest(cat, count, total) { const b = store.get("owh:best", {}), k = bestKey(cat, count); if (!b[k] || total < b[k]) { b[k] = total; store.set("owh:best", b); } }

// ------------------------------------------------------------------ state
// L = the one-phone game { s, gid }; NET = the online room (kit) and its last snapshot.
// covered = one phone, a new list is waiting behind "Pass to <hinter>" so the last hinter doesn't see it.
let L = null, tab = "play", home = "home", err = "", hidden = false, picked = [], covered = false;
const NET = { room: null, loading: null, snap: null, busy: false, joining: false, msg: "" };
const saveLocal = () => { if (L) store.set("owh:game", L); };
const netOn = () => !!(NET.snap && ["lobby", "joining", "playing", "finished"].includes(NET.snap.status));
const netPlaying = () => !!(NET.snap && (NET.snap.status === "playing" || NET.snap.status === "finished") && NET.snap.pub);

// The table as both modes see it.
function view() {
  if (netPlaying()) {
    const s = NET.snap, p = s.pub;
    return { mode: "online", p, me: s.mySeat, word: (s.mine && s.mine.word) || null, myGuess: s.mine && s.mine.guess != null ? s.mine.guess : null, code: s.code, key: "n:" + s.code };
  }
  if (L) { const p = game.publicView(L.s); return { mode: "local", p, me: p.hinter, word: game.privateView(L.s, p.hinter).word || null, myGuess: null, code: "", key: "l:" + L.gid }; }
  return null;
}

// ------------------------------------------------------------------ one phone
function startLocal() {
  const n = settings.players, seats = [];
  for (let i = 0; i < n; i++) seats.push({ kind: "human", name: (settings.names[i] || "").trim().slice(0, 12) || "Player " + (i + 1) });
  L = { s: game.setup(n, { cat: settings.cat, count: settings.count, hinter: settings.hinter, local: true }, Math.random, seats), gid: Date.now().toString(36) };
  err = ""; hidden = false; picked = []; covered = true; saveLocal(); renderPlay();
}
function quitLocal() {
  if (Profile && L && L.s.phase !== "done") { try { Profile.abandon("g"); } catch (e) { /* ignore */ } }
  L = null; store.del("owh:game"); closeSheet(); setTab("play");
}

// ------------------------------------------------------------------ online (the shared kit)
function loadNet() {
  if (NET.room) return Promise.resolve(NET.room);
  if (!NET.loading) NET.loading = import(ONLINE_URL).then((m) => {
    const r = m.createOnline({ game, gameId: "one-word-hints", botDelayMs: 800 });
    r.on("change", onSnap);
    r.on("error", (m2) => toast(typeof m2 === "string" ? m2 : (m2 && m2.message) || "Online error"));
    NET.room = r; return r;
  }).catch((e) => { NET.loading = null; throw e; });
  return NET.loading;
}
let lastTries = -1;
function onSnap(s) {
  const was = NET.snap; NET.snap = s;
  if (["none", "closed", "left"].includes(s.status)) {
    if (s.status === "closed" && Profile) { try { Profile.cancel("online"); } catch (e) { /* ignore */ } }
    if (was && was.status !== s.status && (was.status === "playing" || was.status === "lobby")) toast(s.status === "closed" ? "The room was closed." : "You left the room.");
    NET.snap = null; home = "home";
  }
  // a sound when guesses are revealed
  if (netPlaying()) { const p = s.pub, n = p.done.length * 10 + p.tries.length; if (lastTries >= 0 && n > lastTries) revealSound(p); lastTries = n; }
  if (tab === "play") renderPlay(); else if (tab === "settings") renderSettings();
}
async function netGo(kind) {
  if (NET.busy) return;
  const name = (($("#netName") || {}).value || "").trim().slice(0, 12) || (Profile && Profile.name) || "Player";
  settings.netName = name; saveSettings();
  const code = (($("#netCode") || {}).value || "").trim().toUpperCase();
  if (kind === "join" && !/^([0-9]{2}|[A-Z0-9]{4,8})$/.test(code.replace(/[^A-Z0-9]/g, ""))) { NET.msg = "Type the room code."; renderPlay(); return; }
  NET.busy = true; NET.joining = kind === "join"; NET.msg = ""; renderPlay();
  let r;
  try {
    const o = await loadNet();
    r = kind === "create"
      ? await o.createRoom({ name, seats: ["human"].concat(Array(MAX_PLAYERS - 1).fill("empty")), options: { cat: settings.cat, count: settings.count, turnTimeoutSec: 0 } })
      : !NET.joining ? { ok: false, left: true } : await o.joinRoom(code, name);   // called off while the kit was loading
  } catch (e) { r = { ok: false, message: "Online play couldn't load. Check your internet and try again." }; }
  NET.busy = NET.joining = false;
  if (!r.ok && !r.left) NET.msg = r.message || "That didn't work. Try again.";   // left = went away before the host answered
  renderPlay();
}
// "Find players" (shared kit): lists rooms waiting for players; a tap types the code and presses Join.
let findWired = false;
function wireFind() {
  if (findWired) return;
  findWired = true;
  import(ONLINE_URL).then((m) => m.findPlayers({ online: loadNet, code: "#netCode", join: '[data-act="netjoin"]', create: '[data-act="netcreate"]', after: "#netName" }))
    .catch(() => { findWired = false; });
}
async function netAct(a) {
  if (!NET.room) return;
  const r = await NET.room.act(a);
  if (!r.ok && r.message) toast(r.message);
}
const goHome = () => { if (NET.joining) netLeave(); else { home = "home"; renderPlay(); } };   // Back also calls off a join in progress
function netLeave() {
  if (NET.joining) NET.busy = NET.joining = false;   // the form can be used again at once
  if (Profile && netPlaying() && NET.snap.pub.phase !== "done") { try { Profile.abandon("online"); } catch (e) { /* ignore */ } }
  const r = NET.room; NET.snap = null; home = "home"; lastTries = -1;
  if (r) r.leave();
  closeSheet(); setTab("play");
}
function netOptions(patch) {
  const s = NET.snap; if (!s || !s.isHost) return;
  NET.room.setOptions(Object.assign({}, s.options, patch)).then((r) => { if (!r.ok) toast(r.message); });
}

// ------------------------------------------------------------------ game log (profile kit)
const LOG = { scoreName: "Hints", low: true, par: false, roundsName: "Words", note: "" };
const recorded = () => store.get("owh:rec", []);
const variantOf = (p) => `${catName(p.cat)} · ${p.count} words`;
const slotOf = (v) => (v.mode === "online" ? "online" : "g");
const modeOf = (v) => (v.mode === "online" ? "online" : "friends");
function logSync(v) {
  if (!Profile) return;
  try {
    if (!v) { Profile.settle(false); return; }
    const p = v.p;
    if (p.phase === "done") return;
    Profile.begin({ key: v.key + ":" + p.gameNo, slot: slotOf(v), mode: modeOf(v), players: p.people.length, seat: null, variant: variantOf(p), challenge: false });
  } catch (e) { /* stats never break the game */ }
}
function recordEnd(v) {
  const p = v.p, key = v.key + ":" + p.gameNo;
  const done = recorded(); if (done.includes(key)) return;
  store.set("owh:rec", done.concat([key]).slice(-40));
  store.set("owh:end", { key, prev: bestFor(p.cat, p.count) });   // the best before this game, for "New best"
  saveBest(p.cat, p.count, p.total);
  if (!Profile) return;
  const missed = p.done.filter((d) => !d.got.length).length;
  // a guesser online wins with the most points (ties share); the hinter and a 2-player team finish the list
  const won = p.guessers.length < 2 || v.me === p.hinter || v.me < 0 ? true : leaders(p.points, p.guessers).includes(v.me);
  try {
    Profile.begin({ key, slot: slotOf(v), mode: modeOf(v), players: p.people.length, seat: null, variant: variantOf(p), challenge: false });
    Profile.recordResult({ mode: modeOf(v), won, score: p.total,
      extra: { words: p.count, total: p.total, missed, players: p.people.length },
      log: { slot: slotOf(v), players: p.people.length, rounds: p.count, score: p.total, variant: variantOf(p) } });
  } catch (e) { /* ignore */ }
}

// ------------------------------------------------------------------ moves
function giveHint() {
  const v = view(); if (!v || v.mode !== "online") return;
  const inp = $("#hint"), h = cleanWord(inp ? inp.value : "");
  const why = hintProblem(h, v.word || "");
  if (why) { err = why; renderGame(true); FX && FX.play("error"); return; }
  err = ""; if (inp) inp.value = ""; netAct({ t: "hint", h }); FX && FX.play("place");
}
function lockGuess() {
  const v = view(); if (!v || v.mode !== "online") return;
  const inp = $("#guess"), g = cleanWord(inp ? inp.value : "");
  if (!wordKey(g)) { err = "Type a guess."; renderGame(true); FX && FX.play("error"); return; }
  err = ""; if (inp) inp.value = ""; netAct({ t: "guess", g }); FX && FX.play("place");
}
function markLocal(got) {
  if (!L || L.s.phase !== "hint") return;
  try { L.s = game.apply(L.s, L.s.hinter, { t: "mark", got }, Math.random); } catch (e) { toast(e.message); return; }
  picked = []; saveLocal(); revealSound(game.publicView(L.s)); renderGame();
}
function playAgain() {
  const v = view(); if (!v || v.p.phase !== "done") return;
  if (v.mode === "online") { netAct({ t: "again", g: v.p.gameNo }); return; }
  L.s = game.apply(L.s, L.s.people[0], { t: "again", g: L.s.gameNo }, Math.random);
  settings.hinter = L.s.hinter; saveSettings();
  hidden = false; picked = []; err = ""; covered = true; saveLocal(); renderGame();
}
function revealSound(p) {
  if (!FX) return;
  const lastDone = p.done.at(-1);
  if (p.phase === "done") { FX.play("ding"); setTimeout(() => FX.celebrate({ kind: "win" }), 150); }
  else if (!p.tries.length && lastDone && lastDone.got.length) FX.play("ding");
  else FX.play("cardFlip");
}

// ------------------------------------------------------------------ home
const catOptions = (cur) => CAT_IDS.map((id) => `<option value="${id}"${id === cur ? " selected" : ""}>${esc(catName(id))}</option>`).join("");
function renderHome() {
  const n = settings.players, best = bestFor(settings.cat, settings.count);
  const nm = (i) => (settings.names[i] || "").trim() || "Player " + (i + 1);
  const names = `<div class="names">${Array.from({ length: n }, (_, i) => `<input class="txt" data-name="${i}" maxlength="12" placeholder="Player ${i + 1}" value="${esc(settings.names[i] || "")}" aria-label="Name of player ${i + 1}">`).join("")}</div>`;
  $("#v-play").innerHTML = `<div class="setup">
    <div class="hero"><a class="hub" href="../" aria-label="All games"><img src="icon.svg" alt=""></a><img src="icon.svg" alt=""><h1>One Word Hints</h1></div>
    <p class="tagline">One-word hints, up to 3 a word. Fewest hints wins.</p>
    <button class="btn big warm" data-act="online">Online: your own phones<span class="sub">near or far · type hints and guesses</span></button>
    <div class="lbl-row"><span class="label">Together: one phone</span><button class="q" data-act="rules" aria-label="How to play">?</button></div>
    <div class="set-grid">
      <div class="stepper"><span>Players</span><div class="row"><button class="btn small" data-step="players" data-d="-1" aria-label="Fewer players" ${n <= MIN_PLAYERS ? "disabled" : ""}>−</button><b class="num">${n}</b><button class="btn small" data-step="players" data-d="1" aria-label="More players" ${n >= MAX_PLAYERS ? "disabled" : ""}>+</button></div></div>
      <div class="stepper"><span>Words</span><div class="row"><button class="btn small" data-step="count" data-d="-1" aria-label="Fewer words" ${settings.count <= COUNTS[0] ? "disabled" : ""}>−</button><b class="num">${settings.count}</b><button class="btn small" data-step="count" data-d="1" aria-label="More words" ${settings.count >= COUNTS.at(-1) ? "disabled" : ""}>+</button></div></div>
      <label class="selbox"><span>Category</span><select id="cat" aria-label="Category">${catOptions(settings.cat)}</select></label>
      <label class="selbox"><span>Hinter</span><select id="hinterSel" aria-label="Who gives the hints">${Array.from({ length: n }, (_, i) => `<option value="${i}"${i === settings.hinter ? " selected" : ""}>${esc(nm(i))}</option>`).join("")}</select></label>
    </div>
    ${names}
    <div class="muted small" style="text-align:center">${n === 2 ? "Together: fewest hints" : "Most points wins · hinter: fewest hints"}${best ? ` · Best ${best}` : ""}</div>
    <button class="btn big primary" data-act="local">Start<span class="sub">the hinter holds the phone, hints out loud</span></button>
    <div class="links"><button class="btn small ghost" data-act="rules">How to play</button><button class="btn small ghost pf-open" data-act="stats">${Profile ? Profile.avatarSVG(Profile.avatar, 22) : ""}My stats</button></div>
  </div>`;
}
function renderOnlineHome() {
  const s = NET.snap, nm = settings.netName || (Profile && Profile.name) || "";
  let body;
  if (s && s.status === "joining") {
    body = `<p class="muted" style="text-align:center">${s.askingHost ? "Waiting for the host to let you in…" : "Joining " + esc(s.code) + "…"}</p>
      <button class="btn" data-act="netleave">Cancel</button>`;
  } else if (s && s.status === "lobby") {
    const ppl = s.seats.map((q, i) => ({ q, i })).filter((x) => x.q.kind === "human"), n = ppl.length, o = s.options || {};
    const cat = CAT_IDS.includes(o.cat) ? o.cat : "random", count = COUNTS.includes(+o.count) ? +o.count : 10, best = bestFor(cat, count);
    const host = ppl.find((x) => x.q.isHost);
    body = `<div class="label" style="text-align:center">Room code</div><div class="net-code" id="netCodeShow">${esc(s.code)}</div>
      <p class="muted small" style="text-align:center">Friends open this page, tap Online and type the code.</p>
      <div class="lbl-row"><span class="label">In the room · ${n}</span></div>
      <div class="net-people">${ppl.map((x) => `<span class="pchip${x.i === s.mySeat ? " me" : ""}"><i style="background:var(--good)"></i><span>${esc(x.q.name)}${x.q.isHost ? " · host" : ""}</span></span>`).join("")}</div>
      ${s.isHost ? `<div class="set-grid">
        <label class="selbox"><span>Category</span><select id="netCat" aria-label="Category">${catOptions(cat)}</select></label>
        <div class="stepper"><span>Words</span><div class="row"><button class="btn small" data-act="netcount" data-d="-1" aria-label="Fewer words" ${count <= COUNTS[0] ? "disabled" : ""}>−</button><b class="num">${count}</b><button class="btn small" data-act="netcount" data-d="1" aria-label="More words" ${count >= COUNTS.at(-1) ? "disabled" : ""}>+</button></div></div>
      </div>` : `<div class="muted" style="text-align:center"><b style="color:var(--text)">${esc(catName(cat))}</b> · ${count} words</div>`}
      <div class="muted small" style="text-align:center">${host ? esc(host.q.name) + " gives the hints first" : ""}${best ? ` · Best ${best}` : ""}</div>
      ${s.isHost ? `<button class="btn big warm" data-act="netstart" ${n >= 2 ? "" : "disabled"}>Start<span class="sub">${n >= 2 ? plural(n, "player") : "waiting for 1 more"}</span></button>` : `<p class="muted" style="text-align:center">Waiting for the host to start.</p>`}
      <button class="btn small ghost" data-act="netleave">Leave</button>`;
  } else {
    body = `<p class="muted small" style="text-align:center">Everyone plays on their own phone, 2 to 8 players.</p>
      <input type="text" class="txt" id="netName" maxlength="12" placeholder="Your name" autocomplete="nickname" value="${esc(nm)}">
      <button class="btn big warm" data-act="netcreate" ${NET.busy ? "disabled" : ""}>Make a room</button>
      <div class="row"><input type="text" class="txt grow" id="netCode" maxlength="5" placeholder="Room code" autocapitalize="characters" autocomplete="off" spellcheck="false" style="text-transform:uppercase;letter-spacing:.12em">
      <button class="btn primary" data-act="netjoin" ${NET.busy ? "disabled" : ""}>Join</button></div>
      ${NET.busy ? `<p class="muted small" style="text-align:center">Connecting…</p>` : ""}
      ${NET.msg ? `<p class="bad small" style="text-align:center">${esc(NET.msg)}</p>` : ""}
      <button class="btn small ghost" data-act="home">Back</button>`;
  }
  $("#v-play").innerHTML = `<div class="setup"><div class="hero"><a class="hub" href="../" aria-label="All games"><img src="icon.svg" alt=""></a><img src="icon.svg" alt=""><h1>One Word Hints</h1></div>${body}</div>`;
  if ($("#netCode")) wireFind();
}

// ------------------------------------------------------------------ the table
const costCls = (c) => "c" + Math.min(4, c);
// " popin" the first time a word's result is drawn, so a later redraw (a tap) doesn't replay the animation.
// Not "pop": .pop is the floating pop-up style (position: fixed), which made the result cover the next word.
let popped = "";
function popFor(id) { if (popped === id) return ""; popped = id; return " popin"; }
function pipsHTML(used) {
  return `<span class="pips" aria-label="${used} of ${MAX_HINTS} hints">${Array.from({ length: MAX_HINTS }, (_, k) => `<i class="${k < used ? "on" : ""}"></i>`).join("")}</span>`;
}
// What everyone typed for one hint, right ones green.
function guessesHTML(p, t) {
  if (!t || !t.guesses) return "";
  return `<div class="groups">${p.guessers.map((i, k) => {
    const g = t.guesses[i], right = t.got.includes(i);
    return `<div class="grp${right ? " win" : ""}" style="animation-delay:${k * 60}ms"><span class="w">${g ? esc(g) : "—"}</span><span class="who">${esc(p.names[i])}</span></div>`;
  }).join("")}</div>`;
}
function wordsHTML(p) {
  const rows = p.done.map((d, k) => `<div class="tr"><span class="cost ${costCls(d.cost)}">${d.cost}</span><span class="ws"><b>${esc(d.word)}</b>${d.hints.filter(Boolean).length ? `<span class="muted">${d.hints.filter(Boolean).map(esc).join(" · ")}</span>` : ""}${p.guessers.length > 1 && d.got.length ? `<span class="good">${d.got.map((i) => esc(p.names[i])).join(", ")}</span>` : ""}${!d.got.length ? `<span class="bad">missed +1</span>` : ""}</span></div>`).reverse().join("");
  return rows || `<div class="empty">Finished words show here.</div>`;
}
function scoresHTML(p, me) {
  if (p.guessers.length < 2) return "";
  const top = p.phase === "done" ? leaders(p.points, p.guessers) : [];
  return p.guessers.map((i) => `<span class="pchip score${i === me ? " me" : ""}${top.includes(i) ? " top" : ""}"><span>${esc(p.names[i])}</span><b>${p.points[i]}</b></span>`).join("");
}
function renderGame(keepInput) {
  const v = view(); if (!v) return renderPlay();
  const p = v.p, names = p.names, coop = p.guessers.length < 2, isHinter = v.me === p.hinter, done = p.phase === "done";
  logSync(v);
  if (done) recordEnd(v);
  const used = p.hints.length, hinterName = names[p.hinter];
  const lastTry = p.tries.at(-1), lastDone = p.done.at(-1);
  const justEnded = !done && !used && lastDone;   // the word before this one, until the first hint of this one
  // ---- the stage
  let stage = "";
  const cover = v.mode === "local" && covered && !done;
  const best = bestFor(p.cat, p.count), sofar = p.total + (done ? 0 : used);
  if (done) {
    const top = leaders(p.points, p.guessers), end = store.get("owh:end", {}), prev = end && end.key === v.key + ":" + p.gameNo ? end.prev : best;
    const per = (p.total / p.count).toFixed(1).replace(/\.0$/, "");
    const vsBest = prev == null ? `<div class="muted small">First game for ${esc(catName(p.cat))}, ${p.count} words</div>`
      : p.total < prev ? `<div class="newbest">New best<span>was ${prev}</span></div>`
      : p.total === prev ? `<div class="muted small">Ties your best for ${esc(catName(p.cat))}, ${p.count} words</div>`
      : `<div class="muted small">Best for ${esc(catName(p.cat))}, ${p.count} words: ${plural(prev, "hint")}</div>`;
    stage = `<div class="result win">${plural(p.count, "word")} in ${plural(p.total, "hint")}</div>
      <div class="muted small">${per} hints a word ·${plural(p.done.filter((d) => d.cost === 1).length, "first-hint word")}</div>
      ${!coop ? `<div class="result">${top.length > 1 ? top.map((i) => esc(names[i])).join(" & ") + " tie" : esc(names[top[0]]) + " wins"} · ${plural(p.points[top[0]], "point")}</div>` : ""}
      ${vsBest}`;
  } else if (cover) {
    stage = `<button class="passer" data-act="uncover"><span class="w">Pass to ${esc(hinterName)}</span><span class="sub">Only ${esc(hinterName)} looks · tap to see the first word</span></button>`;
  } else {
    const head = v.word
      ? `<button class="secret${hidden ? " hid" : ""}" data-act="hide" aria-label="${hidden ? "Show the word" : "Hide the word"}"><span class="w">${hidden ? "Tap to show" : esc(v.word)}</span><span class="sub">${hidden ? "word hidden" : "tap to hide"}</span></button>`
      : `<div class="hints-big">${used ? p.hints.map((h, k) => `<span class="hchip" style="animation-delay:${k * 60}ms">${esc(h)}</span>`).join("") : `<span class="muted">Waiting for ${esc(hinterName)}'s hint…</span>`}</div>`;
    const typed = v.word && p.hints.some(Boolean) ? `<div class="hints-row">${p.hints.map((h) => `<span class="hchip sm">${esc(h)}</span>`).join("")}</div>` : "";
    let last = "";
    if (lastTry) last = (lastTry.guesses ? guessesHTML(p, lastTry) : "") + `<div class="hint">${p.phase === "guess" ? "" : "Nobody yet. Next hint."}</div>`;
    else if (justEnded) last = (lastDone.tries.at(-1) && lastDone.tries.at(-1).guesses ? guessesHTML(p, lastDone.tries.at(-1)) : "")
      + `<div class="wres ${lastDone.got.length ? "got" : "miss"}${popFor(v.key + p.gameNo + ":" + p.idx)}"><span class="cost ${costCls(lastDone.cost)}">${lastDone.cost}</span><b>${esc(lastDone.word)}</b><span>${lastDone.got.length ? (lastDone.cost === 1 ? "first hint!" : "in " + plural(lastDone.cost, "hint")) : "missed · +4"}</span></div>`;
    const hn = Math.min(used + (p.phase === "hint" ? 1 : 0), MAX_HINTS), lastHint = p.phase === "hint" && used + 1 >= MAX_HINTS;
    stage = `${head}<div class="row cen">${pipsHTML(used)}<span class="small ${lastHint ? "warn" : "muted"}">${lastHint ? "Last hint" : `Hint ${hn} of ${MAX_HINTS}`}</span></div>${typed}${last}`;
  }
  // ---- controls
  let say, phase;
  const input = (id, label, act, btn) => `<div class="say"><input class="txt grow" id="${id}" type="text" maxlength="${MAX_LEN}" placeholder="${label}" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="done" aria-label="${label}"><button class="btn big warm" data-act="${act}">${btn}</button></div>`;
  const nextHinter = p.people[(p.people.indexOf(p.hinter) + 1) % p.people.length];
  if (done) {
    phase = "Done";
    say = `<div class="cover"><button class="btn big warm" data-act="again">Play again<span class="sub">${esc(names[nextHinter])} hints next</span></button><button class="btn big" data-act="${v.mode === "online" ? "netleave" : "quit"}">Done</button></div>`;
  } else if (cover) {
    phase = hinterName + " hints"; say = "";
  } else if (v.mode === "local") {
    phase = "Hint " + Math.min(used + 1, MAX_HINTS) + " of " + MAX_HINTS;
    const missSub = used + 1 >= MAX_HINTS ? "+4, next word" : "another hint";
    if (coop) say = `<div class="cover"><button class="btn big" data-act="miss">Missed<span class="sub">${missSub}</span></button><button class="btn big good" data-act="got">Got it<span class="sub">on hint ${used + 1}</span></button></div>`;
    else {
      picked = picked.filter((i) => p.guessers.includes(i));
      say = `<div class="who-row pickers">${p.guessers.map((i) => `<button class="pchip pick${picked.includes(i) ? " in" : ""}" data-pick="${i}"><i></i><span>${esc(names[i])}</span></button>`).join("")}</div>
        <div class="cover"><button class="btn big" data-act="miss">Nobody<span class="sub">${missSub}</span></button><button class="btn big good" data-act="got" ${picked.length ? "" : "disabled"}>Got it<span class="sub">${picked.length ? plural(picked.length, "player") : "tap who got it"}</span></button></div>`;
    }
  } else if (isHinter) {
    if (p.phase === "hint") { phase = "Your hint"; say = input("hint", "One-word hint", "givehint", "Give"); }
    else { const wait = p.guessers.filter((i, k) => !p.locked[k]).map((i) => names[i]); phase = "Guessing"; say = `<div class="say"><div class="wait"><span>Waiting for ${esc(wait.slice(0, 3).join(", "))}${wait.length > 3 ? " +" + (wait.length - 3) : ""}</span></div></div>`; }
  } else if (!p.guessers.includes(v.me)) {
    phase = "Watching"; say = `<div class="say"><div class="wait">Watching this room</div></div>`;
  } else if (p.phase === "hint") {
    phase = hinterName + " is thinking"; say = `<div class="say"><div class="wait">Waiting for a hint…</div></div>`;
  } else if (v.myGuess != null || p.locked[p.guessers.indexOf(v.me)]) {
    const wait = p.guessers.filter((i, k) => !p.locked[k] && i !== v.me).map((i) => names[i]);
    phase = "Locked in"; say = `<div class="say"><div class="wait"><span>You said <b>${esc(v.myGuess || "…")}</b>${wait.length ? ` · waiting for ${esc(wait.slice(0, 3).join(", "))}${wait.length > 3 ? " +" + (wait.length - 3) : ""}` : ""}</span></div></div>`;
  } else { phase = "Your guess"; say = input("guess", "Your guess", "lockguess", "Guess"); }
  // ---- who has guessed (online, while guessing)
  const who = v.mode === "online" && p.phase === "guess" && p.guessers.length > 1 ? p.guessers.map((i, k) => `<span class="pchip${p.locked[k] ? " in" : ""}${i === v.me ? " me" : ""}"><i></i><span>${esc(names[i])}</span></span>`).join("") : "";
  // keep what someone is typing across a redraw
  const old = $("#hint") || $("#guess"), keep = old ? { id: old.id, v: old.value, f: document.activeElement === old } : null;
  $("#v-play").innerHTML = `<div class="game">
    <div class="topbar"><a class="hub" href="../" aria-label="All games"><img src="icon.svg" alt=""></a><span class="rnd">Word<b>${Math.min(p.idx + 1, p.count)}</b>/${p.count}</span><span class="phase">${esc(phase)}</span>${v.code ? `<span class="code-tag">${esc(v.code)}</span>` : ""}<span class="need${!done && best != null && sofar > best ? " over" : ""}" title="Hints used so far${best != null ? ", your best " + best : ""}">${plural(sofar, "hint")}${!done && best != null ? `<i>/${best}</i>` : ""}</span><button class="q" data-act="rules" aria-label="How to play">?</button></div>
    <div class="stage" aria-live="polite">${stage}</div>
    ${who ? `<div class="who-row${p.guessers.length > 4 ? " many" : ""}">${who}</div>` : ""}
    ${say}
    <div class="say-err" role="alert">${esc(err)}</div>
    <div class="trail-wrap"><div class="row"><span class="label grow">Words</span><span class="muted small">${esc(catName(p.cat))} · ${esc(hinterName)} hints</span></div>${scoresHTML(p, v.me) ? `<div class="who-row scores">${scoresHTML(p, v.me)}</div>` : ""}<div class="trail">${wordsHTML(p)}</div></div>
  </div>`;
  const inp = $("#hint") || $("#guess");
  if (inp && keep && keep.id === inp.id && (keepInput || keep.v)) { inp.value = keep.v; if (keep.f) inp.focus(); }
}
function renderPlay() {
  if (netPlaying() || L) { if (netPlaying()) home = "home"; return renderGame(); }
  logSync(null);
  if (home === "online" || netOn()) renderOnlineHome(); else renderHome();
}

// ------------------------------------------------------------------ settings
function renderSettings() {
  const inGame = netPlaying() || netOn() || L;
  $("#v-settings").innerHTML = `<div class="page settings">
    <span class="label">Sound and motion</span><div id="fxset"></div>
    <span class="label">More</span>
    <div class="row wrap"><button class="btn small" data-act="rules">How to play</button><button class="btn small pf-open" data-act="stats">${Profile ? Profile.avatarSVG(Profile.avatar, 22) : ""}My stats</button><a class="btn small" href="../">All games</a></div>
    ${netOn() ? `<button class="btn danger" data-act="netleave">Leave the room</button>` : inGame ? `<button class="btn danger" data-act="quit">Quit this game</button>` : ""}
    <span class="muted small">Build ${esc(BUILD)}</span>
  </div>`;
  if (FX && FX.renderSettings) FX.renderSettings($("#fxset"));
}

// ------------------------------------------------------------------ sheets, toast
function openSheet(html) {
  closeSheet();
  const b = document.createElement("div"); b.className = "sheet-back"; b.innerHTML = `<div class="bsheet" role="dialog" aria-modal="true">${html}</div>`;
  b.addEventListener("click", (e) => { if (e.target === b) closeSheet(); });
  document.body.appendChild(b);
}
function closeSheet() { const b = $(".sheet-back"); if (b) b.remove(); }
let toastT = null;
function toast(msg) { let t = $(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); } t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 3200); }

function openRules() {
  openSheet(`<div class="row"><h3 class="grow">How to play</h3><button class="btn small" data-act="close">Close</button></div>
    <p>One player is the hinter and sees a list of secret words, one at a time. For each word they give a one-word hint, and the others guess.</p>
    <h4>Each word</h4><ul><li>Right: next word. The word cost the hints given (1 to 3).</li><li>Wrong: another hint, up to 3.</li><li>Still wrong after the 3rd hint: it costs 4 (a 1-hint penalty) and you move on.</li></ul>
    <h4>Scoring</h4><p><b>2 players:</b> a team. Use as few hints as you can.</p><p><b>3 or more:</b> everyone else guesses at once. Everyone who is right gets a point. Most points wins. The hinter tries to use as few hints as they can. The next player hints in the next game.</p>
    <h4>Hints and guesses</h4><ul><li>A hint is one word, and can't be or contain the secret word.</li><li>Capitals, spaces, punctuation and simple plurals (cat, cats) don't matter.</li></ul>
    <h4>Two ways to play</h4><p><b>One phone:</b> the hinter holds it and says hints out loud; tap the word to hide it. Tap who got it, or Nobody. <b>Online:</b> one player makes a room, friends join with its code. Hints and guesses are typed; all guesses show at once.</p>`);
}

// ------------------------------------------------------------------ tabs + events
function setTab(t) {
  tab = t;
  document.querySelectorAll("#tabs [data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.id === "v-" + t));
  if (t === "play") renderPlay(); else renderSettings();
}
function stepCount(cur, d) { const k = COUNTS.indexOf(cur); return COUNTS[clamp((k < 0 ? 1 : k) + d, 0, COUNTS.length - 1, 1)]; }
document.addEventListener("click", (e) => {
  const tb = e.target.closest("#tabs [data-tab]"); if (tb) { setTab(tb.dataset.tab); return; }
  const st = e.target.closest("[data-step]");
  if (st && !st.disabled) {
    const d = +st.dataset.d;
    if (st.dataset.step === "players") { settings.players = clamp(settings.players + d, MIN_PLAYERS, MAX_PLAYERS, 2); settings.hinter = Math.min(settings.hinter, settings.players - 1); }
    else settings.count = stepCount(settings.count, d);
    saveSettings(); renderHome(); return;
  }
  const pk = e.target.closest("[data-pick]");
  if (pk) { const i = +pk.dataset.pick; picked = picked.includes(i) ? picked.filter((x) => x !== i) : picked.concat([i]); FX && FX.play("tick"); renderGame(); return; }
  const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
  const a = b.dataset.act;
  if (a === "rules") openRules();
  else if (a === "close") closeSheet();
  else if (a === "stats") Profile && Profile.openPanel();
  else if (a === "online") { home = "online"; NET.msg = ""; renderPlay(); }
  else if (a === "home") goHome();
  else if (a === "local") startLocal();
  else if (a === "netcreate") netGo("create");
  else if (a === "netjoin") netGo("join");
  else if (a === "netleave") netLeave();
  else if (a === "netstart") { NET.room.start().then((r) => { if (!r.ok) toast(r.message); }); }
  else if (a === "netcount") { const o = NET.snap.options || {}; netOptions({ count: stepCount(COUNTS.includes(+o.count) ? +o.count : 10, +b.dataset.d) }); }
  else if (a === "hide") { hidden = !hidden; renderGame(); }
  else if (a === "uncover") { covered = false; FX && FX.play("cardFlip"); renderGame(); }
  else if (a === "got") markLocal(game.publicView(L.s).guessers.length < 2 ? game.publicView(L.s).guessers : picked.slice());
  else if (a === "miss") markLocal([]);
  else if (a === "givehint") giveHint();
  else if (a === "lockguess") lockGuess();
  else if (a === "again") playAgain();
  else if (a === "quit") quitLocal();
});
document.addEventListener("change", (e) => {
  if (e.target.id === "cat") { settings.cat = CAT_IDS.includes(e.target.value) ? e.target.value : "random"; saveSettings(); renderHome(); }
  else if (e.target.id === "hinterSel") { settings.hinter = clamp(e.target.value, 0, settings.players - 1, 0); saveSettings(); }
  else if (e.target.id === "netCat") { settings.cat = e.target.value; saveSettings(); netOptions({ cat: e.target.value }); }
});
document.addEventListener("input", (e) => {
  const n = e.target.closest("[data-name]");
  if (n) {
    settings.names[+n.dataset.name] = n.value.slice(0, 12); saveSettings();
    const o = $(`#hinterSel option[value="${n.dataset.name}"]`); if (o) o.textContent = n.value.trim() || "Player " + (+n.dataset.name + 1);
    return;
  }
  if ((e.target.id === "hint" || e.target.id === "guess") && err) { err = ""; const el = $(".say-err"); if (el) el.textContent = ""; }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSheet();
  if (e.key === "Enter" && e.target.id === "hint") { e.preventDefault(); giveHint(); }
  if (e.key === "Enter" && e.target.id === "guess") { e.preventDefault(); lockGuess(); }
  if (e.key === "Enter" && e.target.id === "netCode") { e.preventDefault(); netGo("join"); }
});

// ------------------------------------------------------------------ the phone's Back button
function askLeave() {
  if (NET.joining) netLeave();                       // Back while joining: call it off
  else if (netOn()) openSheet(askHTML("Leave the room?", "Leave", "netleave"));
  else if (L.s.phase === "done") quitLocal();
  else openSheet(askHTML("Quit this game?", "Quit", "quit"));
}
function wireBack() {
  backButton([
    ...panels({ Profile, closeSheet, tab: () => tab, setTab }),
    [() => L || netOn(), askLeave],
    [() => !L && !netOn() && home !== "home", goHome],
  ]);
}

// ------------------------------------------------------------------ boot
function boot() {
  if (FX) FX.init({ game: "one-word-hints", accent: "#f0b354" });
  if (Profile) {
    Profile.init({
      game: "one-word-hints", log: LOG, elo: false, draws: false,
      modes: { friends: { name: "One phone" }, online: { name: "Online" } },
      achievements: [
        { id: "first", title: "First list", desc: "Finish a game", test: (c) => c.stats.games >= 1 },
        { id: "sharp", title: "Sharp", desc: "10+ words at 1.5 hints a word or fewer", test: (c) => !!c.last && c.last.extra.words >= 10 && c.last.extra.total <= c.last.extra.words * 1.5 },
        { id: "clean", title: "No misses", desc: "10+ words without a miss", test: (c) => !!c.last && c.last.extra.words >= 10 && c.last.extra.missed === 0 },
      ],
    });
  }
  const saved = store.get("owh:game", null);
  if (saved && saved.s && saved.s.v === 1 && Array.isArray(saved.s.words)) L = saved; else store.del("owh:game");
  if (Profile) { try { Profile.settle(!!L, "g"); } catch (e) { /* ignore */ } }
  setTab("play"); wireBack();
  // back into the room after a reload (loads the kit only if this browser was in one)
  try { if (localStorage.getItem("online.one-word-hints")) loadNet().then((o) => o.resume()).catch(() => {}); } catch (e) { /* no storage */ }
  if (window.PWA) PWA.safeToReload = () => !netOn() && !$(".sheet-back") && (!L || L.s.phase === "done") && !(document.activeElement && document.activeElement.closest && document.activeElement.closest("input"));
  window.OneWordHints = { get L() { return L; }, get snap() { return NET.snap; }, settings };
}
boot();
