let wakeSentinel = null;
let wakeBusy = false;
let wakeAgain = false;

function wakeWanted() {
  return !hostView.hidden || !viewerView.hidden;
}

async function wakeSync() {
  if (!("wakeLock" in navigator)) return;
  if (wakeBusy) {
    wakeAgain = true;
    return;
  }
  wakeBusy = true;
  try {
    if (wakeWanted() && !document.hidden) {
      if (!wakeSentinel) {
        const s = await navigator.wakeLock.request("screen");
        wakeSentinel = s;
        s.addEventListener("release", () => {
          if (wakeSentinel === s) wakeSentinel = null;
        });
      }
    } else if (wakeSentinel) {
      const s = wakeSentinel;
      wakeSentinel = null;
      await s.release();
    }
  } catch (e) {
  } finally {
    wakeBusy = false;
    if (wakeAgain) {
      wakeAgain = false;
      wakeSync();
    }
  }
}

const wakeObserver = new MutationObserver(wakeSync);
[hostView, viewerView].forEach((v) => wakeObserver.observe(v, { attributes: true, attributeFilter: ["hidden"] }));
document.addEventListener("visibilitychange", wakeSync);
window.addEventListener("pageshow", wakeSync);
wakeSync();
