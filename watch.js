const BW_NEED_MS = 8000;
const BW_COOL = 12000;
const bwState = new Map();
const bwIgnored = new Set();
const bwCv = document.createElement("canvas");
bwCv.width = 16;
bwCv.height = 9;
const bwCtx = bwCv.getContext("2d", { willReadFrequently: true });
let bwShown = "";
let bwUntil = 0;

function bwEvery() {
  return perfP().statMs <= 3000 ? 2000 : 3000;
}

function bwProbe(video) {
  if (!video.videoWidth || video.readyState < 2) return "empty";
  bwCtx.drawImage(video, 0, 0, 16, 9);
  const d = bwCtx.getImageData(0, 0, 16, 9).data;
  let sum = 0;
  let max = 0;
  for (let i = 0; i < d.length; i += 4) {
    const y = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    sum += y;
    if (y > max) max = y;
  }
  return sum / (d.length / 4) < 4 && max < 24 ? "dark" : "ok";
}

function bwHide() {
  bwShown = "";
  $("blackBanner").hidden = true;
}

function bwShow(owner, st, name) {
  const id = owner + "|" + st;
  if (bwShown === id) return;
  bwShown = id;
  setT($("blackText"), st === "dark" ? "blackDark" : "blackEmpty", { name: name || "?" });
  $("blackBanner").hidden = false;
}

function bwClearIgnored(owner) {
  bwIgnored.delete(owner + "|dark");
  bwIgnored.delete(owner + "|empty");
}

function bwTick() {
  if (hosting || viewerView.hidden) {
    bwState.clear();
    bwIgnored.clear();
    bwHide();
    return;
  }
  if (document.hidden || Date.now() < bwUntil) return;
  const need = Math.ceil(BW_NEED_MS / bwEvery());
  tiles.forEach((tl, owner) => {
    if (tl.local || !tl.screen) {
      bwState.delete(owner);
      bwClearIgnored(owner);
      return;
    }
    let st = "ok";
    try {
      st = bwProbe(tl.video);
    } catch (e) {
      return;
    }
    const e = bwState.get(owner) || { st: st, n: 0 };
    if (e.st === st) {
      e.n++;
    } else {
      e.st = st;
      e.n = 1;
    }
    e.name = tl.tag.textContent;
    bwState.set(owner, e);
    if (st === "ok") bwClearIgnored(owner);
  });
  let bad = null;
  bwState.forEach((e, owner) => {
    if (!tiles.has(owner)) {
      bwState.delete(owner);
      bwClearIgnored(owner);
      return;
    }
    if (!bad && e.st !== "ok" && e.n >= need && !bwIgnored.has(owner + "|" + e.st)) bad = { owner: owner, st: e.st, name: e.name };
  });
  if (bad) bwShow(bad.owner, bad.st, bad.name);
  else bwHide();
}

function bwLoop() {
  try {
    bwTick();
  } catch (e) {}
  setTimeout(bwLoop, bwEvery());
}

function viewerReconnect() {
  if (hosting || viewerView.hidden || !joinCode || dupTab) return;
  bwUntil = Date.now() + BW_COOL;
  bwState.clear();
  bwIgnored.clear();
  bwHide();
  clearTimeout(rtTimer);
  rtWait = false;
  manualEnd = false;
  retry = 0;
  $("viewOverlay").hidden = false;
  setT($("viewOverlay"), "connecting");
  connectToRoom(joinCode);
}

$("blackReconnect").addEventListener("click", viewerReconnect);
$("blackIgnore").addEventListener("click", () => {
  if (bwShown) bwIgnored.add(bwShown);
  bwHide();
});

bwLoop();
