const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_MAX_Q = 20;
const YT_MAX_REQ = 10;
const YT_REQ_PER = 3;
const YT_BEAT = 4000;
const YT_POLL = 500;
const YT_GUARD = 2000;
const YT_DRIFT = 2.5;
const YT_JUMP = 2;
const YT_PERMS = ["host", "grants", "all"];
const YT_NOTES = {
  punished: "ytNotePun",
  bad: "ytNoteBad",
  dup: "ytNoteDup",
  full: "ytNoteFull",
  req: "ytNoteReq",
  ok: "ytNoteOk",
  denied: "ytNoteDenied",
  approved: "ytNoteApproved",
  skip: "ytNoteSkip",
  end: "ytNoteEnd",
  playErr: "ytPlayErr",
  apiFail: "ytApiFail"
};

let ytState = ytBlank();
let ytRecvAt = 0;
let ytDesync = false;
let ytArmed = false;
let ytGuardUntil = 0;
let ytLast = null;
let ytPlayer = null;
let ytReady = false;
let ytLoaded = "";
let ytCreating = false;
let ytApiState = 0;
let ytApiWait = [];
let ytTimer = null;
let ytBeat = null;
let ytSeq = 0;
let ytNoteTimer = null;
let ytStatusTimer = null;
let ytPaneEl = null;

function ytBlank() {
  return { on: false, v: "", ti: "", live: false, playing: false, t: 0, q: [], r: [], perm: "host", can: false };
}

function ytCan() {
  return hosting || ytState.can === true;
}

function ytNowT() {
  const adv = ytState.playing && !ytState.live ? (Date.now() - ytRecvAt) / 1000 : 0;
  return Math.max(0, ytState.t + adv);
}

function ytParse(text) {
  const s = String(text || "").trim().slice(0, 200);
  if (YT_ID.test(s)) return { v: s };
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
  } catch (e) {
    return null;
  }
  const h = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  let id = "";
  if (h === "youtu.be") {
    id = parts[0] || "";
  } else if (h === "youtube.com" || h === "youtube-nocookie.com") {
    if (u.pathname === "/watch") {
      id = u.searchParams.get("v") || "";
    } else if (["live", "shorts", "embed", "v"].includes(parts[0])) {
      id = parts[1] || "";
    }
  } else {
    return null;
  }
  return YT_ID.test(id) ? { v: id } : null;
}

async function ytMeta(v) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 4000);
  try {
    const url = "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + v);
    const res = await fetch(url, { signal: ctl.signal, cache: "no-store" });
    if (res.status === 401 || res.status === 404) return { bad: true };
    if (!res.ok) return { title: "" };
    const j = await res.json();
    return { title: String((j && j.title) || "").slice(0, 100) };
  } catch (e) {
    return { title: "" };
  } finally {
    clearTimeout(timer);
  }
}

function ytIsCtl(v) {
  if (!v || punHas(v, "noYt")) return false;
  return ytState.perm === "all" || (ytState.perm === "grants" && v.canShare === true);
}

function ytSlim(x) {
  return { i: x.i, v: x.v, ti: x.ti, by: x.by };
}

function ytPack(v, id) {
  const can = ytIsCtl(v);
  return {
    on: ytState.on,
    v: ytState.v,
    ti: ytState.ti,
    live: ytState.live,
    p: ytState.playing,
    t: Math.round(ytNowT() * 10) / 10,
    q: ytState.q.map(ytSlim),
    r: ytState.r.filter((x) => can || x.f === id).map(ytSlim),
    pm: ytState.perm,
    can
  };
}

function ytBroadcast() {
  viewers.forEach((v, id) => {
    if (!v.conn.open) return;
    v.ytCan = ytIsCtl(v);
    v.conn.send({ yt: ytPack(v, id) });
  });
  ytRender();
}

function ytSendTo(conn) {
  const v = viewers.get(conn.peer);
  if (!v || !conn.open) return;
  v.ytCan = ytIsCtl(v);
  conn.send({ yt: ytPack(v, conn.peer) });
}

