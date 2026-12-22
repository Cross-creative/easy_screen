const liveTimerEl = $("liveTimer");
let liveTimerStart = 0;
let liveTimerId = 0;

function liveTimerTick() {
  const on = !!stream;
  if (on && !liveTimerStart) liveTimerStart = Date.now();
  if (!on) liveTimerStart = 0;
  const total = liveTimerStart ? Math.floor((Date.now() - liveTimerStart) / 1000) : 0;
  const h = Math.floor(total / 3600);
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  liveTimerEl.textContent = h ? h + ":" + m + ":" + s : m + ":" + s;
  liveTimerEl.classList.toggle("idle", !on);
}

function liveTimerSync() {
  if (!hostView.hidden && !liveTimerId) {
    liveTimerStart = 0;
    liveTimerTick();
    liveTimerEl.hidden = false;
    liveTimerId = setInterval(liveTimerTick, 500);
  } else if (hostView.hidden && liveTimerId) {
    clearInterval(liveTimerId);
    liveTimerId = 0;
    liveTimerStart = 0;
    liveTimerEl.hidden = true;
  }
}

new MutationObserver(liveTimerSync).observe(hostView, { attributes: true, attributeFilter: ["hidden"] });
liveTimerSync();

function closeQr() {
  $("qrDialog").hidden = true;
  $("qrBackdrop").hidden = true;
}

const qrIcon = new Image();
qrIcon.src = "icone.png";

function qrWithIcon(url) {
  const qr = qrcode(0, "H");
  qr.addData(url);
  qr.make();
  const cell = 8;
  const margin = cell * 4;
  const count = qr.getModuleCount();
  const size = count * cell + margin * 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#000";
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) ctx.fillRect(margin + c * cell, margin + r * cell, cell, cell);
    }
  }
  if (qrIcon.complete && qrIcon.naturalWidth) {
    const icon = Math.round(count * cell * 0.22);
    const mid = size / 2;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(mid, mid, icon / 2 + cell / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(qrIcon, mid - icon / 2, mid - icon / 2, icon, icon);
  }
  return canvas.toDataURL("image/png");
}

function openQr() {
  $("qrImg").src = qrWithIcon(roomUrl());
  $("qrBackdrop").hidden = false;
  $("qrDialog").hidden = false;
  $("qrClose").focus();
}

$("showQr").addEventListener("click", openQr);
$("qrClose").addEventListener("click", closeQr);
$("qrBackdrop").addEventListener("click", closeQr);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("qrDialog").hidden) closeQr();
});
new MutationObserver(() => {
  if (hostView.hidden) closeQr();
}).observe(hostView, { attributes: true, attributeFilter: ["hidden"] });

const qrCanCopy = !!(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write);
$("qrCopy").hidden = !qrCanCopy;

function qrPngBlob() {
  return new Promise((resolve) => {
    const img = $("qrImg");
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d").drawImage(img, 0, 0);
    canvas.toBlob(resolve, "image/png");
  });
}

$("qrCopy").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  let key = "copied";
  try {
    const blob = await qrPngBlob();
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  } catch (err) {
    key = "qrCopyFail";
  }
  btn.textContent = t(key);
  setTimeout(() => { btn.textContent = t("qrCopy"); }, 1500);
});

$("visBtn").addEventListener("click", () => setRoomPriv(!isPriv));

const params = new URLSearchParams(location.search);
const roomParam = params.get("sala");
const resumed = tryRes(roomParam ? roomParam.toUpperCase().slice(0, 6) : "");
if (roomParam && !resumed) {
  const linkCode = roomParam.toUpperCase().slice(0, 6);
  $("codeInput").value = linkCode;
  if ($("nick").value.trim()) {
    joinRoom(linkCode);
  } else {
    setSt($("homeStatus"), "nickToJoin");
    $("nick").focus();
  }
}

$("gifBtn").addEventListener("click", () => {
  if ($("gifBox").hidden) {
    openGifBox();
  } else {
    closeGifBox();
  }
});
$("gifQuery").addEventListener("input", () => {
  clearTimeout(gifTimer);
  gifTimer = setTimeout(loadGifs, 450);
});
$("gifsToggle").addEventListener("change", (e) => {
  gifsOn = e.target.checked;
  viewers.forEach((v) => {
    if (v.conn.open) v.conn.send({ gifs: gifsOn });
  });
  syncSucc();
  saveHS(false);
});
