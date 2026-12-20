(function () {
  const REPO = "Cross-creative/easy_screen";
  const PAGE = "https://github.com/" + REPO + "/releases";
  const KEY = "desktopRelease";
  const TTL = 60 * 60 * 1000;
  const gh = document.getElementById("ghLink");
  const win = document.getElementById("winLink");
  let ver = "";

  function native() {
    const d = window.easyScreenDesktop;
    const cap = window.Capacitor;
    if (d && d.isDesktop) return true;
    return !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  }

  function labels() {
    if (gh) {
      const s = t("dockGithub");
      gh.title = s;
      gh.setAttribute("aria-label", s);
    }
    if (win) {
      const s = ver ? t("dockWinVer", { v: ver }) : t("dockWin");
      win.title = s;
      win.setAttribute("aria-label", s);
    }
  }

  window.dockLabels = labels;

  function readCache() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || "null");
      if (o && typeof o.url === "string" && o.url.indexOf("https://github.com/") === 0) return o;
    } catch (e) {}
    return null;
  }

  function apply(o) {
    if (!win || !o) return;
    win.href = o.url;
    ver = o.ver || "";
    labels();
  }

  function pick(list) {
    for (const r of list) {
      if (!r || r.draft || r.prerelease) continue;
      const a = (r.assets || []).find((x) => /\.exe$/i.test(x.name || ""));
      if (!a) continue;
      const m = /(\d+(?:\.\d+)+)/.exec(a.name);
      return { url: r.html_url, ver: m ? m[1] : "", at: Date.now() };
    }
    return null;
  }

  async function load() {
    const cached = readCache();
    if (cached) apply(cached);
    if (cached && Date.now() - cached.at < TTL) return;
    try {
      const res = await fetch("https://api.github.com/repos/" + REPO + "/releases?per_page=30", { headers: { Accept: "application/vnd.github+json" } });
      if (!res.ok) throw new Error("http");
      const o = pick(await res.json());
      if (!o) return;
      try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {}
      apply(o);
    } catch (e) {
      if (!cached && win) win.href = PAGE;
    }
  }

  if (win && native()) win.hidden = true;
  labels();
  if (win && !win.hidden) load();
})();