function ytSyncPerms() {
  if (!hosting) return;
  viewers.forEach((v, id) => {
    if (!v.conn.open) return;
    const can = ytIsCtl(v);
    if (v.ytCan === can) return;
    v.ytCan = can;
    v.conn.send({ yt: ytPack(v, id) });
  });
}

function ytNoteTo(id, key) {
  if (!id) return ytLocalNote(key);
  const v = viewers.get(id);
  if (v && v.conn.open) v.conn.send({ ytNote: key });
}

function ytNoteAll(key) {
  viewers.forEach((v) => {
    if (v.conn.open) v.conn.send({ ytNote: key });
  });
  ytLocalNote(key);
}

function ytCommit(playback) {
  ytApply(playback);
  ytBroadcast();
}

function ytPlay(item) {
  ytState.on = true;
  ytState.v = item.v;
  ytState.ti = item.ti || "";
  ytState.live = false;
  ytState.playing = true;
  ytState.t = 0;
  ytRecvAt = Date.now();
  ytDesync = false;
  ytLoaded = "";
  ytCommit(true);
}

function ytEnqueue(item) {
  if (!ytState.on) {
    ytPlay(item);
    return true;
  }
  if (ytState.q.length >= YT_MAX_Q) return false;
  ytState.q.push(item);
  ytBroadcast();
  return true;
}

function ytNext() {
  const it = ytState.q.shift();
  if (it) {
    ytPlay(it);
  } else {
    ytStop();
  }
}

function ytStop() {
  const perm = ytState.perm;
  ytState = ytBlank();
  ytState.perm = perm;
  ytCommit(false);
}

function ytDupe(v) {
  return ytState.q.some((x) => x.v === v) || ytState.r.some((x) => x.v === v) || (ytState.on && ytState.v === v);
}

async function ytHostAdd(v, now, by, fromId) {
  const ctl = !fromId || ytIsCtl(viewers.get(fromId));
  if (ytDupe(v) && !(ctl && now)) return ytNoteTo(fromId, "dup");
  if (!ctl) {
    const own = ytState.r.filter((x) => x.f === fromId).length;
    if (ytState.r.length >= YT_MAX_REQ || own >= YT_REQ_PER) return ytNoteTo(fromId, "full");
  }
  const m = await ytMeta(v);
  if (!hosting) return;
  if (fromId && !viewers.has(fromId)) return;
  if (m.bad) return ytNoteTo(fromId, "bad");
  const item = { i: ++ytSeq, v, ti: m.title || "", by: String(by || "").slice(0, 24) };
  const stillCtl = !fromId || ytIsCtl(viewers.get(fromId));
  if (stillCtl) {
    if (now) {
      ytPlay(item);
      return;
    }
    if (ytEnqueue(item)) return ytNoteTo(fromId, "ok");
    return ytNoteTo(fromId, "full");
  }
  if (ytState.r.length >= YT_MAX_REQ) return ytNoteTo(fromId, "full");
  item.f = fromId;
  ytState.r.push(item);
  ytNoteTo(fromId, "req");
  ytBroadcast();
}

function ytDecide(i, ok) {
  const k = ytState.r.findIndex((x) => x.i === i);
  if (k < 0) return;
  const it = ytState.r.splice(k, 1)[0];
  const f = it.f;
  delete it.f;
  if (!ok) {
    ytNoteTo(f, "denied");
    ytBroadcast();
    return;
  }
  if (!ytEnqueue(it)) ytBroadcast();
  ytNoteTo(f, "approved");
}

