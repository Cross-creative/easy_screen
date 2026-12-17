let connPrev = null;
let connBusy = false;
let connLast = connEmpty();

function connEmpty() {
  return { rtt: null, loss: null, kbps: null, fps: null, jitter: null, down: false };
}

function connLevel(m) {
  if (m.down) return "bad";
  if (m.rtt === null && m.loss === null) return "idle";
  if ((m.rtt !== null && m.rtt > 400) || (m.loss !== null && m.loss > 8)) return "bad";
  if ((m.rtt !== null && m.rtt > 200) || (m.loss !== null && m.loss > 2) || (m.jitter !== null && m.jitter > 60)) return "warn";
  return "good";
}

const CONN_KEYS = { good: "connGood", warn: "connWarn", bad: "connBad", idle: "connIdle" };

async function connSample() {
  const pcs = [];
  inC.forEach((c) => {
    if (c.peerConnection) pcs.push(c.peerConnection);
  });
  if (vConn && vConn.peerConnection) pcs.push(vConn.peerConnection);
  const m = connEmpty();
  let bytes = 0;
  let lost = 0;
  let recv = 0;
  for (const pc of pcs) {
    let stats;
    try {
      stats = await pc.getStats();
    } catch (e) {
      continue;
    }
    stats.forEach((r) => {
      if (r.type === "candidate-pair" && r.state === "succeeded" && (r.nominated || r.selected) && typeof r.currentRoundTripTime === "number") {
        const ms = r.currentRoundTripTime * 1000;
        m.rtt = m.rtt === null ? ms : Math.max(m.rtt, ms);
      } else if (r.type === "inbound-rtp") {
        bytes += r.bytesReceived || 0;
        lost += Math.max(0, r.packetsLost || 0);
        recv += r.packetsReceived || 0;
        if (typeof r.jitter === "number") m.jitter = Math.max(m.jitter === null ? 0 : m.jitter, r.jitter * 1000);
        if ((r.kind || r.mediaType) === "video" && typeof r.framesPerSecond === "number") {
          m.fps = Math.max(m.fps === null ? 0 : m.fps, r.framesPerSecond);
        }
      }
    });
  }
  const now = performance.now();
  if (connPrev && now > connPrev.t && bytes >= connPrev.bytes && recv >= connPrev.recv && lost >= connPrev.lost) {
    m.kbps = ((bytes - connPrev.bytes) * 8) / (now - connPrev.t);
    const dl = lost - connPrev.lost;
    const dr = recv - connPrev.recv;
    m.loss = dl + dr > 0 ? (dl / (dl + dr)) * 100 : 0;
  }
  connPrev = pcs.length ? { t: now, bytes, lost, recv } : null;
  return m;
}

function connRow(label, value) {
  const row = document.createElement("div");
  row.className = "connrow";
  const a = document.createElement("span");
  a.textContent = label;
  const b = document.createElement("b");
  b.textContent = value;
  row.append(a, b);
  return row;
}

function connNum(v, digits) {
  return v.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function connFill(pop, level, m) {
  pop.textContent = "";
  const head = document.createElement("div");
  head.className = "connhead " + level;
  const dot = document.createElement("span");
  dot.className = "cdot";
  const txt = document.createElement("span");
  txt.textContent = t(CONN_KEYS[level]);
  head.append(dot, txt);
  pop.append(
    head,
    connRow(t("connLatency"), m.rtt !== null ? Math.round(m.rtt) + " ms" : "—"),
    connRow(t("connLoss"), m.loss !== null ? connNum(m.loss, 1) + " %" : "—"),
    connRow(t("connRate"), m.kbps !== null ? connNum(m.kbps / 1000, 1) + " Mbps" : "—"),
    connRow(t("connFps"), m.fps !== null ? String(Math.round(m.fps)) : "—"),
    connRow(t("connJitter"), m.jitter !== null ? Math.round(m.jitter) + " ms" : "—")
  );
}

function connRender(m) {
  const level = connLevel(m);
  const badge = $("connBadge");
  badge.className = "badge conn " + level;
  badge.setAttribute("aria-label", t(CONN_KEYS[level]));
  $("connLabel").textContent = m.down ? "…" : m.rtt !== null ? Math.round(m.rtt) + " ms" : "—";
  const pop = $("connPop");
  if (!pop.hidden) connFill(pop, level, m);
}

function connToggle(open) {
  const pop = $("connPop");
  pop.hidden = !open;
  $("connBadge").setAttribute("aria-expanded", open ? "true" : "false");
  if (open) connFill(pop, connLevel(connLast), connLast);
}

async function connTick() {
  if (hosting || viewerView.hidden) {
    if (connPrev || connLast.rtt !== null || connLast.down) {
      connPrev = null;
      connLast = connEmpty();
      connRender(connLast);
    }
    connToggle(false);
    return;
  }
  if (connBusy || document.hidden) return;
  connBusy = true;
  try {
    if (rtWait || (vConn && !vConn.open)) {
      connPrev = null;
      connLast = connEmpty();
      connLast.down = true;
    } else {
      connLast = await connSample();
    }
    connRender(connLast);
  } catch (e) {
  } finally {
    connBusy = false;
  }
}

function connLoop() {
  connTick().finally(() => setTimeout(connLoop, perfP().statMs <= 3000 ? 2000 : 3000));
}

$("connBadge").addEventListener("click", () => connToggle($("connPop").hidden));
$("connBadge").addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    connToggle($("connPop").hidden);
  }
});
document.addEventListener("click", (e) => {
  if (!$("connWrap").contains(e.target)) connToggle(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") connToggle(false);
});

connLoop();
