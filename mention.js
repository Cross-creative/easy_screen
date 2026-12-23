let replyTo = null;
let pinged = false;
let atPick = 0;
let atList = [];
let atFrom = -1;

function quoteKind(m) {
  if (m.gif) return "gif";
  if (m.media) return m.media.mime.startsWith("video/") ? "video" : "image";
  return "";
}

function quoteOf(id) {
  if (!Number.isInteger(id)) return null;
  const m = chatBuf.find((x) => x.id === id);
  if (!m) return null;
  return { id: m.id, nick: m.nick, text: m.text.slice(0, 80), kind: quoteKind(m) };
}

function validQuote(q) {
  if (!q || !Number.isInteger(q.id) || typeof q.nick !== "string" || typeof q.text !== "string") return null;
  return {
    id: q.id,
    nick: cleanNick(q.nick),
    text: q.gone ? "" : q.text.slice(0, 80),
    kind: ["gif", "image", "video"].includes(q.kind) ? q.kind : "",
    gone: !!q.gone
  };
}

function quoteLabel(q) {
  if (q.gone) return t("replyGone");
  if (q.text) return q.text;
  return q.kind === "gif" ? "GIF" : q.kind === "video" ? t("replyVideo") : t("replyImage");
}

function chatNames() {
  const who = hosting ? whoList() : roomWho;
  const out = [];
  who.forEach((x) => {
    if (x.n && !out.includes(x.n)) out.push(x.n);
  });
  return out;
}

function mentionFill(body, text) {
  const names = chatNames().concat(myNick || []).filter(Boolean).sort((a, b) => b.length - a.length);
  const low = text.toLowerCase();
  let hit = false;
  let last = 0;
  const urls = linkRanges(text);
  body.textContent = "";
  for (let i = low.indexOf("@"); i >= 0; i = low.indexOf("@", i + 1)) {
    if (urls.some((u) => i >= u.start && i < u.end)) continue;
    if (i < last || (i > 0 && /[\p{L}\p{N}_]/u.test(text[i - 1]))) continue;
    const n = names.find((x) => low.startsWith(x.toLowerCase(), i + 1) && !/[\p{L}\p{N}_]/u.test(text[i + 1 + x.length] || ""));
    if (!n) continue;
    const span = document.createElement("span");
    span.className = "at";
    span.textContent = text.slice(i, i + 1 + n.length);
    if (myNick && n.toLowerCase() === myNick.toLowerCase()) hit = true;
    body.append(text.slice(last, i), span);
    last = i + 1 + n.length;
  }
  body.append(text.slice(last));
  linkFill(body);
  return hit;
}

function replyDecorate(row, body, m, old) {
  let toMe = mentionFill(body, " " + m.text.slice(0, MSG_MAX));
  const q = validQuote(m.re);
  if (q) {
    const box = document.createElement("button");
    box.type = "button";
    box.className = "quote";
    box.dataset.re = String(q.id);
    box.dataset.t = q.nick + ": " + quoteLabel(q);
    box.setAttribute("aria-label", box.dataset.t);
    box.addEventListener("click", () => quoteJump(q.id));
    row.insertBefore(box, row.firstChild);
    if (!q.gone && myNick && q.nick === myNick) toMe = true;
  }
  if (Number.isInteger(m.id)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mini replybtn";
    btn.title = t("reply");
    btn.setAttribute("aria-label", t("reply"));
    btn.addEventListener("click", () => replyStart(m));
    body.after(btn);
    row.querySelector("strong").addEventListener("click", () => mentionInsert(m.nick));
  }
  if (!toMe || m.nick === myNick) return;
  row.classList.add("tome");
  if (old) return;
  if (!$("chatPanel").classList.contains("open")) pinged = true;
  notify("mention", t("mentionTitle", { name: m.nick }), m.text.slice(0, 120) || quoteLabel({ text: "", kind: quoteKind(m) }));
}

function quoteJump(id) {
  const row = $("chatList").querySelector('.msg[data-id="' + id + '"]');
  if (!row) return;
  row.scrollIntoView({ block: "center" });
  row.classList.add("flash");
  setTimeout(() => row.classList.remove("flash"), 1200);
}

function quoteGone(id) {
  $("chatList").querySelectorAll('.quote[data-re="' + id + '"]').forEach((box) => {
    box.dataset.t = box.dataset.t.slice(0, box.dataset.t.indexOf(": ") + 2) + t("replyGone");
    box.setAttribute("aria-label", box.dataset.t);
  });
  chatBuf.forEach((m) => {
    if (m.re && m.re.id === id) {
      m.re.gone = true;
      m.re.text = "";
    }
  });
  if (replyTo && replyTo.id === id) replyClear();
}

function replyStart(m) {
  if (chatMute) return;
  replyTo = { id: m.id };
  setT($("replyText"), "replyingTo", { name: m.nick });
  $("replyBar").hidden = false;
  $("chatInput").focus();
}

function replyClear() {
  replyTo = null;
  $("replyBar").hidden = true;
}

function mentionInsert(nick) {
  const input = $("chatInput");
  if (input.disabled || nick === myNick) return;
  const v = input.value;
  input.value = (v && !v.endsWith(" ") ? v + " " : v) + "@" + nick + " ";
  input.focus();
}

function atClose() {
  atList = [];
  atFrom = -1;
  $("atBox").hidden = true;
  $("atBox").textContent = "";
}

function atChoose(i) {
  const input = $("chatInput");
  const end = input.selectionStart;
  const word = "@" + atList[i] + " ";
  input.value = (input.value.slice(0, atFrom) + word + input.value.slice(end)).slice(0, MSG_MAX);
  input.setSelectionRange(atFrom + word.length, atFrom + word.length);
  atClose();
  input.focus();
}

function atDraw() {
  const box = $("atBox");
  box.textContent = "";
  atList.forEach((n, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = n;
    b.className = i === atPick ? "on" : "";
    b.addEventListener("pointerdown", (e) => e.preventDefault());
    b.addEventListener("click", () => atChoose(i));
    box.appendChild(b);
  });
  box.hidden = !atList.length;
}

function atUpdate() {
  const input = $("chatInput");
  const head = input.value.slice(0, input.selectionStart);
  const at = head.lastIndexOf("@");
  if (at < 0 || (at > 0 && head[at - 1] !== " ")) return atClose();
  const q = head.slice(at + 1).toLowerCase();
  atList = chatNames().filter((n) => n !== myNick && n.toLowerCase().startsWith(q)).slice(0, 6);
  atFrom = at;
  atPick = 0;
  atDraw();
}

$("chatInput").addEventListener("input", atUpdate);
$("chatInput").addEventListener("click", atUpdate);
$("chatInput").addEventListener("blur", atClose);
$("replyCancel").addEventListener("click", replyClear);
$("chatPanel").addEventListener("keydown", (e) => {
  if (e.target !== $("chatInput") || e.isComposing) return;
  if (atList.length) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      atPick = (atPick + (e.key === "ArrowDown" ? 1 : atList.length - 1)) % atList.length;
      atDraw();
    } else if (e.key === "Enter" || e.key === "Tab") {
      atChoose(atPick);
    } else if (e.key === "Escape") {
      atClose();
    } else {
      return;
    }
  } else if (e.key === "Escape" && replyTo) {
    replyClear();
  } else {
    return;
  }
  e.preventDefault();
  e.stopPropagation();
}, true);