function ytHostCtl(c) {
  const a = String(c.a || "");
  const t = Number(c.t);
  const okT = Number.isFinite(t) && t >= 0 && t < 86400;
  if (a === "play" || a === "pause") {
    if (!ytState.on) return;
    const cur = ytNowT();
    ytState.t = okT && !ytState.live ? t : cur;
    ytState.playing = a === "play";
    ytRecvAt = Date.now();
    ytCommit(true);
  } else if (a === "seek") {
    if (!ytState.on || ytState.live || !okT) return;
    ytState.t = t;
    ytRecvAt = Date.now();
    ytCommit(true);
  } else if (a === "next") {
    if (ytState.on) ytNext();
  } else if (a === "stop") {
    if (ytState.on) ytStop();
  } else if (a === "now") {
    const k = ytState.q.findIndex((x) => x.i === Number(c.i));
    if (k < 0) return;
    ytPlay(ytState.q.splice(k, 1)[0]);
  } else if (a === "rm") {
    const n = ytState.q.length;
    ytState.q = ytState.q.filter((x) => x.i !== Number(c.i));
    if (ytState.q.length !== n) ytBroadcast();
  }
}

function ytHostMsg(id, v, d) {
  if (d.ytAdd && typeof d.ytAdd === "object") {
    if (punHas(v, "noYt")) {
  ytNoteTo(id, "punished");
  return true;
}
    const now = Date.now();
    if (now - (v.lastYt || 0) < 800) return true;
    v.lastYt = now;
    const p = ytParse(d.ytAdd.v);
    if (p) ytHostAdd(p.v, d.ytAdd.now === true, v.nick, id);
    return true;
  }
  if (d.ytDec && typeof d.ytDec === "object") {
    if (ytIsCtl(v)) ytDecide(Number(d.ytDec.i), d.ytDec.ok === true);
    return true;
  }
  if (d.ytCtl && typeof d.ytCtl === "object") {
    if (ytIsCtl(v)) {
      ytHostCtl(d.ytCtl);
    } else {
      ytSendTo(v.conn);
    }
    return true;
  }
  return false;
}

function ytDropViewer(id) {
  const n = ytState.r.length;
  ytState.r = ytState.r.filter((x) => x.f !== id);
  if (ytState.r.length !== n) ytBroadcast();
}

function ytSendBeat() {
  if (!hosting || !ytState.on) return;
  const m = { ytT: { v: ytState.v, t: Math.round(ytNowT() * 10) / 10, p: ytState.playing } };
  viewers.forEach((v) => {
    if (v.conn.open) v.conn.send(m);
  });
}

function ytSetPerm(val) {
  if (!hosting || !YT_PERMS.includes(val)) return;
  ytState.perm = val;
  ytBroadcast();
}

function ytBecameHost() {
  $("ytPermSel").value = ytState.perm;
  if (!ytState.on) {
    ytRender();
    return;
  }
  ytState.t = ytNowT();
  ytRecvAt = Date.now();
  ytState.r = [];
  ytDesync = false;
  ytApply(true);
}

function ytClean(o) {
  const slim = (a) => (Array.isArray(a) ? a : [])
    .slice(0, YT_MAX_Q)
    .filter((x) => x && typeof x.v === "string" && YT_ID.test(x.v))
    .map((x) => ({
      i: Number(x.i) || 0,
      v: x.v,
      ti: String(x.ti || "").slice(0, 100),
      by: String(x.by || "").slice(0, 24)
    }));
  const t = Number(o.t);
  const on = o.on === true && typeof o.v === "string" && YT_ID.test(o.v);
  return {
    on,
    v: on ? o.v : "",
    ti: on ? String(o.ti || "").slice(0, 100) : "",
    live: on && o.live === true,
    playing: on && o.p === true,
    t: Number.isFinite(t) && t >= 0 && t < 86400 ? t : 0,
    q: slim(o.q),
    r: slim(o.r),
    perm: YT_PERMS.includes(o.pm) ? o.pm : "host",
    can: o.can === true
  };
}

function ytAdopt(o) {
  const prev = ytState;
  const next = ytClean(o);
  ytState = next;
  ytRecvAt = Date.now();
  if (next.on !== prev.on || next.v !== prev.v) ytDesync = false;
  ytApply(true);
}

