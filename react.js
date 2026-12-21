const REACTS = ["👍", "❤️", "😂", "😮", "👏", "🎉"];
const REACT_GAP = 700;
const REACT_MAX = 30;
let lastReactSent = 0;

function validReact(i) {
  return Number.isInteger(i) && i >= 0 && i < REACTS.length;
}

function showReact(i, nick) {
  if (!validReact(i)) return;
  const stage = $(hosting ? "hostStage" : "viewStage");
  const fs = document.fullscreenElement;
  const box = fs && stage.contains(fs) ? fs : stage;
  if (box.querySelectorAll(".react").length >= REACT_MAX) return;
  const el = document.createElement("div");
  el.className = "react";
  el.style.left = 8 + Math.random() * 74 + "%";
  const icon = document.createElement("span");
  icon.className = "react-icon";
  icon.textContent = REACTS[i];
  const name = document.createElement("span");
  name.className = "react-name";
  name.textContent = cleanNick(nick);
  el.append(icon, name);
  box.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function broadcastReact(i, nick) {
  showReact(i, nick);
  viewers.forEach((o) => {
    if (o.conn.open) o.conn.send({ react: i, nick: nick });
  });
}

function hostReact(v, i) {
  const now = Date.now();
  if (v.muted || !validReact(i) || now - (v.lastReact || 0) < REACT_GAP) return;
  v.lastReact = now;
  broadcastReact(i, v.nick);
}

function sendReact(i) {
  const now = Date.now();
  if (now - lastReactSent < REACT_GAP) return;
  lastReactSent = now;
  if (hosting) return broadcastReact(i, myNick);
  if (!chatMute && vLive && vConn && vConn.open) vConn.send({ react: i });
}

[["reactHostBtn", "reactPopHost"], ["reactViewBtn", "reactPopView"]].forEach((pair) => {
  const btn = $(pair[0]);
  const pop = $(pair[1]);
  REACTS.forEach((emoji, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = emoji;
    b.addEventListener("click", () => sendReact(i));
    pop.appendChild(b);
  });
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleAudioPop(pair[1]);
  });
  pop.addEventListener("click", (e) => e.stopPropagation());
});
