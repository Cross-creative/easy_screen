const MEDIA_MAX = 85 * 1024 * 1024;
const MEDIA_AUTO_MAX = 5 * 1024 * 1024;
const MEDIA_STORE_MAX = 3 * MEDIA_MAX;
const MEDIA_CHUNK = 12000;
const MEDIA_BUF = 256 * 1024;
const MEDIA_WAIT = 4000;
const MEDIA_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "video/mp4", "video/webm"];
const mediaStore = new Map();
const mediaUrls = new Map();
const mediaIn = new Map();
let mediaOut = null;
let mediaBusy = false;
let mediaKey = 0;

function validMedia(m) {
  if (!m || typeof m.mid !== "string" || !/^[a-z0-9]{8,24}$/.test(m.mid)) return null;
  if (!MEDIA_TYPES.includes(m.mime) || !Number.isInteger(m.size) || m.size < 1 || m.size > MEDIA_MAX) return null;
  return { mid: m.mid, mime: m.mime, size: m.size };
}

function mediaSniff(u, mime) {
  const at = (i, s) => [...s].every((c, k) => u[i + k] === c.charCodeAt(0));
  if (mime === "image/jpeg") return u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff;
  if (mime === "image/png") return u[0] === 0x89 && at(1, "PNG");
  if (mime === "image/gif") return at(0, "GIF8");
  if (mime === "image/webp") return at(0, "RIFF") && at(8, "WEBP");
  if (mime === "video/mp4") return at(4, "ftyp");
  if (mime === "video/webm") return u[0] === 0x1a && u[1] === 0x45 && u[2] === 0xdf && u[3] === 0xa3;
  return false;
}

function mediaNote(key, isError) {
  setSt($("mediaNote"), key, !!isError);
  $("mediaNote").hidden = !key;
}

function mediaDone(key) {
  mediaBusy = false;
  mediaOut = null;
  updateMediaBtn();
  if (key) mediaNote(key, true);
  else $("mediaNote").hidden = true;
}

function updateMediaBtn() {
  const on = hosting || vMedia;
  $("mediaBtn").hidden = !on;
  $("mediaBtn").disabled = mediaBusy || (!hosting && chatMute);
}

function mediaProgress(p) {
  setT($("mediaNote"), "mediaSending", { p: p });
  $("mediaNote").hidden = false;
}

async function mediaPush(conn, key, blob, onProgress) {
  const buf = await blob.arrayBuffer();
  const n = Math.ceil(buf.byteLength / MEDIA_CHUNK);
  for (let i = 0; i < n; i++) {
    while (conn.open && ((conn.dataChannel && conn.dataChannel.bufferedAmount > MEDIA_BUF) || conn.bufferSize > 0)) {
      await new Promise((r) => setTimeout(r, 30));
    }
    if (!conn.open) return false;
    conn.send({ mChunk: { key: key, i: i, b: buf.slice(i * MEDIA_CHUNK, (i + 1) * MEDIA_CHUNK) } });
    if (onProgress) onProgress(Math.floor(((i + 1) / n) * 100));
  }
  return true;
}

function mediaTake(st, c) {
  if (!c.b || c.i !== st.i) return false;
  const u = new Uint8Array(c.b);
  if (!u.length || u.length > MEDIA_CHUNK || st.got + u.length > st.size) return false;
  st.parts.push(u);
  st.got += u.length;
  st.i++;
  return true;
}

async function mediaBuild(st) {
  const blob = new Blob(st.parts, { type: st.mime });
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  return mediaSniff(head, st.mime) ? blob : null;
}

function mediaKeep(mid, blob) {
  mediaStore.set(mid, blob);
  let total = 0;
  mediaStore.forEach((b) => (total += b.size));
  for (const [k, b] of mediaStore) {
    if (total <= MEDIA_STORE_MAX) break;
    mediaStore.delete(k);
    total -= b.size;
  }
}

function mediaPost(nick, blob) {
  const mid = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  mediaKeep(mid, blob);
  return { mid: mid, mime: blob.type, size: blob.size };
}

let hevcDone = null;

async function mediaHevc(blob) {
  const u = new Uint8Array(await blob.arrayBuffer());
  for (let i = u.indexOf(0x73); i >= 0 && i + 20 <= u.length; i = u.indexOf(0x73, i + 1)) {
    if (u[i + 1] !== 0x74 || u[i + 2] !== 0x73 || u[i + 3] !== 0x64) continue;
    const codec = String.fromCharCode(u[i + 16], u[i + 17], u[i + 18], u[i + 19]);
    if (["hvc1", "hev1", "dvh1", "dvhe"].includes(codec)) return true;
  }
  return false;
}