function ytBeatIn(o) {
  if (!ytState.on || o.v !== ytState.v) return;
  const t = Number(o.t);
  if (Number.isFinite(t) && t >= 0 && t < 86400) ytState.t = t;
  ytState.playing = o.p === true;
  ytRecvAt = Date.now();
  ytReconcile(false);
}

function ytViewerMsg(d) {
  if (d.yt && typeof d.yt === "object") {
    ytAdopt(d.yt);
    return true;
  }
  if (d.ytT && typeof d.ytT === "object") {
    ytBeatIn(d.ytT);
    return true;
  }
  if (typeof d.ytNote === "string") {
    ytLocalNote(d.ytNote);
    return true;
  }
  return false;
}

function ytLoadApi(cb) {
  if (window.YT && window.YT.Player) return cb();
  ytApiWait.push(cb);
  if (ytApiState) return;
  ytApiState = 1;
  window.onYouTubeIframeAPIReady = () => {
    ytApiState = 2;
    const w = ytApiWait;
    ytApiWait = [];
    w.forEach((f) => f());
  };
  const s = document.createElement("script");
  s.src = "https://www.youtube.com/iframe_api";
  s.onerror = () => {
    ytApiState = 0;
    ytApiWait = [];
    ytCreating = false;
    ytLocalNote("apiFail");
  };
  document.head.appendChild(s);
}

function ytPane() {
  if (ytPaneEl) return ytPaneEl;
  const p = document.createElement("div");
  p.className = "ytpane";
  p.hidden = true;
  const frame = document.createElement("div");
  frame.className = "ytframe";
  const sync = document.createElement("div");
  sync.className = "ytsync";
  sync.hidden = true;
  const txt = document.createElement("span");
  setT(txt, "ytOff");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "primary";
  setT(btn, "ytSync");
  btn.addEventListener("click", ytSyncNow);
  sync.append(txt, btn);
  const note = document.createElement("div");
  note.className = "ytnote";
  note.hidden = true;
  p.append(frame, sync, note);
  ytPaneEl = p;
  return p;
}

function ytMount() {
  const p = ytPane();
  const stage = hosting ? $("hostStage") : $("viewStage");
  if (p.parentElement !== stage) {
    if (ytPlayer) ytKill();
    stage.appendChild(p);
  }
  ytPlaceCard();
}

function ytPlaceCard() {
  const bar = (hosting ? hostView : viewerView).querySelector(".bar");
  const card = $("ytCard");
  if (bar && card.previousElementSibling !== bar) bar.after(card);
}

function ytLayout() {
  [$("hostStage"), $("viewStage")].forEach((st) => {
    const mine = !!(ytPaneEl && ytState.on && ytPaneEl.parentElement === st);
    st.classList.toggle("withyt", mine);
    st.classList.toggle("notiles", mine && tiles.size === 0);
  });
}

function ytKill() {
  if (ytPlayer) {
    try { ytPlayer.destroy(); } catch (e) {}
  }
  ytPlayer = null;
  ytReady = false;
  ytLoaded = "";
  ytLast = null;
  ytArmed = false;
  ytCreating = false;
  if (ytPaneEl) ytPaneEl.querySelector(".ytframe").innerHTML = "";
}

function ytGuard() {
  ytGuardUntil = Date.now() + YT_GUARD;
  ytLast = null;
}

function ytCreate() {
  if (ytPlayer || ytCreating) return;
  ytCreating = true;
  ytLoadApi(() => {
    ytCreating = false;
    if (!ytState.on || ytPlayer) return;
    ytMount();
    const f = document.createElement("iframe");
    f.title = "YouTube";
    f.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    f.setAttribute("allow", "autoplay; encrypted-media; fullscreen; picture-in-picture");
    f.setAttribute("allowfullscreen", "");
    let src = "https://www.youtube-nocookie.com/embed/" + ytState.v + "?enablejsapi=1&playsinline=1&rel=0&autoplay=0";
    if (location.protocol === "https:" || location.protocol === "http:") src += "&origin=" + encodeURIComponent(location.origin);
    f.src = src;
    ytPaneEl.querySelector(".ytframe").appendChild(f);
    ytPlayer = new window.YT.Player(f, { events: { onReady: ytOnReady, onError: ytOnError } });
  });
}

