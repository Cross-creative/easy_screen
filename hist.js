const H_SPAN = 30000;
const H_W = 320;
const H_KEEP_MS = 10 * 60 * 1000;
const H_MAX_ENT = 6;
const H_RAW_MAX = 650000;
const H_B64_MAX = 850000;
const hist = new Map();
const hCv = document.createElement("canvas");
const hCtx = hCv.getContext("2d", { willReadFrequently: true });

function histCfg() {
  return perfP().hist || { on: false, ms: 2000 };
}

function histCap() {
  return Math.max(2, Math.ceil(H_SPAN / histCfg().ms));
}

function histShot(video) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh || video.readyState < 2) return null;
  const w = Math.min(H_W, vw);
  const h = Math.max(1, Math.round(vh * w / vw));
  hCv.width = w;
  hCv.height = h;
  hCtx.drawImage(video, 0, 0, w, h);
  return hCtx.getImageData(0, 0, w, h);
}

function histPurge() {
  const now = Date.now();
  if (!histCfg().on) {
    hist.clear();
    return;
  }
  hist.forEach((e, k) => {
    if (e.left && now - e.left > H_KEEP_MS) hist.delete(k);
  });
  if (hist.size > H_MAX_ENT) {
    const gone = [...hist.entries()].filter((x) => x[1].left).sort((a, b) => a[1].left - b[1].left);
    while (hist.size > H_MAX_ENT && gone.length) hist.delete(gone.shift()[0]);
  }
}

function histTick() {
  if (!histCfg().on) {
    histPurge();
    return;
  }
  histPurge();
  const now = Date.now();
  tiles.forEach((tl, owner) => {
    if (tl.local || !tl.screen) return;
    let shot = null;
    try {
      shot = histShot(tl.video);
    } catch (e) {}
    if (!shot) return;
    let e = hist.get(owner);
    if (!e && hist.size >= H_MAX_ENT) return;
    if (!e) {
      e = { nick: "", frames: [], times: [], left: 0 };
      hist.set(owner, e);
    }
    e.nick = tl.tag.textContent || e.nick || "?";
    e.left = 0;
    e.frames.push(shot);
    e.times.push(now);
    while (e.frames.length > histCap()) {
      e.frames.shift();
      e.times.shift();
    }
  });
  hist.forEach((e, owner) => {
    const tl = tiles.get(owner);
    if (!e.left && (!tl || !tl.screen)) e.left = now;
  });
  histPurge();
}

function histLoop() {
  try {
    histTick();
  } catch (e) {}
  setTimeout(histLoop, histCfg().on ? histCfg().ms : 4000);
}

function histList() {
  const out = [];
  hist.forEach((e, key) => {
    if (!e.frames.length) return;
    const span = (e.times[e.times.length - 1] - e.times[0]) / 1000 + histCfg().ms / 1000;
    out.push({ key: key, nick: e.nick, n: e.frames.length, secs: Math.max(1, Math.round(span)), gone: e.left, last: e.times[e.times.length - 1] });
  });
  out.sort((a, b) => (a.gone ? 1 : 0) - (b.gone ? 1 : 0) || b.last - a.last);
  return out;
}

function histPrep(fr, tw, th) {
  const src = fr.img;
  const base = document.createElement("canvas");
  base.width = src.width;
  base.height = src.height;
  base.getContext("2d").putImageData(src, 0, 0);
  const cv = document.createElement("canvas");
  cv.width = tw;
  cv.height = th;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  cx.imageSmoothingQuality = "high";
  cx.drawImage(base, 0, 0, tw, th);
  const fs = Math.max(9, Math.round(th / 14));
  const txt = "-" + fr.ago + "s";
  cx.font = "bold " + fs + "px sans-serif";
  cx.textBaseline = "top";
  const w = cx.measureText(txt).width + 10;
  cx.fillStyle = "rgba(0,0,0,0.7)";
  cx.fillRect(0, th - fs - 8, w, fs + 8);
  cx.fillStyle = "#fff";
  cx.fillText(txt, 5, th - fs - 4);
  return cv;
}

