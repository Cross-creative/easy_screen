(function () {
  "use strict";

  var ICE_SERVERS = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ];

  function readInviteTurnServers() {
    try {
      var hash = window.location.hash || "";
      if (!hash || hash.length > 4096) return [];
      var params = new URLSearchParams(hash.slice(1));
      var encoded = params.get("es-turn");
      if (!encoded || encoded.length > 3000) return [];
      var normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
      while (normalized.length % 4) normalized += "=";
      var parsed = JSON.parse(atob(normalized));
      if (!Array.isArray(parsed) || parsed.length > 4) return [];
      var valid = parsed.filter(function (item) {
        if (!item || typeof item.urls !== "string" || typeof item.username !== "string" || !item.username.length || item.username.length > 128 ||
          typeof item.credential !== "string" || !item.credential.length || item.credential.length > 256) return false;
        var match = item.urls.match(/^turn:(\d{1,3}(?:\.\d{1,3}){3}):3478\?transport=(?:udp|tcp)$/);
        if (!match) return false;
        var octets = match[1].split(".").map(Number);
        if (!octets.every(function (part) { return part >= 0 && part <= 255; })) return false;
        return octets[0] > 0 && octets[0] < 224 && octets[0] !== 127 && !(octets[0] === 169 && octets[1] === 254);
      });
      if (valid.length) {
        params.delete("es-turn");
        var rest = params.toString();
        history.replaceState(null, "", location.pathname + location.search + (rest ? "#" + rest : ""));
      }
      return valid;
    } catch (e) { return []; }
  }

  var INVITE_TURN_SERVERS = readInviteTurnServers();

  function installIce() {
    var Original = window.Peer;
    if (typeof Original !== "function" || Original.__tfWrapped) return;
    function Wrapped(a, b) {
      var id = typeof a === "string" ? a : undefined;
      var source = typeof a === "object" && a ? a : b || {};
      var opts = Object.assign({}, source);
      var previousConfig = source.config && typeof source.config === "object" ? source.config : {};
      var previousServers = Array.isArray(previousConfig.iceServers) ? previousConfig.iceServers : [];
      var extra = [];
      var desktop = window.easyScreenDesktop;
      if (desktop && desktop.isDesktop && typeof desktop.turnIceConfig === "function") {
        try { extra = desktop.turnIceConfig() || []; } catch (e) { extra = []; }
      }
      var servers = ICE_SERVERS.concat(previousServers, INVITE_TURN_SERVERS, Array.isArray(extra) ? extra : []);
      var seen = Object.create(null);
      servers = servers.filter(function (item) {
        if (!item || !item.urls) return false;
        var key = String(item.urls) + "|" + String(item.username || "");
        if (seen[key]) return false;
        seen[key] = true;
        return true;
      });
      opts.config = Object.assign({}, previousConfig, { iceServers: servers });
      return id !== undefined ? new Original(id, opts) : new Original(opts);
    }
    Wrapped.prototype = Original.prototype;
    Wrapped.__tfWrapped = true;
    Object.keys(Original).forEach(function (k) {
      try { Wrapped[k] = Original[k]; } catch (e) {}
    });
    window.Peer = Wrapped;
  }

  installIce();

  var cap = window.Capacitor;
  var isWebView = /; wv\)/.test(navigator.userAgent || "");
  var isNative = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  if (!isNative && !(cap && isWebView)) return;
  window.addEventListener("pagehide", function (e) { e.stopImmediatePropagation(); }, true);

  var PT = (navigator.language || "pt").toLowerCase().indexOf("pt") === 0;
  var TXT = {
    audioOld: PT ? "Áudio do sistema indisponível: precisa do Android 10 ou superior." : "System audio unavailable: needs Android 10 or newer.",
    audioDenied: PT ? "Áudio não compartilhado: permissão do microfone negada." : "Audio not shared: microphone permission denied."
  };

  function plugin() {
    return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.ScreenCapture;
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:84px;transform:translateX(-50%);max-width:88vw;padding:10px 16px;border-radius:12px;background:rgba(20,20,24,.94);color:#fff;font:500 14px/1.35 system-ui,sans-serif;z-index:99999;text-align:center;box-shadow:0 4px 16px rgba(0,0,0,.35)";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 2000);
  }

  var css = [
    "html{-webkit-tap-highlight-color:transparent;-webkit-text-size-adjust:100%}",
    "body{padding-top:env(safe-area-inset-top,0px)}",
    "main{padding:16px 12px calc(96px + env(safe-area-inset-bottom,0px))}",
    "button,select,input[type=text],input[type=number]{min-height:48px;font-size:16px}",
    "button.mini{min-height:40px;padding:6px 12px}",
    ".ibtn{width:50px;height:50px;border-radius:14px}",
    ".ibtn svg{width:26px;height:26px}",
    ".bar{gap:10px;flex-wrap:wrap}",
    ".row{gap:12px}",
    ".gear{width:54px;height:54px;right:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px))}",
    ".gear svg{width:28px;height:28px}",
    ".chat-form{padding-bottom:calc(12px + env(safe-area-inset-bottom,0px))}",
    ".panel-body{padding-bottom:calc(18px + env(safe-area-inset-bottom,0px))}",
    ".stage{border-radius:12px}",
    "@media (max-width:640px){.panel{width:100vw}.dialog{width:94vw}.grid{grid-template-columns:1fr}}",
    "@media (orientation:portrait){.stage{aspect-ratio:auto;height:58vh;min-height:260px}}",
    ".check input[type=checkbox],.check input[type=radio]{width:22px;height:22px}",
    ".badge{padding:8px 14px}",
    ".person{gap:8px;flex-wrap:wrap}"
  ].join("\n");
  var style = document.createElement("style");
  style.id = "tf-mobile";
  style.textContent = css;
  document.head.appendChild(style);

  var current = null;
  var listening = false;
  var sessionSeq = 0;

  function pick(x) {
    if (x === undefined || x === null) return 0;
    if (typeof x === "number") return x;
    return x.max || x.ideal || x.exact || x.min || 0;
  }

  function concat(a, b) {
    if (!a.length) return b;
    var out = new Uint8Array(a.length + b.length);
    out.set(a, 0);
    out.set(b, a.length);
    return out;
  }

  function teardown(S) {
    if (!S || S.dead) return;
    S.dead = true;
    try { S.ac.abort(); } catch (e) {}
    clearInterval(S.timer);
    if (S.latest && S.latest.close) { try { S.latest.close(); } catch (e) {} }
    S.latest = null;
    if (S.audioCtx) { try { S.audioCtx.close(); } catch (e) {} }
  }

  function ensureListener() {
    if (listening) return;
    var P = plugin();
    if (!P || !P.addListener) return;
    listening = true;
    P.addListener("stopped", function (ev) {
      var S = current;
      if (!S || S.native !== (ev && ev.session)) return;
      current = null;
      teardown(S);
      try { S.origStop.call(S.track); } catch (e) {}
      try { S.track.dispatchEvent(new Event("ended")); } catch (e) {}
      if (S.audioTrack) { try { S.audioTrack.stop(); } catch (e) {} }
    });
  }

  function startTimer(S) {
    clearInterval(S.timer);
    S.timer = setInterval(function () {
      if (S.dead || !S.latest) return;
      var b = S.latest;
      if (S.canvas.width !== b.width || S.canvas.height !== b.height) {
        S.canvas.width = b.width;
        S.canvas.height = b.height;
      }
      S.ctx.drawImage(b, 0, 0);
    }, Math.round(1000 / S.fps));
  }

  async function pumpVideo(S) {
    var res = await fetch("/__screen", { signal: S.ac.signal, cache: "no-store" });
    var reader = res.body.getReader();
    var buf = new Uint8Array(0);
    var busy = false;
    var pending = null;
    function decode(jpg) {
      busy = true;
      createImageBitmap(new Blob([jpg], { type: "image/jpeg" })).then(function (bmp) {
        if (S.dead) { bmp.close(); return; }
        var old = S.latest;
        S.latest = bmp;
        if (old && old.close) old.close();
      }).catch(function () {}).then(function () {
        busy = false;
        if (pending) {
          var next = pending;
          pending = null;
          decode(next);
        }
      });
    }
    while (true) {
      var r = await reader.read();
      if (r.done) break;
      buf = concat(buf, r.value);
      while (buf.length >= 4) {
        var len = ((buf[0] << 24) | (buf[1] << 16) | (buf[2] << 8) | buf[3]) >>> 0;
        if (buf.length < 4 + len) break;
        var jpg = buf.slice(4, 4 + len);
        buf = buf.slice(4 + len);
        if (busy) pending = jpg; else decode(jpg);
      }
    }
  }

  async function pumpAudio(S) {
    var res = await fetch("/__audio", { signal: S.ac.signal, cache: "no-store" });
    var reader = res.body.getReader();
    var rest = new Uint8Array(0);
    var cursor = 0;
    while (true) {
      var r = await reader.read();
      if (r.done) break;
      var data = concat(rest, r.value);
      var usable = data.length - (data.length % 4);
      rest = data.slice(usable);
      if (!usable) continue;
      var frames = usable / 4;
      var ab = S.audioCtx.createBuffer(2, frames, 48000);
      var left = ab.getChannelData(0);
      var right = ab.getChannelData(1);
      var view = new DataView(data.buffer, data.byteOffset, usable);
      for (var i = 0; i < frames; i++) {
        left[i] = view.getInt16(i * 4, true) / 32768;
        right[i] = view.getInt16(i * 4 + 2, true) / 32768;
      }
      var now = S.audioCtx.currentTime;
      if (cursor < now + 0.02) cursor = now + 0.09;
      if (cursor > now + 0.6) continue;
      var src = S.audioCtx.createBufferSource();
      src.buffer = ab;
      src.connect(S.audioDest);
      src.start(cursor);
      cursor += ab.duration;
    }
  }

  async function getDisplayMedia(constraints) {
    var P = plugin();
    if (!P) throw new DOMException("Not supported", "NotSupportedError");
    ensureListener();
    constraints = constraints || {};
    var v = typeof constraints.video === "object" && constraints.video ? constraints.video : {};
    var w = pick(v.width) || 1280;
    var h = pick(v.height) || 720;
    var fps = Math.max(5, Math.min(30, pick(v.frameRate) || 15));
    var wantAudio = !!constraints.audio;

    var info;
    try {
      info = await P.start({ width: w, height: h, fps: fps, audio: wantAudio });
    } catch (e) {
      throw new DOMException("Permission denied", "NotAllowedError");
    }

    var S = {
      id: ++sessionSeq,
      native: info.session,
      fps: fps,
      dead: false,
      canvas: document.createElement("canvas"),
      latest: null,
      ac: new AbortController(),
      timer: 0,
      audioCtx: null,
      audioDest: null,
      audioTrack: null
    };
    S.canvas.width = info.width;
    S.canvas.height = info.height;
    S.ctx = S.canvas.getContext("2d", { alpha: false });
    S.ctx.fillStyle = "#000";
    S.ctx.fillRect(0, 0, info.width, info.height);

    var stream = S.canvas.captureStream();
    S.stream = stream;
    S.track = stream.getVideoTracks()[0];
    S.origStop = S.track.stop;

    S.track.stop = function () {
      S.origStop.call(S.track);
      teardown(S);
      if (S.audioTrack) { try { S.audioTrack.stop(); } catch (e) {} }
      if (current === S) {
        current = null;
        try { P.stop(); } catch (e) {}
      }
    };

    S.track.applyConstraints = function (c) {
      c = c || {};
      var nw = pick(c.width) || w;
      var nh = pick(c.height) || h;
      var nf = Math.max(5, Math.min(30, pick(c.frameRate) || S.fps));
      if (current === S) {
        w = nw;
        h = nh;
        S.fps = nf;
        startTimer(S);
        try { P.setQuality({ width: nw, height: nh, fps: nf }); } catch (e) {}
      }
      return Promise.resolve();
    };

    if (info.audio) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        S.audioCtx = new AC({ sampleRate: 48000 });
        S.audioDest = S.audioCtx.createMediaStreamDestination();
        S.audioTrack = S.audioDest.stream.getAudioTracks()[0];
        stream.addTrack(S.audioTrack);
        if (S.audioCtx.resume) S.audioCtx.resume();
      } catch (e) {
        S.audioCtx = null;
        S.audioTrack = null;
      }
    } else if (wantAudio) {
      toast(TXT.audioDenied);
    }

    var previous = current;
    current = S;
    if (previous) teardown(previous);

    startTimer(S);
    pumpVideo(S).catch(function () {});
    if (S.audioCtx) pumpAudio(S).catch(function () {});
    return stream;
  }

  if (!navigator.mediaDevices) {
    try { Object.defineProperty(navigator, "mediaDevices", { value: {}, configurable: true }); } catch (e) {}
  }
  if (navigator.mediaDevices && !navigator.mediaDevices.getDisplayMedia) {
    navigator.mediaDevices.getDisplayMedia = getDisplayMedia;
  }

  document.addEventListener("DOMContentLoaded", function () {
    var P = plugin();
    if (!P || !P.getInfo) return;
    P.getInfo().then(function (info) {
      if (info && info.audio === false) {
        ["audio", "viewAudio"].forEach(function (id) {
          var el = document.getElementById(id);
          if (!el) return;
          el.checked = false;
          el.disabled = true;
          if (el.parentElement) el.parentElement.style.opacity = "0.45";
        });
        toast(TXT.audioOld);
      }
    }).catch(function () {});
  });
  var PERF_KEY = "tfPerfHide";
  var PERF_TXT = PT ? {
    title: "Aviso de desempenho",
    body: "Compartilhar a tela pelo celular usa bastante bateria, processamento e internet (upload). Pode haver queda de qualidade ou travamentos, principalmente em aparelhos mais fracos, em dados móveis ou com muitas pessoas na sala. Para melhor resultado, use Wi-Fi e uma qualidade menor (480p ou 720p). Ao sair do app, a transmissão pode ficar mais lenta.",
    hide: "Não mostrar novamente",
    ok: "Entendi"
  } : {
    title: "Performance notice",
    body: "Sharing your screen from a phone uses a lot of battery, processing and internet upload. Quality may drop or stutter, especially on weaker devices, mobile data or rooms with many people. For best results, use Wi-Fi and a lower quality (480p or 720p). Leaving the app may slow the stream down.",
    hide: "Do not show again",
    ok: "Got it"
  };

  function showPerfNotice() {
    try { if (localStorage.getItem(PERF_KEY) === "1") return; } catch (e) {}
    var wrap = document.createElement("div");
    wrap.style.cssText = "position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.6)";
    var box = document.createElement("div");
    box.style.cssText = "max-width:420px;width:100%;padding:20px;border-radius:16px;background:#1c1e23;color:#eceef1;font:400 15px/1.5 system-ui,sans-serif;box-shadow:0 8px 32px rgba(0,0,0,.5)";
    var title = document.createElement("div");
    title.textContent = PERF_TXT.title;
    title.style.cssText = "font-weight:700;font-size:18px;margin-bottom:8px";
    var body = document.createElement("div");
    body.textContent = PERF_TXT.body;
    body.style.cssText = "margin-bottom:14px";
    var label = document.createElement("label");
    label.style.cssText = "display:flex;align-items:center;gap:10px;margin-bottom:16px;font-size:14px";
    var check = document.createElement("input");
    check.type = "checkbox";
    check.style.cssText = "width:22px;height:22px";
    var text = document.createElement("span");
    text.textContent = PERF_TXT.hide;
    label.append(check, text);
    var button = document.createElement("button");
    button.textContent = PERF_TXT.ok;
    button.style.cssText = "width:100%;min-height:48px;border:0;border-radius:12px;background:#5b8cff;color:#0b1020;font:600 16px system-ui,sans-serif";
    button.addEventListener("click", function () {
      if (check.checked) { try { localStorage.setItem(PERF_KEY, "1"); } catch (e) {} }
      wrap.remove();
    });
    box.append(title, body, label, button);
    wrap.appendChild(box);
    document.body.appendChild(wrap);
  }

  document.addEventListener("DOMContentLoaded", showPerfNotice);
})();