function hevcAnswer(ok) {
  const done = hevcDone;
  hevcDone = null;
  $("hevcDialog").hidden = true;
  $("hevcBackdrop").hidden = true;
  if (done) done(ok);
}

function hevcAsk() {
  $("hevcBackdrop").hidden = false;
  $("hevcDialog").hidden = false;
  $("hevcNo").focus();
  return new Promise((ok) => (hevcDone = ok));
}

async function mediaShrink(file) {
  if (file.type === "image/gif" || !file.type.startsWith("image/")) return file;
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
  if (k === 1 && file.size <= 600 * 1024 && MEDIA_TYPES.includes(file.type)) return file;
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(bmp.width * k));
  cv.height = Math.max(1, Math.round(bmp.height * k));
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error("blob"))), "image/webp", 0.85));
}

async function sendMedia(file) {
  if (!file || mediaBusy || !(hosting || vMedia) || (!hosting && chatMute)) return;
  if (!file.type.startsWith("image/") && !MEDIA_TYPES.includes(file.type)) return mediaNote("mediaType", true);
  mediaBusy = true;
  updateMediaBtn();
  if (file.size > MEDIA_MAX) return mediaDone("mediaBig");
  mediaProgress(0);
  let blob;
  try {
    blob = await mediaShrink(file);
  } catch (e) {
    return mediaDone("mediaType");
  }
  if (!MEDIA_TYPES.includes(blob.type)) return mediaDone("mediaType");
  if (blob.size > MEDIA_MAX) return mediaDone("mediaBig");
  if (blob.type === "video/mp4" && (await mediaHevc(blob))) {
    $("mediaNote").hidden = true;
    if (!(await hevcAsk())) return mediaDone();
    mediaProgress(0);
  }
  if (hosting) {
    broadcastChat(myNick, "", null, mediaPost(myNick, blob));
    return mediaDone();
  }
  const conn = vConn;
  if (!conn || !conn.open) return mediaDone("mediaFail");
  const up = "u" + ++mediaKey;
  mediaOut = { up: up, blob: blob };
  conn.send({ mUp: { up: up, mime: blob.type, size: blob.size } });
  const sent = await mediaPush(conn, up, blob, (p) => {
    if (mediaOut && mediaOut.up === up) mediaProgress(p);
  });
  if (!sent && mediaOut && mediaOut.up === up) mediaDone("mediaFail");
}

function mediaHostMsg(peerId, v, d) {
  if (d.mUp) {
    const u = d.mUp;
    const now = Date.now();
    const ok = mediaOn && !v.muted && !v.up && now - (v.lastMedia || 0) >= MEDIA_WAIT &&
      typeof u.up === "string" && MEDIA_TYPES.includes(u.mime) &&
      Number.isInteger(u.size) && u.size > 0 && u.size <= MEDIA_MAX;
    if (!ok) {
      if (v.conn.open) v.conn.send({ mFail: String(u.up).slice(0, 12) });
      return true;
    }
    v.lastMedia = now;
    v.up = { key: u.up.slice(0, 12), mime: u.mime, size: u.size, got: 0, i: 0, parts: [] };
    return true;
  }
  if (d.mChunk) {
    const st = v.up;
    if (!st || d.mChunk.key !== st.key) return true;
    if (!mediaOn || v.muted || !mediaTake(st, d.mChunk)) {
      v.up = null;
      if (v.conn.open) v.conn.send({ mFail: st.key });
      return true;
    }
    if (st.got === st.size) {
      v.up = null;
      mediaBuild(st).then((blob) => {
        if (!hosting || !v.conn.open) return;
        if (!blob || v.muted || !mediaOn) return v.conn.send({ mFail: st.key });
        const media = mediaPost(v.nick, blob);
        v.conn.send({ mDone: { up: st.key, mid: media.mid } });
        broadcastChat(v.nick, "", null, media);
      });
    }
    return true;
  }
  if (typeof d.mGet === "string") {
    const mid = d.mGet.slice(0, 24);
    const blob = mediaStore.get(mid);
    if (!blob) {
      if (v.conn.open) v.conn.send({ mGone: mid });
      return true;
    }
    v.sending = v.sending || new Set();
    if (v.sending.has(mid)) return true;
    v.sending.add(mid);
    v.queue = (v.queue || Promise.resolve())
      .then(() => mediaPush(v.conn, mid, blob))
      .catch(() => {})
      .then(() => v.sending.delete(mid));
    return true;
  }
  return false;
}