function histPalette(imgs) {
  let total = 0;
  imgs.forEach((im) => {
    total += im.width * im.height;
  });
  const stride = Math.max(1, Math.floor(total / 30000));
  const px = [];
  let c = 0;
  imgs.forEach((im) => {
    const d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      if (c++ % stride === 0) px.push(d[i], d[i + 1], d[i + 2]);
    }
  });
  const n = px.length / 3;
  const spanOf = (box) => {
    let lo = [255, 255, 255];
    let hi = [0, 0, 0];
    for (let j = 0; j < box.length; j++) {
      for (let k = 0; k < 3; k++) {
        const v = px[box[j] * 3 + k];
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
    }
    let ch = 0;
    let best = -1;
    for (let k = 0; k < 3; k++) {
      if (hi[k] - lo[k] > best) {
        best = hi[k] - lo[k];
        ch = k;
      }
    }
    return { ch: ch, span: best };
  };
  const all = new Array(n);
  for (let i = 0; i < n; i++) all[i] = i;
  const boxes = [{ idx: all, s: spanOf(all) }];
  while (boxes.length < 255) {
    let pick = -1;
    let score = 0;
    for (let b = 0; b < boxes.length; b++) {
      const bx = boxes[b];
      const sc = bx.s.span * Math.sqrt(bx.idx.length);
      if (bx.idx.length > 1 && bx.s.span > 0 && sc > score) {
        score = sc;
        pick = b;
      }
    }
    if (pick < 0) break;
    const bx = boxes[pick];
    const ch = bx.s.ch;
    bx.idx.sort((a, b) => px[a * 3 + ch] - px[b * 3 + ch]);
    const mid = bx.idx.length >> 1;
    const a = bx.idx.slice(0, mid);
    const b = bx.idx.slice(mid);
    boxes[pick] = { idx: a, s: spanOf(a) };
    boxes.push({ idx: b, s: spanOf(b) });
  }
  const pal = new Uint8Array(256 * 3);
  boxes.forEach((bx, bi) => {
    let r = 0;
    let g = 0;
    let bl = 0;
    bx.idx.forEach((j) => {
      r += px[j * 3];
      g += px[j * 3 + 1];
      bl += px[j * 3 + 2];
    });
    const m = bx.idx.length || 1;
    pal[bi * 3] = Math.round(r / m);
    pal[bi * 3 + 1] = Math.round(g / m);
    pal[bi * 3 + 2] = Math.round(bl / m);
  });
  return { pal: pal, n: boxes.length };
}

function gifLzw(idx, out) {
  const clear = 256;
  const eoi = 257;
  let size = 9;
  let next = 258;
  const dict = new Int16Array(4096 * 256).fill(-1);
  const bytes = [];
  let cur = 0;
  let bits = 0;
  const emit = (code) => {
    cur |= code << bits;
    bits += size;
    while (bits >= 8) {
      bytes.push(cur & 255);
      cur >>= 8;
      bits -= 8;
    }
  };
  emit(clear);
  let prefix = idx[0];
  for (let i = 1; i < idx.length; i++) {
    const k = idx[i];
    const key = prefix * 256 + k;
    const c = dict[key];
    if (c !== -1) {
      prefix = c;
      continue;
    }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      next = 258;
      size = 9;
      dict.fill(-1);
    } else {
      if (next >= 1 << size) size++;
      dict[key] = next++;
    }
    prefix = k;
  }
  emit(prefix);
  emit(eoi);
  if (bits > 0) bytes.push(cur & 255);
  out.push(8);
  for (let i = 0; i < bytes.length; i += 255) {
    const len = Math.min(255, bytes.length - i);
    out.push(len);
    for (let j = 0; j < len; j++) out.push(bytes[i + j]);
  }
  out.push(0);
}