(function () {
  "use strict";
  var d = window.easyScreenDesktop;
  if (!d || !d.isDesktop) return;
  function $(id) { return document.getElementById(id); }
  function visible(el) { return !!el && !el.hidden && !el.closest("[hidden]"); }
  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }
  ready(function () {
    var tip = document.querySelector('[data-i18n="audioTip"]');
    if (tip) tip.hidden = true;
    if (!d.siteUrl) { var cl = $("copyLink"); if (cl) cl.hidden = true; }
    installNativeAudio(d);
    desktopTexts();
    wireKeys(d);
    wireTurn(d);
    wireTurnInvite(d);
    d.on("shortcut:mute", function () {
      var b = $("hostMute");
      if (b && !b.disabled) b.click();
    });
    d.on("shortcut:stop", function () {
      var b = $("closeRoom");
      if (visible(b)) b.click();
    });
  });

  function installNativeAudio(d) {
    if (!d.audioState || !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return;
    var origGDM = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
    var pipe = null;

    function cleanup() {
      try { d.audioOff(); d.audioStop(); } catch (e) {}
      if (pipe) {
        try { pipe.ctx.close(); } catch (e) {}
        pipe = null;
      }
    }

    function makePipe() {
      var ctx = new AudioContext({ sampleRate: 48000 });
      var dest = ctx.createMediaStreamDestination();
      var next = 0;
      if (ctx.state === "suspended") ctx.resume().catch(function () {});
      function push(u8) {
        var frames = u8.length >> 2;
        if (!frames) return;
        var ab = ctx.createBuffer(2, frames, 48000);
        var L = ab.getChannelData(0), R = ab.getChannelData(1);
        var dv = new DataView(u8.buffer, u8.byteOffset, frames * 4);
        for (var i = 0; i < frames; i++) {
          L[i] = dv.getInt16(i * 4, true) / 32768;
          R[i] = dv.getInt16(i * 4 + 2, true) / 32768;
        }
        var src = ctx.createBufferSource();
        src.buffer = ab;
        src.connect(dest);
        var now = ctx.currentTime;
        if (next < now + 0.02 || next > now + 0.6) next = now + 0.06;
        src.start(next);
        next += ab.duration;
      }
      return { ctx: ctx, dest: dest, push: push };
    }

    navigator.mediaDevices.getDisplayMedia = async function (constraints) {
      cleanup();
      var stream = await origGDM(constraints);
      try {
        if (!stream.getAudioTracks().length) {
          var st = await d.audioState();
          if (st && st.active) {
            var p = makePipe();
            pipe = p;
            d.audioOn(function (u8) { p.push(u8); });
            var track = p.dest.stream.getAudioTracks()[0];
            var origStop = track.stop.bind(track);
            track.stop = function () { origStop(); if (pipe === p) cleanup(); };
            stream.addTrack(track);
            stream.getVideoTracks().forEach(function (v) {
              v.addEventListener("ended", function () { if (pipe === p) cleanup(); });
            });
          }
        }
      } catch (e) {}
      return stream;
    };
  }

  function desktopTexts() {
    if (typeof I18N === "undefined" || typeof applyLang !== "function") return;
    var DT = {
      pt: {
        sub: "Transmissão direta entre computadores, sem cadastro.",
        about: "Junte até 16 pessoas em uma sala para compartilhar sua tela de forma rápida e fácil. Quer mais interação? No modo “Criar sala (BETA)”, seus convidados podem pedir para compartilhar a tela ou ligar a câmera (tudo com a sua permissão). Não precisa criar conta: envie o link e quem receber assiste na hora, pelo navegador ou por este app, com chat integrado para todo mundo participar.",
        switchSurface: "Trocar janela ou tela",
        shareFailed: "Não foi possível compartilhar: a seleção foi cancelada ou o Windows bloqueou a captura.",
        audioMissing: "O áudio não está sendo compartilhado. Clique em “Trocar janela ou tela” e escolha uma opção de áudio.",
        soundBlocked: "O som automático foi bloqueado. Toque em “Ativar som” para ouvir.",
        ytPlayErr: "Este vídeo não pôde ser reproduzido.",
        duplicateTab: "Você já está nessa sala em outra janela. Feche a outra para assistir aqui.",
        camFailed: "Não foi possível abrir a câmera. Verifique a permissão de câmera do Windows (Configurações > Privacidade e segurança > Câmera).",
        tipBlockedCam: "Câmera indisponível ou bloqueada",
        setNotifyHint: "Avisa no canto da tela do computador (pedidos para entrar ou compartilhar e problemas de upload) quando a janela da sala estiver em segundo plano.",
        notifyDenied: "As notificações estão desativadas no Windows. Ative em Configurações > Sistema > Notificações.",
        notifyUnsupported: "Este sistema não suporta notificações."
      },
      en: {
        sub: "Direct computer-to-computer streaming, no sign-up.",
        about: "Get up to 16 people in a room and share your screen fast and easy. Want more interaction? In “Create room (BETA)” mode, your guests can ask to share their screen or turn on their camera (always with your permission). No account needed: send the link and whoever gets it watches right away, in the browser or with this app, with built-in chat so everyone can join in.",
        switchSurface: "Switch window or screen",
        shareFailed: "Sharing didn’t start: the selection was cancelled or Windows blocked the capture.",
        audioMissing: "Audio is not being shared. Click “Switch window or screen” and pick an audio option.",
        soundBlocked: "Automatic sound was blocked. Tap “Turn on sound” to listen.",
        ytPlayErr: "This video couldn't be played.",
        duplicateTab: "You’re already in this room in another window. Close it to watch here.",
        camFailed: "Couldn’t open the camera. Check the Windows camera permission (Settings > Privacy & security > Camera).",
        tipBlockedCam: "Camera unavailable or blocked",
        setNotifyHint: "Shows an alert in the corner of your computer screen (requests to join or share, and upload problems) when the room window is in the background.",
        notifyDenied: "Notifications are turned off in Windows. Turn them on in Settings > System > Notifications.",
        notifyUnsupported: "This system does not support notifications."
      }
    };
    Object.keys(DT).forEach(function (l) { Object.assign(I18N[l], DT[l]); });
    applyLang();
  }

  function wireTurn(d) {
    if (!d.turnAvailable || d.platform !== "win32") return;
    d.turnAvailable().then(function (available) {
      if (!available) return;
      var box = $("setGrpTurn");
      var start = $("turnStartBtn");
      var stop = $("turnStopBtn");
      var status = $("turnStatus");
      var dot = $("turnStatusDot");
      var address = $("turnAddressValue");
      var details = $("turnDetails");
      var message = $("turnMessage");
      var publicIP = $("turnPublicIPInput");
      if (!box || !start || !stop || !status || !dot || !publicIP) return;
      box.hidden = false;

      function render(state) {
        if (!state) return;
        var active = state.status === "running";
        var busy = state.status === "starting" || state.status === "stopping";
        var key = active ? "turnStatusRunning" : state.status === "starting" ? "turnStatusStarting" : state.status === "stopping" ? "turnStatusStopping" : "turnStatusStopped";
        status.dataset.i18n = key;
        status.textContent = t(key);
        dot.className = "turn-dot" + (active ? " is-active" : busy ? " is-busy" : "");
        start.hidden = active;
        stop.hidden = !active && !busy;
        start.disabled = busy;
        stop.disabled = busy;
        details.hidden = !active;
        if (active) address.textContent = "turn:" + state.relayIP + ":3478";
        if (message) message.textContent = state.message || "";
        if (state.localIP && !publicIP.dataset.initialized) {
          publicIP.dataset.initialized = "1";
          publicIP.placeholder = state.localIP;
        }
      }

      start.addEventListener("click", async function () {
        start.disabled = true;
        if (message) message.textContent = "";
        var failure = "";
        try {
          var result = await d.turnStart({ publicIP: publicIP.value.trim() });
          if (!result || !result.ok) failure = result && result.message ? result.message : t("turnStartError");
          render(result && result.state ? result.state : await d.turnState());
        } catch (e) {
          failure = t("turnStartError");
          try { render(await d.turnState()); } catch (e2) {}
        }
        if (failure && message) message.textContent = failure;
        start.disabled = false;
      });

      stop.addEventListener("click", async function () {
        stop.disabled = true;
        try { await d.turnStop(); } catch (e) {}
        render(await d.turnState());
      });

      d.turnOnState(render);
      d.turnState().then(render).catch(function () {});
    }).catch(function () {});
  }

  function encodeBase64URL(value) {
    var binary = btoa(unescape(encodeURIComponent(value)));
    return binary.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function wireTurnInvite(d) {
    var button = $("copyLink");
    if (!button || !d.turnInviteConfig) return;
    button.addEventListener("click", function (event) {
      var servers;
      try { servers = d.turnInviteConfig(); } catch (e) { servers = []; }
      if (!Array.isArray(servers) || !servers.length) return;
      var code = typeof roomCode === "string" ? roomCode : "";
      if (!/^[A-Z0-9]{6}$/.test(code)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      var base = typeof roomUrl === "function" ? roomUrl() : (d.siteUrl || location.origin + location.pathname) + "?sala=" + code;
      var invite = new URL(base, location.href);
      invite.hash = "es-turn=" + encodeBase64URL(JSON.stringify(servers));
      if (typeof copyTxt === "function") {
        copyTxt(invite.toString(), button);
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(invite.toString()).catch(function () {});
      }
    }, true);
  }

  function wireKeys(d) {
    var box = $("setGrpKeysBox"), sw = $("setKeys");
    if (!box || !sw || !d.keysGet) return;
    box.hidden = false;
    d.keysGet().then(function (v) { sw.checked = !!v; }).catch(function () {});
    sw.addEventListener("change", function () { d.keysSet(sw.checked); });
    d.onKeys(function (v) { sw.checked = !!v; });
  }
})();