function mediaViewerMsg(d) {
  if (typeof d.media === "boolean") {
    vMedia = d.media;
    updateMediaBtn();
    return !d.hostNick;
  }
  if (typeof d.mFail === "string") {
    if (mediaOut && mediaOut.up === d.mFail) mediaDone("mediaFail");
    return true;
  }
  if (d.mDone) {
    if (mediaOut && mediaOut.up === d.mDone.up) {
      mediaKeep(d.mDone.mid, mediaOut.blob);
      mediaDone();
    }
    return true;
  }
  if (typeof d.mGone === "string") {
    const st = mediaIn.get(d.mGone);
    mediaIn.delete(d.mGone);
    if (st) st.fail();
    return true;
  }
  if (d.mChunk) {
    const mid = d.mChunk.key;
    const st = mediaIn.get(mid);
    if (!st) return true;
    if (!mediaTake(st, d.mChunk)) {
      mediaIn.delete(mid);
      st.fail();
      return true;
    }
    st.progress();
    if (st.got === st.size) {
      mediaIn.delete(mid);
      mediaBuild(st).then((blob) => {
        if (!blob) return st.fail();
        mediaKeep(mid, blob);
        st.done(blob);
      });
    }
    return true;
  }
  return false;
}

function mediaShow(box, m, blob) {
  if (!box.isConnected) return;
  let url = mediaUrls.get(m.mid);
  if (!url) {
    url = URL.createObjectURL(blob);
    mediaUrls.set(m.mid, url);
  }
  const video = m.mime.startsWith("video/");
  const el = video ? videoPlayer(url, m.mime) : document.createElement("img");
  if (!video) {
    el.className = "mediamsg";
    el.src = url;
    el.alt = "";
    el.addEventListener("click", () => box.classList.toggle("big"));
  }
  (video ? el.firstChild : el).addEventListener(video ? "loadedmetadata" : "load", () => {
    const list = $("chatList");
    if (list.scrollHeight - list.scrollTop - list.clientHeight < el.offsetHeight + 80) list.scrollTop = list.scrollHeight;
  });
  box.textContent = "";
  box.appendChild(el);
}

function mediaNode(m) {
  const box = document.createElement("span");
  box.className = "mediawrap";
  box.dataset.mid = m.mid;
  const video = m.mime.startsWith("video/");
  const size = (m.size / 1048576).toFixed(1) + " MB";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "mini";
  const label = () => setT(btn, video ? "mediaVideo" : "mediaImage", { size: size });
  const load = () => {
    const have = mediaStore.get(m.mid);
    if (have) return setTimeout(() => mediaShow(box, m, have), 0);
    if (mediaIn.has(m.mid)) return;
    if (!vConn || !vConn.open) return;
    btn.disabled = true;
    const st = { mime: m.mime, size: m.size, got: 0, i: 0, parts: [] };
    st.progress = () => {
      btn.textContent = Math.floor((st.got / st.size) * 100) + "%";
      delete btn.dataset.i18n;
    };
    st.done = (blob) => mediaShow(box, m, blob);
    st.fail = () => {
      btn.disabled = true;
      setT(btn, "mediaGone");
    };
    mediaIn.set(m.mid, st);
    vConn.send({ mGet: m.mid });
  };
  label();
  btn.addEventListener("click", () => {
    if (hosting && !mediaStore.has(m.mid)) {
      btn.disabled = true;
      return setT(btn, "mediaGone");
    }
    load();
  });
  box.appendChild(btn);
  if (mediaStore.has(m.mid) || (!video && !hosting && m.size <= MEDIA_AUTO_MAX)) setTimeout(load, 0);
  return box;
}

function mediaForget(mid) {
  const url = mediaUrls.get(mid);
  if (url) URL.revokeObjectURL(url);
  mediaUrls.delete(mid);
  mediaStore.delete(mid);
  mediaIn.delete(mid);
}

function mediaClear() {
  hevcAnswer(false);
  mediaUrls.forEach((u) => URL.revokeObjectURL(u));
  mediaUrls.clear();
  mediaStore.clear();
  mediaIn.clear();
  mediaDone();
}

const REPORT_MEDIA_N = 6;
const REPORT_MEDIA_B64 = 850000;

