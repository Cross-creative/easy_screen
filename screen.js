const POPS = [
  { btn: "screenBtnHost", pop: "screenPopHost", list: "screenListHost" },
  { btn: "screenBtnView", pop: "screenPopView", list: "screenListView" }
];
let screenTick = 0;
const screenFrames = new WeakMap();

function screenFps(video) {
  if (!video.getVideoPlaybackQuality) return 0;
  const now = performance.now();
  const total = video.getVideoPlaybackQuality().totalVideoFrames;
  const last = screenFrames.get(video);
  if (last && now - last.at < 800) return last.fps;
  const fps = last ? Math.round((total - last.total) * 1000 / (now - last.at)) : 0;
  screenFrames.set(video, { at: now, total: total, fps: fps });
  return fps;
}

function screenInfo(tile) {
  const track = tile.screen.getVideoTracks()[0];
  const set = track && track.getSettings ? track.getSettings() : {};
  const w = tile.local ? set.width : tile.video.videoWidth;
  const h = tile.local ? set.height : tile.video.videoHeight;
  const fps = tile.local ? Math.round(set.frameRate || 0) : screenFps(tile.video);
  const parts = [];
  if (w && h) parts.push(w + "×" + h);
  if (fps > 0) parts.push(fps + " FPS");
  parts.push(t(tile.screen.getAudioTracks().length ? "scrWithAudio" : "scrNoAudio"));
  return parts.join(" · ");
}

function drawScreenInfo(list) {
  const rows = [];
  tiles.forEach((tile) => {
    if (!tile.screen) return;
    const row = document.createElement("div");
    row.className = "screenrow";
    const name = document.createElement("strong");
    name.textContent = tile.tag.textContent;
    const info = document.createElement("span");
    info.textContent = screenInfo(tile);
    row.append(name, info);
    rows.push(row);
  });
  if (!rows.length) {
    const empty = document.createElement("span");
    empty.textContent = t("scrNone");
    rows.push(empty);
  }
  list.replaceChildren(...rows);
}

function closeScreenPop() {
  clearInterval(screenTick);
  POPS.forEach((p) => {
    $(p.pop).hidden = true;
    $(p.btn).setAttribute("aria-expanded", "false");
  });
}

function openScreenPop(p) {
  closeAudioPops();
  closeScreenPop();
  $(p.pop).hidden = false;
  $(p.btn).setAttribute("aria-expanded", "true");
  drawScreenInfo($(p.list));
  $(p.pop).style.maxHeight = Math.max(160, $(p.btn).getBoundingClientRect().top - 16) + "px";
  screenTick = setInterval(() => drawScreenInfo($(p.list)), 1000);
}

POPS.forEach((p) => {
  $(p.btn).addEventListener("click", (e) => {
    e.stopPropagation();
    if ($(p.pop).hidden) openScreenPop(p);
    else closeScreenPop();
  });
});

document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".screenpop, .screenbtn")) closeScreenPop();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeScreenPop();
});