function ytOnReady() {
  ytReady = true;
  if (ytState.on) ytLoadCurrent();
}

function ytOnError(ev) {
  const code = ev && ev.data;
  if (code) {
    setTimeout(() => {
      const n = ytPaneEl && ytPaneEl.querySelector(".ytnote");
      if (n && !n.hidden) n.textContent += " (" + code + ")";
    }, 80);
  }
  if (hosting) {
    ytNoteAll(ytState.q.length ? "skip" : "end");
    ytNext();
  } else {
    ytLocalNote("playErr");
  }
}

function ytLoadCurrent() {
  if (!ytPlayer || !ytReady || !ytState.on) return;
  const at = ytState.live ? 0 : ytNowT();
  ytGuard();
  ytLoaded = ytState.v;
  ytArmed = ytState.playing;
  const arg = { videoId: ytState.v };
  if (at >= 1) arg.startSeconds = Math.floor(at);
  try {
    if (ytState.playing) {
      ytPlayer.loadVideoById(arg);
    } else {
      ytPlayer.cueVideoById(arg);
    }
  } catch (e) {}
}

function ytReconcile(force) {
  if (!ytPlayer || !ytReady || !ytState.on || ytLoaded !== ytState.v) return;
  if (ytDesync && !force) return;
  let ps;
  let cur;
  try {
    ps = ytPlayer.getPlayerState();
    cur = ytPlayer.getCurrentTime();
  } catch (e) {
    return;
  }
  if (ytState.playing && ps !== 1 && ps !== 3) {
    ytGuard();
    ytPlayer.playVideo();
  } else if (!ytState.playing && (ps === 1 || ps === 3)) {
    ytGuard();
    ytPlayer.pauseVideo();
  }
  if (!ytState.live) {
    const target = ytNowT();
    if (Math.abs(cur - target) > (force ? 1 : YT_DRIFT)) {
      ytGuard();
      ytPlayer.seekTo(target, true);
    }
  }
}

function ytApply(playback) {
  if (!ytState.on) {
    clearInterval(ytTimer);
    ytTimer = null;
    clearInterval(ytBeat);
    ytBeat = null;
    ytKill();
    if (ytPaneEl) ytPaneEl.hidden = true;
    ytLayout();
    ytRender();
    return;
  }
  ytMount();
  ytPane().hidden = false;
  if (!ytTimer) ytTimer = setInterval(ytTick, YT_POLL);
  if (hosting && !ytBeat) ytBeat = setInterval(ytSendBeat, YT_BEAT);
  if (!hosting && ytBeat) {
    clearInterval(ytBeat);
    ytBeat = null;
  }
  ytLayout();
  if (!ytPlayer) {
    ytCreate();
  } else if (ytReady) {
    if (ytLoaded !== ytState.v) {
      ytLoadCurrent();
    } else if (playback) {
      ytReconcile(hosting);
    }
  }
  ytRender();
}

function ytVideoData() {
  try {
    return ytPlayer.getVideoData();
  } catch (e) {
    return null;
  }
}