function reportMediaList() {
  const tg = reportTarget();
  const names = (tg ? [tg.n].concat(tg.p) : [$("reportNick").value.trim()]).filter(Boolean).map((x) => x.toLowerCase() + ":");
  const out = [];
  $("chatList").querySelectorAll(".msg").forEach((row) => {
    const box = row.querySelector(".mediawrap");
    const blob = box && mediaStore.get(box.dataset.mid);
    if (!blob) return;
    const who = row.querySelector("strong").textContent;
    if (names.length && !names.includes(who.toLowerCase())) return;
    out.push({ who: who.slice(0, -1), blob: blob });
  });
  return out.slice(-REPORT_MEDIA_N);
}

function mediaCanvas(src, w, h, max) {
  const k = Math.min(1, max / Math.max(w, h));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w * k));
  cv.height = Math.max(1, Math.round(h * k));
  const cx = cv.getContext("2d");
  cx.fillStyle = "#000";
  cx.fillRect(0, 0, cv.width, cv.height);
  cx.drawImage(src, 0, 0, cv.width, cv.height);
  return cv;
}

function mediaWait(el, name) {
  return new Promise((ok, no) => {
    const timer = setTimeout(() => no(new Error("timeout")), 4000);
    el.addEventListener(name, () => { clearTimeout(timer); ok(); }, { once: true });
    el.addEventListener("error", () => { clearTimeout(timer); no(new Error("media")); }, { once: true });
  });
}

async function mediaFrames(blob, count, width) {
  if (!blob.type.startsWith("video/")) {
    const bmp = await createImageBitmap(blob);
    return [mediaCanvas(bmp, bmp.width, bmp.height, 640)];
  }
  const url = URL.createObjectURL(blob);
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  try {
    const ready = mediaWait(v, "loadeddata");
    v.src = url;
    await ready;
    const dur = Number.isFinite(v.duration) ? v.duration : 0;
    const out = [];
    const times = dur ? Array.from({ length: count }, (_, i) => (i + 0.5) / count) : [0];
    for (const at of times) {
      if (at) {
        const seeked = mediaWait(v, "seeked");
        v.currentTime = dur * at;
        await seeked;
      }
      out.push(mediaCanvas(v, v.videoWidth, v.videoHeight, width));
    }
    return out;
  } finally {
    v.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

async function mediaShot(blob) {
  const cv = (await mediaFrames(blob, 1))[0];
  return cv.toDataURL("image/jpeg", 0.6);
}

async function mediaGif(blob, count, width) {
  const frames = await mediaFrames(blob, count, width);
  const imgs = frames.map((cv) => cv.getContext("2d").getImageData(0, 0, cv.width, cv.height));
  return "data:image/gif;base64," + histB64(gifEncode(imgs, imgs.map(() => 50)));
}

async function reportMediaBuild(list) {
  const items = [];
  const names = [];
  let size = 0;
  for (const x of list.slice().reverse()) {
    const video = x.blob.type.startsWith("video/");
    const tries = video ? [[12, 240], [10, 200], [8, 160]] : [[1, 640]];
    for (const [count, width] of tries) {
      let data;
      try {
        data = video ? await mediaGif(x.blob, count, width) : await mediaShot(x.blob);
      } catch (e) {
        break;
      }
      if (size + data.length > REPORT_MEDIA_B64) continue;
      size += data.length;
      items.push(data);
      names.push(x.who + (video ? " (video)" : ""));
      break;
    }
  }
  return items.length ? { items: items, names: names } : null;
}

$("hevcNo").addEventListener("click", () => hevcAnswer(false));
$("hevcBackdrop").addEventListener("click", () => hevcAnswer(false));
$("hevcYes").addEventListener("click", () => hevcAnswer(true));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && hevcDone) hevcAnswer(false);
});
$("mediaBtn").addEventListener("click", () => $("mediaFile").click());
$("mediaFile").addEventListener("change", (e) => {
  sendMedia(e.target.files[0]);
  e.target.value = "";
});
$("chatInput").addEventListener("paste", (e) => {
  const f = e.clipboardData && e.clipboardData.files[0];
  if (!f) return;
  e.preventDefault();
  sendMedia(f);
});
$("chatPanel").addEventListener("dragover", (e) => {
  if (e.dataTransfer.types.includes("Files")) e.preventDefault();
});
$("chatPanel").addEventListener("drop", (e) => {
  const f = e.dataTransfer.files[0];
  if (!f) return;
  e.preventDefault();
  sendMedia(f);
});
$("mediaToggle").addEventListener("change", (e) => {
  mediaOn = e.target.checked;
  viewers.forEach((v) => {
    if (v.conn.open) v.conn.send({ media: mediaOn });
  });
  syncSucc();
  saveHS(false);
});
