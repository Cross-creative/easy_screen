const AN_OUT = 200;

function animOn() {
  return document.documentElement.dataset.anim !== "off" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function anPlay(el, frames, ms) {
  if (animOn() && el.animate) el.animate(frames, { duration: ms, easing: "cubic-bezier(.22, 1, .36, 1)" });
}

function anRemove(el) {
  if (!animOn()) {
    el.remove();
    return;
  }
  el.classList.remove("big");
  el.classList.add("leaving");
  setTimeout(() => el.remove(), AN_OUT);
}

function anHide(el) {
  if (!animOn()) {
    el.hidden = true;
    return;
  }
  el.classList.add("leaving");
  setTimeout(() => {
    el.classList.remove("leaving");
    el.hidden = true;
  }, AN_OUT);
}

function anGrow(el, from) {
  const to = el.getBoundingClientRect();
  if (!to.width || !to.height) return;
  anPlay(el, [
    { transformOrigin: "0 0", transform: "translate(" + (from.left - to.left) + "px, " + (from.top - to.top) + "px) scale(" + from.width / to.width + ", " + from.height / to.height + ")" },
    { transformOrigin: "0 0", transform: "none" }
  ], 300);
}

function anCopy(btn) {
  const svg = btn.querySelector("svg");
  if (!svg) return;
  anPlay(svg, [{ scale: 1, rotate: "0deg" }, { scale: 0.75, rotate: "-12deg" }, { scale: 1.3, rotate: "8deg" }, { scale: 1, rotate: "0deg" }], 500);
  anPlay(svg.querySelector("rect"), [{ translate: "0 0" }, { translate: "0 -4px" }, { translate: "0 1px" }, { translate: "0 0" }], 500);
  anPlay(svg.querySelector("path"), [{ strokeDasharray: "1 1", strokeDashoffset: 1 }, { strokeDasharray: "1 1", strokeDashoffset: 0 }], 500);
}

function anWatch(el, fn) {
  new MutationObserver(fn).observe(el, { childList: true, characterData: true, subtree: true });
}

document.querySelectorAll("#count, #viewCount, .unread").forEach((el) => {
  let last = el.textContent;
  anWatch(el, () => {
    if (el.textContent === last) return;
    last = el.textContent;
    anPlay(el, [{ scale: 1 }, { scale: 1.3 }, { scale: 1 }], 350);
  });
});

["homeStatus", "viewStatus", "hostStatus", "hostNote"].forEach((id) => {
  const el = $(id);
  let last = el.dataset.i18n;
  anWatch(el, () => {
    if (el.dataset.i18n === last) return;
    last = el.dataset.i18n;
    if (last) anPlay(el, [{ opacity: 0, translate: "0 6px" }, { opacity: 1, translate: "0 0" }], 300);
  });
});

["joinRequests", "shareRequests"].forEach((id) => {
  const box = $(id);
  let seen = new Set();
  new MutationObserver(() => {
    const now = new Set();
    box.querySelectorAll(".request").forEach((row) => {
      const key = row.textContent;
      now.add(key);
      if (!seen.has(key)) row.classList.add("an-new");
    });
    seen = now;
  }).observe(box, { childList: true });
});

$("visBtn").addEventListener("click", () => {
  anPlay($("visBtn").querySelector("svg"), [{ rotate: "0deg" }, { rotate: "360deg" }], 450);
  anPlay($("roomType"), [{ opacity: 0, translate: "0 -6px" }, { opacity: 1, translate: "0 0" }], 300);
});