function ytTick() {
  if (!ytPlayer || !ytReady || !ytState.on || ytLoaded !== ytState.v) return;
  let ps;
  let cur;
  try {
    ps = ytPlayer.getPlayerState();
    cur = ytPlayer.getCurrentTime();
  } catch (e) {
    return;
  }
  if (typeof ps !== "number" || typeof cur !== "number") return;
  const now = Date.now();
  const guarded = now < ytGuardUntil;
  const last = ytLast;
  const intent = ps === 1 ? true : ps === 2 ? false : last ? last.intent : ytState.playing;
  ytLast = { t: cur, at: now, ps, intent };
  if (ytArmed) {
    if (ps === 1) {
      ytArmed = false;
      if (hosting) {
        ytState.t = cur;
        ytRecvAt = now;
        ytBroadcast();
      } else {
        ytReconcile(true);
      }
    }
    return;
  }
  if (hosting) {
    ytState.t = cur;
    ytRecvAt = now;
  }
  if (guarded || !last) return;
  const unstable = last.ps === -1 || last.ps === 5 || last.ps === 0 || ps === -1 || ps === 5;
  const elapsed = (now - last.at) / 1000;
  const adv = last.intent || last.ps === 3 ? elapsed : 0;
  const jump = !unstable && !ytState.live && (cur < last.t - YT_JUMP || cur > last.t + adv + YT_JUMP);
  const toggled = !(ps === -1 || ps === 5) && last.intent !== intent;
  if (hosting) {
    ytHostTick(ps, cur, jump, toggled, intent, last);
  } else {
    ytViewerTick(ps, cur, jump, toggled, intent);
  }
}

function ytHostTick(ps, cur, jump, toggled, intent, last) {
  let dirty = false;
  const d = ytVideoData();
  if (d) {
    if (!ytState.ti && d.title) {
      ytState.ti = String(d.title).slice(0, 100);
      dirty = true;
    }
    if (!ytState.live && d.isLive === true) {
      ytState.live = true;
      dirty = true;
    }
  }
  if (ps === 0 && last.ps !== 0) {
    ytNext();
    return;
  }
  if (toggled || jump) {
    ytState.playing = intent;
    dirty = true;
  }
  if (dirty) ytBroadcast();
}

function ytViewerTick(ps, cur, jump, toggled, intent) {
  if (ytCan()) {
    if (!vConn || !vConn.open) return;
    if (toggled) {
      vConn.send({ ytCtl: { a: intent ? "play" : "pause", t: cur } });
    } else if (jump) {
      vConn.send({ ytCtl: { a: "seek", t: cur } });
    }
    return;
  }
  if (ps === -1 || ps === 5 || ps === 0) return;
  const matchPlay = ps === 1 ? ytState.playing : ps === 2 ? !ytState.playing : true;
  const matchTime = ytState.live || Math.abs(cur - ytNowT()) <= YT_DRIFT;
  const bad = !(matchPlay && matchTime);
  if (toggled || jump) {
    if (bad !== ytDesync) {
      ytDesync = bad;
      ytRenderSync();
    }
  } else if (ytDesync && !bad && (ps === 1 || ps === 2)) {
    ytDesync = false;
    ytRenderSync();
  }
}

function ytSyncNow() {
  ytDesync = false;
  ytRenderSync();
  if (!ytPlayer || !ytReady || ytLoaded !== ytState.v) return;
  if (ytState.live) {
    ytLoadCurrent();
  } else {
    ytReconcile(true);
  }
}

function ytRenderSync() {
  if (!ytPaneEl) return;
  ytPaneEl.querySelector(".ytsync").hidden = !(ytState.on && ytDesync && !ytCan());
}

function ytLocalNote(key) {
  const k = YT_NOTES[key];
  if (!k) return;
  ytStatus(k);
  if (!ytPaneEl || ytPaneEl.hidden) return;
  const n = ytPaneEl.querySelector(".ytnote");
  setT(n, k);
  n.hidden = false;
  clearTimeout(ytNoteTimer);
  ytNoteTimer = setTimeout(() => {
    n.hidden = true;
  }, 6000);
}

function ytStatus(key, vars) {
  const el = $("ytStatus");
  clearTimeout(ytStatusTimer);
  if (!key) {
    delete el.dataset.i18n;
    delete el.dataset.vars;
    el.textContent = "";
    return;
  }
  setT(el, key, vars);
  ytStatusTimer = setTimeout(() => ytStatus(""), 6000);
}