function gifEncode(imgs, delays) {
  const w = imgs[0].width;
  const h = imgs[0].height;
  const q = histPalette(imgs);
  const lut = new Int16Array(32768).fill(-1);
  const nearest = (r, g, b) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const v = lut[key];
    if (v >= 0) return v;
    const rr = (r & 248) | (r >> 5);
    const gg = (g & 248) | (g >> 5);
    const bb = (b & 248) | (b >> 5);
    let best = 0;
    let bd = 1e9;
    for (let i = 0; i < q.n; i++) {
      const dr = q.pal[i * 3] - rr;
      const dg = q.pal[i * 3 + 1] - gg;
      const db = q.pal[i * 3 + 2] - bb;
      const d = dr * dr * 3 + dg * dg * 4 + db * db * 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    lut[key] = best;
    return best;
  };
  const out = [];
  const str = (s) => {
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
  };
  const u16 = (v) => out.push(v & 255, (v >> 8) & 255);
  str("GIF89a");
  u16(w);
  u16(h);
  out.push(0xf7, 0, 0);
  for (let i = 0; i < 768; i++) out.push(q.pal[i]);
  out.push(0x21, 0xff, 0x0b);
  str("NETSCAPE2.0");
  out.push(3, 1, 0, 0, 0);
  let prev = null;
  imgs.forEach((im, fi) => {
    const n = w * h;
    const full = new Uint8Array(n);
    const frame = new Uint8Array(n);
    const d = im.data;
    for (let p = 0; p < n; p++) {
      const idx = nearest(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]);
      full[p] = idx;
      frame[p] = prev && prev[p] === idx ? 255 : idx;
    }
    prev = full;
    out.push(0x21, 0xf9, 4, fi > 0 ? 0x05 : 0x04);
    u16(Math.max(2, Math.min(65535, delays[fi])));
    out.push(255, 0);
    out.push(0x2c);
    u16(0);
    u16(0);
    u16(w);
    u16(h);
    out.push(0);
    gifLzw(frame, out);
  });
  out.push(0x3b);
  return Uint8Array.from(out);
}

function histB64(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  return btoa(s);
}

const histYield = () => new Promise((r) => setTimeout(r, 0));

async function histBuild(key) {
  const e = hist.get(key);
  if (!e || !e.frames.length) return null;
  const now = Date.now();
  const ms = histCfg().ms;
  const frames = e.frames.map((im, i) => ({ img: im, ago: Math.max(0, Math.round((now - e.times[i]) / 1000)) }));
  const lastImg = frames[frames.length - 1].img;
  const info = e.nick + " · " + Math.round(((e.times[e.times.length - 1] - e.times[0]) / 1000) + ms / 1000) + " s · " + frames.length + " frames";
  const tries = [{ w: 320, step: 1 }, { w: 256, step: 1 }, { w: 240, step: 2 }, { w: 160, step: 2 }, { w: 128, step: 3 }];
  for (let t = 0; t < tries.length; t++) {
    const tr = tries[t];
    try {
      const tw = Math.min(tr.w, lastImg.width);
      const th = Math.max(1, Math.round(lastImg.height * tw / lastImg.width));
      const pick = [];
      for (let i = frames.length - 1; i >= 0; i -= tr.step) pick.unshift(frames[i]);
      const cvs = pick.map((f) => histPrep(f, tw, th));
      const imgs = cvs.map((cv) => cv.getContext("2d").getImageData(0, 0, tw, th));
      const delays = pick.map((f, i) => Math.round((ms * tr.step) / 10) + (i === pick.length - 1 ? 150 : 0));
      const gif = gifEncode(imgs, delays);
      if (gif.length <= H_RAW_MAX) return { kind: "gif", data: "data:image/gif;base64," + histB64(gif), info: info, bytes: gif.length };
    } catch (err) {
      break;
    }
    await histYield();
  }
  for (const count of [6, 4, 3, 2, 1]) {
    try {
      const n = Math.min(count, frames.length);
      const pick = [];
      for (let i = 0; i < n; i++) pick.push(frames[n === 1 ? frames.length - 1 : Math.round(i * (frames.length - 1) / (n - 1))]);
      const tw = Math.min(H_W, lastImg.width);
      const th = Math.max(1, Math.round(lastImg.height * tw / lastImg.width));
      const list = pick.map((f) => histPrep(f, tw, th).toDataURL("image/jpeg", 0.6));
      const size = list.reduce((s, x) => s + x.length, 0);
      if (size <= H_B64_MAX) return { kind: "prints", data: list, info: info, bytes: size };
    } catch (err) {
      return null;
    }
    await histYield();
  }
  return null;
}

histLoop();
