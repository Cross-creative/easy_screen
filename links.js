const LINK_KEY = "trustedLinks";
const LINK_MAX = 200;
let linkPending = "";
let linkFrom = null;

function linkList() {
  try {
    const a = JSON.parse(localStorage.getItem(LINK_KEY) || "[]");
    return Array.isArray(a) ? a.filter((x) => typeof x === "string") : [];
  } catch (e) {
    return [];
  }
}

function linkRanges(text) {
  const out = [];
  const re = /(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;
  let m;
  while ((m = re.exec(text))) {
    let raw = m[0].replace(/[.,;:!?]+$/, "");
    while (/[)\]}]$/.test(raw)) {
      const close = raw[raw.length - 1];
      const open = close === ")" ? "(" : close === "]" ? "[" : "{";
      if (raw.split(close).length <= raw.split(open).length) break;
      raw = raw.slice(0, -1).replace(/[.,;:!?]+$/, "");
    }
    try {
      const u = new URL(/^www\./i.test(raw) ? "https://" + raw : raw);
      if (u.username || u.password || !u.hostname.includes(".")) continue;
      out.push({ start: m.index, end: m.index + raw.length, url: u.href });
    } catch (e) {}
  }
  return out;
}

function linkFill(body) {
  [...body.childNodes].forEach((node) => {
    if (node.nodeType !== Node.TEXT_NODE) return;
    const text = node.textContent;
    const found = linkRanges(text);
    if (!found.length) return;
    const parts = [];
    let last = 0;
    found.forEach((f) => {
      const a = document.createElement("a");
      a.className = "chatlink";
      a.tabIndex = 0;
      a.setAttribute("role", "link");
      a.textContent = text.slice(f.start, f.end);
      a.title = f.url;
      a.addEventListener("click", () => linkAsk(f.url, a));
      a.addEventListener("keydown", (e) => {
        if (e.key === "Enter") linkAsk(f.url, a);
      });
      parts.push(text.slice(last, f.start), a);
      last = f.end;
    });
    parts.push(text.slice(last));
    node.replaceWith(...parts);
  });
}

function linkOpen(url) {
  window.open(url, "_blank", "noopener,noreferrer");
}

function linkClose() {
  $("linkDialog").hidden = true;
  $("linkBackdrop").hidden = true;
  linkPending = "";
  if (linkFrom && linkFrom.isConnected) linkFrom.focus();
}

function linkAsk(url, from) {
  if (linkList().includes(url)) return linkOpen(url);
  linkPending = url;
  linkFrom = from;
  $("linkUrl").textContent = url;
  $("linkSkip").checked = false;
  $("linkBackdrop").hidden = false;
  $("linkDialog").hidden = false;
  $("linkNo").focus();
}

$("linkNo").addEventListener("click", linkClose);
$("linkBackdrop").addEventListener("click", linkClose);
$("linkYes").addEventListener("click", () => {
  const url = linkPending;
  if (!url) return;
  if ($("linkSkip").checked) {
    try {
      localStorage.setItem(LINK_KEY, JSON.stringify(linkList().concat(url).slice(-LINK_MAX)));
    } catch (e) {}
  }
  linkClose();
  linkOpen(url);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("linkDialog").hidden) linkClose();
});