function ytItemRow(it) {
  const row = document.createElement("div");
  row.className = "ytitem";
  const img = document.createElement("img");
  img.alt = "";
  img.loading = "lazy";
  img.referrerPolicy = "no-referrer";
  img.src = "https://i.ytimg.com/vi/" + it.v + "/default.jpg";
  const box = document.createElement("div");
  box.className = "yttext";
  const ti = document.createElement("span");
  ti.className = "ytname";
  ti.textContent = it.ti || it.v;
  box.appendChild(ti);
  if (it.by) {
    const by = document.createElement("span");
    by.className = "hint";
    setT(by, "ytBy", { name: it.by });
    box.appendChild(by);
  }
  row.append(img, box);
  return row;
}

function ytBtn(key, cls, fn) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "mini" + (cls ? " " + cls : "");
  setT(b, key);
  b.addEventListener("click", fn);
  return b;
}

function ytRender() {
  ytRenderSync();
  const card = $("ytCard");
  if (card.hidden) return;
  const can = ytCan();
  if (ytState.on) {
    setT($("ytNow"), ytState.live ? "ytNowLive" : "ytNowPlaying", { title: ytState.ti || ytState.v });
  } else {
    setT($("ytNow"), "ytIdle");
  }
  setT($("ytWho"), can ? "ytWhoYou" : "ytWho_" + ytState.perm);
  setT($("ytAddBtnText"), can ? "ytAddQueue" : "ytAsk");
  setT($("ytReqCount"), "ytPendingCount", { n: ytState.r.length });
  setT($("ytQueueCount"), "ytQueueCount", { n: ytState.q.length });
  $("ytNowBtn").hidden = !can;
  $("ytAddRow").classList.toggle("yt-can-now", can);
  $("ytCtl").hidden = !(can && ytState.on);
  $("ytSkipBtn").disabled = !ytState.q.length;

  const rb = $("ytReqList");
  rb.replaceChildren();
  if (!ytState.r.length) {
    const empty = document.createElement("div");
    empty.className = "yt-request-empty";
    setT(empty, "ytReqEmpty");
    rb.appendChild(empty);
  }
  ytState.r.forEach((it) => {
    const row = ytItemRow(it);
    if (can) {
      row.append(ytBtn("ytApprove", "ok", () => ytAnswer(it.i, true)), ytBtn("ytDeny", "", () => ytAnswer(it.i, false)));
    } else {
      const w = document.createElement("span");
      w.className = "hint";
      setT(w, "ytWaiting");
      row.appendChild(w);
    }
    rb.appendChild(row);
  });
  $("ytReqBox").hidden = false;

  const qb = $("ytQueueList");
  qb.replaceChildren();
  if (!ytState.q.length) {
    const empty = document.createElement("div");
    empty.className = "yt-queue-empty";

    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("class", "yt-queue-empty-icon");
    icon.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M7 4v16l13-8-13-8");
    icon.appendChild(path);

    const copy = document.createElement("div");
    copy.className = "yt-queue-empty-copy";
    const title = document.createElement("strong");
    setT(title, "ytQueueEmpty");
    const hint = document.createElement("span");
    setT(hint, "ytQueueEmptyHint");
    copy.append(title, hint);
    empty.append(icon, copy);
    qb.appendChild(empty);
  }
  ytState.q.forEach((it) => {
    const row = ytItemRow(it);
    if (can) {
      row.append(ytBtn("ytPlayItem", "", () => ytAct("now", it.i)), ytBtn("ytRemove", "stop", () => ytAct("rm", it.i)));
    }
    qb.appendChild(row);
  });
}
function ytAct(a, i) {
  if (hosting) return ytHostCtl({ a, i });
  if (vConn && vConn.open) vConn.send({ ytCtl: { a, i } });
}

function ytAnswer(i, ok) {
  if (hosting) return ytDecide(i, ok);
  if (vConn && vConn.open) vConn.send({ ytDec: { i, ok } });
}

