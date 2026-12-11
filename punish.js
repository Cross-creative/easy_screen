const PUN_POLL = 60000;
const PUN_TTL = 30000;
const PUN_SEEN = "punSeen";

let punSelf = null;
let punMeta = null;
let punBusy = false;
const punCache = new Map();

function punKey(vid) {
  return typeof vid === "string" && /^[A-Z0-9]{8,12}$/.test(vid) ? "v_" + vid.slice(0, 8) : "";
}

function punUrl(doc) {
  return "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(REPORT_API.projectId) + "/databases/(default)/documents/punish/" + encodeURIComponent(doc) + "?key=" + encodeURIComponent(REPORT_API.apiKey);
}

function punParse(doc) {
  const f = (doc && doc.fields) || {};
  const b = (k) => !!(f[k] && f[k].booleanValue === true);
  const n = (k) => {
    const x = f[k];
    if (!x) return 0;
    const v = Number(x.integerValue !== undefined ? x.integerValue : x.doubleValue);
    return Number.isFinite(v) && v > 0 ? v : 0;
  };
  const s = (k) => (f[k] && typeof f[k].stringValue === "string" ? f[k].stringValue : "");
  return {
    ban: b("ban"),
    mute: b("mute"),
    noShare: b("noShare"),
    noCam: b("noCam"),
    noYt: b("noYt"),
    until: n("until"),
    at: n("at"),
    warn: s("warn").slice(0, 200)
  };
}

function punLive(p) {
  return !!p && (p.until === 0 || p.until > Date.now());
}

function punHas(v, flag) {
  return !!(v && v.pun && punLive(v.pun) && v.pun[flag]);
}

function punInfo(p) {
  return { until: p.until, warn: p.warn };
}

async function punFetch(doc) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 2500);
  try {
    const res = await fetch(punUrl(doc), { signal: ctl.signal, cache: "no-store" });
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    return await res.json();
  } catch (e) {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

async function punGet(key, fresh) {
  if (!key) return null;
  const c = punCache.get(key);
  if (!fresh && c && Date.now() - c.at < PUN_TTL) return c.p;
  const doc = await punFetch(key);
  if (doc === undefined) return undefined;
  const p = doc ? punParse(doc) : null;
  punCache.set(key, { at: Date.now(), p });
  return p;
}

async function punLookup(vid) {
  const p = await punGet(punKey(vid), false);
  return punLive(p) ? p : null;
}

async function punMetaGet() {
  const doc = await punFetch("_meta");
  if (doc === undefined) return null;
  if (!doc) return 0;
  const x = doc.fields && doc.fields.v;
  const v = Number(x && (x.integerValue !== undefined ? x.integerValue : x.doubleValue));
  return Number.isFinite(v) ? v : 0;
}

function punKick(id, v, p) {
  if (v.conn.open) v.conn.send({ banned: punInfo(p) });
  setTimeout(() => v.conn.close(), 500);
  dropView(id);
}

function punApplyFlags(id, v, p) {
  v.pun = p;
  if (p && p.ban) {
    punKick(id, v, p);
    return;
  }
  const wantMute = !!(p && p.mute);
  if (wantMute && !v.muted) {
    v.muted = true;
    v.punMuted = true;
    if (v.conn.open) v.conn.send({ muted: true });
  } else if (!wantMute && v.punMuted) {
    v.punMuted = false;
    v.muted = false;
    if (v.conn.open) v.conn.send({ muted: false });
  }
  if (p && p.noShare && (v.canShare || v.sharing || v.wantsShare)) pullShare(id);
  if (p && p.noCam && (v.canCam || v.camSharing || v.wantsCam)) pullCam(id);
  if (p && p.warn && v.punWarned !== p.at) {
    v.punWarned = p.at;
    if (v.conn.open) v.conn.send({ pun: { warn: p.warn, at: p.at } });
  }
  drawPeople();
  ytSyncPerms();
}

function punApplyNew(id, v, p) {
  v.pun = null;
  if (!p) return;
  punApplyFlags(id, v, p);
}

async function punPoll() {
  if (!hosting || punBusy) return;
  punBusy = true;
  try {
    const m = await punMetaGet();
    const changed = m !== null && m !== punMeta;
    if (m !== null) punMeta = m;
    const now = Date.now();
    const list = [];
    viewers.forEach((v, id) => {
      const expired = v.pun && v.pun.until > 0 && v.pun.until <= now;
      if (changed || expired) list.push([id, v]);
    });
    for (const [id, v] of list) {
      if (!viewers.has(id) || !v.vid) continue;
      const p = await punGet(punKey(v.vid), true);
      if (p === undefined || !viewers.has(id)) continue;
      punApplyFlags(id, v, punLive(p) ? p : null);
    }
  } finally {
    punBusy = false;
  }
}

function punWhen(until) {
  if (!until) return t("punBanForever");
  return t("punBanUntil", { date: new Date(until).toLocaleString(lang === "pt" ? "pt-BR" : undefined) });
}

function punShow(titleKey, lines) {
  if (infoRes) infoRes(false);
  infoRes = () => {};
  setT($("infoTitle"), titleKey);
  const box = $("infoBody");
  box.innerHTML = "";
  lines.forEach((line) => {
    const para = document.createElement("p");
    para.textContent = line;
    box.appendChild(para);
  });
  setT($("infoOk"), "close");
  $("infoCancel").hidden = true;
  $("infoBackdrop").hidden = false;
  $("infoDialog").hidden = false;
  $("infoOk").focus();
}

function punShowBan(info) {
  const lines = [t("punBanned", { when: punWhen(info.until) })];
  if (info.warn) lines.push(t("punFromAdmin") + " " + info.warn);
  punShow("punBanTitle", lines);
}

function punShowWarn(text) {
  punShow("punWarnTitle", [t("punFromAdmin") + " " + text]);
}

function punSeenAt() {
  try { return localStorage.getItem(PUN_SEEN) || ""; } catch (e) { return ""; }
}

function punMarkSeen(at) {
  try { localStorage.setItem(PUN_SEEN, String(at)); } catch (e) {}
}

function punNotice(p) {
  if (!p.at || punSeenAt() === String(p.at)) return;
  if (p.ban) {
    punMarkSeen(p.at);
    punShowBan(p);
  } else if (p.warn) {
    punMarkSeen(p.at);
    punShowWarn(p.warn);
  }
}

async function punSelfCheck() {
  const k = punKey(getViewerId());
  if (!k) return;
  const p = await punGet(k, true);
  if (p === undefined) return;
  punSelf = punLive(p) ? p : null;
  if (punSelf) punNotice(punSelf);
}

function punSelfBlocked() {
  if (!(punSelf && punLive(punSelf) && punSelf.ban)) return false;
  punShowBan(punSelf);
  punSelfCheck();
  return true;
}

function punViewerMsg(d) {
  if (d.banned && typeof d.banned === "object") {
    const info = { until: Number(d.banned.until) || 0, warn: String(d.banned.warn || "").slice(0, 200) };
    leaveRoom();
    punShowBan(info);
    return true;
  }
  if (d.pun && typeof d.pun === "object") {
    const at = Number(d.pun.at) || 0;
    const text = String(d.pun.warn || "").slice(0, 200);
    if (text && (!at || punSeenAt() !== String(at))) {
      if (at) punMarkSeen(at);
      punShowWarn(text);
    }
    return true;
  }
  return false;
}

setInterval(punPoll, PUN_POLL);
window.addEventListener("load", () => {
  punSelfCheck();
});
