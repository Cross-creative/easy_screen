const CONVERT_BITRATE = 2500000;
const CONVERT_SIDE = 1280;
const CODEC_NAMES = { hvc1: "HEVC", hev1: "HEVC", dvh1: "Dolby Vision", dvhe: "Dolby Vision", av01: "AV1", vp09: "VP9", mp4v: "MPEG-4" };
let codecDone = null;
let convertStop = null;

async function mediaCodec(blob) {
  const u = new Uint8Array(await blob.arrayBuffer());
  for (let i = u.indexOf(0x73); i >= 0 && i + 20 <= u.length; i = u.indexOf(0x73, i + 1)) {
    if (u[i + 1] !== 0x74 || u[i + 2] !== 0x73 || u[i + 3] !== 0x64) continue;
    const codec = String.fromCharCode(u[i + 16], u[i + 17], u[i + 18], u[i + 19]);
    if (CODEC_NAMES[codec]) return CODEC_NAMES[codec];
  }
  return "";
}

function convertType() {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return "";
  return ["video/mp4;codecs=avc1.64001f,mp4a.40.2", "video/mp4;codecs=avc1,mp4a", "video/webm;codecs=vp8,opus"].find((x) => MediaRecorder.isTypeSupported(x)) || "";
}

function convertOpen(blob) {
  return new Promise((ok) => {
    const v = document.createElement("video");
    v.preload = "auto";
    v.playsInline = true;
    const url = URL.createObjectURL(blob);
    const end = (good) => {
      clearTimeout(timer);
      if (good) return ok(v);
      URL.revokeObjectURL(url);
      ok(null);
    };
    const timer = setTimeout(() => end(false), 8000);
    v.addEventListener("loadeddata", () => end(v.videoWidth > 0), { once: true });
    v.addEventListener("error", () => end(false), { once: true });
    v.src = url;
  });
}

function codecAnswer(choice) {
  const done = codecDone;
  codecDone = null;
  $("codecDialog").hidden = true;
  $("codecBackdrop").hidden = true;
  if (done) done(choice);
}

function codecAsk(name, canConvert) {
  setT($("codecWarn"), canConvert ? "codecWarn" : "codecWarnOnly", { codec: name });
  $("codecConvert").hidden = !canConvert;
  $("codecBackdrop").hidden = false;
  $("codecDialog").hidden = false;
  $("codecNo").focus();
  return new Promise((ok) => (codecDone = ok));
}

async function convertVideo(v, onProgress) {
  const type = convertType();
  const k = Math.min(1, CONVERT_SIDE / Math.max(v.videoWidth, v.videoHeight));
  const cv = document.createElement("canvas");
  cv.width = Math.max(2, Math.round((v.videoWidth * k) / 2) * 2);
  cv.height = Math.max(2, Math.round((v.videoHeight * k) / 2) * 2);
  const cx = cv.getContext("2d");
  const draw = () => cx.drawImage(v, 0, 0, cv.width, cv.height);
  const stream = cv.captureStream(30);
  let audio = null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (Ctx) {
    audio = new Ctx();
    const out = audio.createMediaStreamDestination();
    audio.createMediaElementSource(v).connect(out);
    out.stream.getAudioTracks().forEach((x) => stream.addTrack(x));
    await audio.resume();
  }
  const seconds = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 60;
  const rate = Math.min(CONVERT_BITRATE, Math.floor((MEDIA_MAX * 0.85 * 8) / seconds));
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: rate, audioBitsPerSecond: 96000 });
  const parts = [];
  let size = 0;
  let timer = 0;
  let stopped = false;
  const visible = () => {
    if (document.hidden) {
      v.pause();
      if (rec.state === "recording") rec.pause();
    } else {
      if (rec.state === "paused") rec.resume();
      v.play().catch(() => {});
    }
  };
  try {
    return await new Promise((ok, no) => {
      convertStop = () => no(new Error("stop"));
      rec.ondataavailable = (e) => {
        parts.push(e.data);
        size += e.data.size;
        if (size > MEDIA_MAX) no(new Error("big"));
      };
      rec.onstop = () => ok(new Blob(parts, { type: type.split(";")[0] }));
      rec.onerror = () => no(new Error("rec"));
      v.addEventListener("error", () => no(new Error("video")), { once: true });
      v.addEventListener("ended", () => {
        stopped = true;
        if (rec.state !== "inactive") rec.stop();
      }, { once: true });
      draw();
      rec.start(1000);
      timer = setInterval(() => {
        if (stopped) return;
        draw();
        onProgress(Math.min(99, Math.floor((v.currentTime / seconds) * 100)));
      }, 1000 / 30);
      document.addEventListener("visibilitychange", visible);
      v.play().catch(no);
    });
  } finally {
    convertStop = null;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", visible);
    if (rec.state !== "inactive") rec.stop();
    stream.getTracks().forEach((x) => x.stop());
    if (audio) audio.close();
  }
}

async function convertOffer(blob, name) {
  const v = await convertOpen(blob);
  const choice = await codecAsk(name, !!(v && convertType()));
  try {
    if (choice === "send") return blob;
    if (choice !== "convert" || !v) return null;
    $("mediaCancel").hidden = false;
    const out = await convertVideo(v, (p) => {
      setT($("mediaNote"), "codecProgress", { p: p });
      $("mediaNote").hidden = false;
    });
    return out;
  } finally {
    $("mediaCancel").hidden = true;
    if (v) {
      v.pause();
      URL.revokeObjectURL(v.src);
      v.removeAttribute("src");
    }
  }
}

function convertAbort() {
  codecAnswer("");
  if (convertStop) convertStop();
}

$("codecNo").addEventListener("click", () => codecAnswer(""));
$("codecBackdrop").addEventListener("click", () => codecAnswer(""));
$("codecSend").addEventListener("click", () => codecAnswer("send"));
$("codecConvert").addEventListener("click", () => codecAnswer("convert"));
$("mediaCancel").addEventListener("click", convertAbort);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && codecDone) codecAnswer("");
});