function ytSubmit(now) {
  const p = ytParse($("ytLink").value);
  if (!p) return ytStatus("ytBadLink");
  if (now && !ytCan()) return;
  $("ytLink").value = "";
  if (hosting) {
    ytHostAdd(p.v, now, myNick, null);
  } else if (vConn && vConn.open) {
    vConn.send({ ytAdd: { v: p.v, now } });
  }
}

function ytCardAnimationsOff() {
  const reduced = typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return document.documentElement.dataset.anim === "off" || reduced;
}

function ytCardMotionEnd(ev) {
  const card = $("ytCard");
  if (ev.target !== card) return;

  if (ev.animationName === "yt-card-in" && card.classList.contains("yt-entering")) {
    card.classList.remove("yt-entering");
  } else if (ev.animationName === "yt-card-out" && card.classList.contains("yt-exiting")) {
    card.classList.remove("yt-exiting");
    card.hidden = true;
  }
}

function ytOpenCard() {
  const card = $("ytCard");
  ytPlaceCard();
  card.hidden = false;
  card.inert = false;
  card.setAttribute("aria-hidden", "false");
  card.classList.remove("yt-exiting", "yt-entering");
  if (!ytCardAnimationsOff()) {
    void card.offsetWidth;
    card.classList.add("yt-entering");
  }
  ytRender();
  $("ytLink").focus();
}

function ytCloseCard() {
  const card = $("ytCard");
  if (card.hidden || card.classList.contains("yt-exiting")) return;

  const hadFocus = card.contains(document.activeElement);
  card.inert = true;
  card.setAttribute("aria-hidden", "true");
  if (hadFocus) {
    const trigger = $(hosting ? "ytBtnHost" : "ytBtnView");
    if (trigger) trigger.focus();
  }

  card.classList.remove("yt-entering", "yt-exiting");
  if (ytCardAnimationsOff()) {
    card.hidden = true;
    return;
  }
  void card.offsetWidth;
  card.classList.add("yt-exiting");
}

function ytToggleCard() {
  const card = $("ytCard");
  if (card.hidden || card.classList.contains("yt-exiting")) {
    ytOpenCard();
  } else {
    ytCloseCard();
  }
}

function ytReset() {
  clearInterval(ytTimer);
  ytTimer = null;
  clearInterval(ytBeat);
  ytBeat = null;
  clearTimeout(ytNoteTimer);
  ytKill();
  if (ytPaneEl) {
    ytPaneEl.hidden = true;
    ytPaneEl.querySelector(".ytnote").hidden = true;
  }
  ytState = ytBlank();
  ytDesync = false;
  ytGuardUntil = 0;
  ytSeq = 0;
  const card = $("ytCard");
  card.classList.remove("yt-entering", "yt-exiting");
  card.hidden = true;
  card.inert = true;
  card.setAttribute("aria-hidden", "true");
  $("ytLink").value = "";
  $("ytPermSel").value = "host";
  ytStatus("");
  ytLayout();
}

$("ytCard").addEventListener("animationend", ytCardMotionEnd);
$("ytCard").addEventListener("animationcancel", ytCardMotionEnd);
$("ytBtnHost").addEventListener("click", ytToggleCard);
$("ytBtnView").addEventListener("click", ytToggleCard);
$("ytCardClose").addEventListener("click", ytCloseCard);
$("ytAddBtn").addEventListener("click", () => ytSubmit(false));
$("ytNowBtn").addEventListener("click", () => ytSubmit(true));
$("ytLink").addEventListener("keydown", (e) => {
  if (e.key === "Enter") ytSubmit(false);
});
$("ytSkipBtn").addEventListener("click", () => ytAct("next"));
$("ytStopBtn").addEventListener("click", () => ytAct("stop"));
$("ytPermSel").addEventListener("change", (e) => ytSetPerm(e.target.value));
