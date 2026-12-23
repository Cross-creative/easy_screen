const PLAYER_ICONS = {
  play: "M8 5v14l11-7z",
  pause: "M6 5h4v14H6zM14 5h4v14h-4z",
  volume: "M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.500-4z",
  muted: "M3 9v6h4l5 5V4L7 9H3zm12.400 0L14 10.400l1.600 1.600-1.600 1.600 1.400 1.400 1.600-1.600 1.600 1.600 1.400-1.400-1.600-1.600 1.600-1.600L18.600 9 17 10.600z",
  full: "M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z",
  save: "M11 4h2v9l3.500-3.500 1.400 1.400L12 16.800l-5.900-5.900 1.400-1.400L11 13zM5 18h14v2H5z"
};

function playerIcon(el, name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", PLAYER_ICONS[name]);
  svg.appendChild(path);
  el.textContent = "";
  el.appendChild(svg);
}

function playerTime(s) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  return Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
}

function videoPlayer(url, mime) {
  const make = (tag, cls) => {
    const el = document.createElement(tag);
    el.className = cls;
    return el;
  };
  const btn = (cls, icon, key) => {
    const el = make("button", cls);
    el.type = "button";
    el.setAttribute("aria-label", t(key));
    el.title = t(key);
    playerIcon(el, icon);
    return el;
  };
  const range = (cls, key, max) => {
    const el = make("input", cls);
    el.type = "range";
    el.min = "0";
    el.max = String(max);
    el.value = "0";
    el.setAttribute("aria-label", t(key));
    return el;
  };
  const root = make("div", "mediamsg vplayer paused");
  root.tabIndex = 0;
  const video = document.createElement("video");
  video.playsInline = true;
  video.preload = "metadata";
  video.src = url;
  const big = btn("vbig", "play", "playerPlay");
  const bar = make("div", "vbar");
  const seek = range("vseek", "playerSeek", 1000);
  const play = btn("vbtn", "play", "playerPlay");
  const time = make("span", "vtime");
  const mute = btn("vbtn", "volume", "playerMute");
  const volume = range("vvol", "playerVolume", 100);
  volume.value = "100";
  const save = make("a", "vbtn vsave");
  save.href = url;
  save.download = "video." + (mime === "video/webm" ? "webm" : "mp4");
  save.setAttribute("aria-label", t("playerSave"));
  save.title = t("playerSave");
  playerIcon(save, "save");
  const full = btn("vbtn", "full", "playerFull");
  const row = make("div", "vrow");
  row.append(play, time, mute, volume, save, full);
  bar.append(seek, row);
  root.append(video, big, bar);

  const fail = () => {
    if (root.classList.contains("noimage")) return;
    root.classList.add("noimage");
    const box = make("div", "vfail");
    const text = document.createElement("span");
    text.dataset.t = t("videoNoImage");
    const link = make("a", "vfailsave");
    link.href = url;
    link.download = "video." + (mime === "video/webm" ? "webm" : "mp4");
    link.dataset.t = t("playerSave");
    link.setAttribute("aria-label", t("playerSave"));
    box.append(text, link);
    root.insertBefore(box, bar);
  };
  video.addEventListener("error", fail);
  video.addEventListener("loadedmetadata", () => {
    if (!video.videoWidth) fail();
  });
  video.addEventListener("timeupdate", () => {
    if (video.paused || video.currentTime < 1.5 || document.hidden || !video.getVideoPlaybackQuality) return;
    if (!video.getVideoPlaybackQuality().totalVideoFrames && root.getClientRects().length) fail();
  });

  let idle = 0;
  const wake = () => {
    root.classList.remove("idle");
    clearTimeout(idle);
    idle = setTimeout(() => root.classList.add("idle"), 2000);
  };
  const paint = () => {
    const d = Number.isFinite(video.duration) ? video.duration : 0;
    const p = d ? video.currentTime / d : 0;
    seek.value = String(Math.round(p * 1000));
    seek.style.setProperty("--p", p * 100 + "%");
    time.dataset.t = playerTime(video.currentTime) + " / " + playerTime(d);
  };
  const sound = () => {
    const off = video.muted || video.volume === 0;
    playerIcon(mute, off ? "muted" : "volume");
    volume.value = String(off ? 0 : Math.round(video.volume * 100));
    volume.style.setProperty("--p", volume.value + "%");
  };
  const state = () => {
    root.classList.toggle("paused", video.paused);
    playerIcon(play, video.paused ? "play" : "pause");
    play.title = t(video.paused ? "playerPlay" : "playerPause");
    play.setAttribute("aria-label", play.title);
    wake();
  };
  const toggle = () => {
    if (!video.paused) return video.pause();
    document.querySelectorAll(".vplayer video").forEach((v) => v !== video && v.pause());
    video.play().catch(() => {});
  };

  video.addEventListener("loadedmetadata", () => {
    if (video.duration === Infinity) {
      video.addEventListener("seeked", () => { video.currentTime = 0; }, { once: true });
      video.currentTime = 1e7;
    }
    paint();
  });
  ["timeupdate", "durationchange", "seeked"].forEach((e) => video.addEventListener(e, paint));
  ["play", "pause", "ended"].forEach((e) => video.addEventListener(e, state));
  video.addEventListener("volumechange", sound);
  video.addEventListener("click", toggle);
  video.addEventListener("dblclick", () => full.click());
  big.addEventListener("click", toggle);
  play.addEventListener("click", toggle);
  mute.addEventListener("click", () => {
    if (video.volume === 0) video.volume = 1;
    else video.muted = !video.muted;
  });
  volume.addEventListener("input", () => {
    video.volume = volume.value / 100;
    video.muted = false;
  });
  seek.addEventListener("input", () => {
    if (Number.isFinite(video.duration)) video.currentTime = (seek.value / 1000) * video.duration;
    seek.style.setProperty("--p", seek.value / 10 + "%");
  });
  full.addEventListener("click", () => {
    if (document.fullscreenElement === root) document.exitFullscreen();
    else if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
  });
  let away = 0;
  const show = () => {
    clearTimeout(away);
    root.classList.remove("away");
  };
  const hide = () => {
    clearTimeout(away);
    away = setTimeout(() => {
      if (root.matches(":active")) return hide();
      root.classList.add("away");
    }, 500);
  };
  if (matchMedia("(hover: hover)").matches) root.classList.add("away");
  root.addEventListener("pointerenter", show);
  root.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse") hide();
  });
  root.addEventListener("pointermove", () => {
    show();
    wake();
  });
  root.addEventListener("pointerdown", () => {
    show();
    wake();
  });
  root.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || (e.target !== root && (e.key === " " || e.key === "Enter"))) return;
    if (e.key === " " || e.key === "k") toggle();
    else if (e.key === "ArrowRight") video.currentTime += 5;
    else if (e.key === "ArrowLeft") video.currentTime -= 5;
    else if (e.key === "m") mute.click();
    else if (e.key === "f") full.click();
    else return;
    e.preventDefault();
    wake();
    show();
    if (!root.matches(":hover")) hide();
  });
  paint();
  sound();
  return root;
}
