const PASS_MAX = 32;
const PASS_TRIES = 5;
const PASS_WAIT = 90000;
const PASS_LOCK = 5 * 60 * 1000;
const PASS_PEND = 16;
const passPend = new Map();
const passFails = new Map();
let roomPass = "";
let vPass = "";
let vPassCode = "";

function cleanPass(v) {
  return typeof v === "string" ? v.trim().slice(0, PASS_MAX) : "";
}

function passKeys(ctx) {
  return [ctx.vid && "vid:" + ctx.vid, ctx.ip && "ip:" + ctx.ip].filter(Boolean);
}

function passLocked(ctx) {
  return passKeys(ctx).some((k) => {
    const f = passFails.get(k);
    if (f && f.until <= Date.now()) passFails.delete(k);
    return !!f && f.until > Date.now() && f.n >= PASS_TRIES;
  });
}

function passFailed(ctx) {
  passKeys(ctx).forEach((k) => {
    const f = passFails.get(k);
    passFails.set(k, { n: f && f.until > Date.now() ? f.n + 1 : 1, until: Date.now() + PASS_LOCK });
  });
}

function needPass(ctx) {
  return !!roomPass && !(ctx.vid && allowed.has(ctx.vid));
}

function dropPass(id) {
  const p = passPend.get(id);
  if (!p) return;
  clearTimeout(p.timer);
  passPend.delete(id);
}

function clearPass() {
  passPend.forEach((p) => {
    clearTimeout(p.timer);
    if (p.conn.open) p.conn.send({ closed: true });
    p.conn.close();
  });
  passPend.clear();
  passFails.clear();
  roomPass = "";
}

function askPass(conn, ctx) {
  if (passLocked(ctx)) return bounce(conn, { passLocked: true });
  if (passPend.size >= PASS_PEND) return bounce(conn, { busy: true });
  const timer = setTimeout(() => {
    passPend.delete(conn.peer);
    bounce(conn, { passTimeout: true });
  }, PASS_WAIT);
  passPend.set(conn.peer, { conn, ctx, timer });
  conn.send({ askPass: true });
}

function onPass(conn, d) {
  const p = passPend.get(conn.peer);
  if (!p) return false;
  if (!d || typeof d !== "object" || typeof d.pass !== "string") return true;
  if (passLocked(p.ctx)) {
    dropPass(conn.peer);
    bounce(conn, { passLocked: true });
    return true;
  }
  if (roomPass && cleanPass(d.pass) !== roomPass) {
    passFailed(p.ctx);
    if (passLocked(p.ctx)) {
      dropPass(conn.peer);
      bounce(conn, { passLocked: true });
    } else {
      conn.send({ askPass: true, retry: true });
    }
    return true;
  }
  dropPass(conn.peer);
  passKeys(p.ctx).forEach((k) => passFails.delete(k));
  enterRoom(conn, p.ctx);
  return true;
}

function setRoomPass(v) {
  const next = cleanPass(v);
  $("roomPass").value = next;
  if (!hosting || next === roomPass) return;
  roomPass = next;
  if (roomPass) {
    allowed.clear();
    viewers.forEach((o) => {
      if (o.vid) allowed.add(o.vid);
    });
  }
  passFails.clear();
  syncSucc();
  saveHS(false);
}

function openPassDialog(retryAsk) {
  closeViewPanel();
  closeChat();
  clearTimeout(vTimer);
  setT($("viewOverlay"), "passWaiting");
  $("passError").hidden = !retryAsk;
  $("passBackdrop").hidden = false;
  $("passDialog").hidden = false;
  $("passInput").value = "";
  $("passInput").focus();
}

function closePassDialog() {
  $("passDialog").hidden = true;
  $("passBackdrop").hidden = true;
}

function sendPass(value) {
  if (!vConn || !vConn.open) return;
  vPass = value;
  vPassCode = joinCode;
  vConn.send({ pass: value });
  closePassDialog();
  setT($("viewOverlay"), "connecting");
  armNoVideo(peer);
}

function viewerAskPass(retryAsk) {
  if (!retryAsk && vPass && vPassCode === joinCode) return sendPass(vPass);
  if (retryAsk) vPass = "";
  openPassDialog(retryAsk);
}

function submitPass() {
  const v = cleanPass($("passInput").value);
  if (!v) {
    $("passInput").focus();
    return;
  }
  sendPass(v);
}

$("passConfirm").addEventListener("click", submitPass);
$("passInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") submitPass();
});
$("passCancel").addEventListener("click", leaveRoom);
$("roomPass").addEventListener("change", (e) => setRoomPass(e.target.value));
