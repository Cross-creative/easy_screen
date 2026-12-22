const ZOOM_MAX = 6;
const zoomState = new WeakMap();
const zoomHeld = new Map();

function zoomOf(tile) {
  let z = zoomState.get(tile);
  if (z) return z;
  z = { s: 1, x: 0, y: 0, pts: new Map(), moved: false, chip: null };
  zoomState.set(tile, z);
  const video = tile.querySelector("video.v-screen");
  video.addEventListener("emptied", () => zoomReset(tile));
  if (window.ResizeObserver) new ResizeObserver(() => zoomApply(tile)).observe(tile);
  return z;
}

function zoomTile(e) {
  const tile = e.target.closest(".tile");
  if (!tile || e.target.closest("button")) return null;
  if (!tile.classList.contains("has-screen") || tile.classList.contains("swap") || tile.classList.contains("nopv")) return null;
  if (e.target.classList.contains("v-cam")) return null;
  return tile;
}

function zoomApply(tile) {
  const z = zoomOf(tile);
  const video = tile.querySelector("video.v-screen");
  const mx = ((z.s - 1) * tile.clientWidth) / 2;
  const my = ((z.s - 1) * tile.clientHeight) / 2;
  z.x = Math.min(mx, Math.max(-mx, z.x));
  z.y = Math.min(my, Math.max(-my, z.y));
  const on = z.s > 1;
  video.style.scale = on ? String(z.s) : "";
  video.style.translate = on ? z.x + "px " + z.y + "px" : "";
  tile.classList.toggle("zoomed", on);
  if (on && !z.chip) {
    z.chip = document.createElement("button");
    z.chip.type = "button";
    z.chip.className = "zoomchip";
    z.chip.addEventListener("click", (e) => {
      e.stopPropagation();
      zoomReset(tile);
    });
    tile.appendChild(z.chip);
  }
  if (z.chip) {
    z.chip.hidden = !on;
    z.chip.textContent = z.s.toFixed(1) + "× ✕";
  }
}

function zoomReset(tile) {
  const z = zoomOf(tile);
  z.s = 1;
  z.x = 0;
  z.y = 0;
  zoomApply(tile);
}

function zoomAt(tile, scale, cx, cy) {
  const z = zoomOf(tile);
  const r = tile.getBoundingClientRect();
  const px = cx - r.left - r.width / 2;
  const py = cy - r.top - r.height / 2;
  let s = Math.min(ZOOM_MAX, Math.max(1, scale));
  if (s < 1.02) s = 1;
  z.x = px - ((px - z.x) * s) / z.s;
  z.y = py - ((py - z.y) * s) / z.s;
  z.s = s;
  zoomApply(tile);
}

function zoomPair(z) {
  const [a, b] = [...z.pts.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function zoomWatch(grid) {
  grid.addEventListener("wheel", (e) => {
    const tile = zoomTile(e);
    if (!tile) return;
    const z = zoomOf(tile);
    const full = document.fullscreenElement && document.fullscreenElement.contains(tile);
    const focus = grid.classList.contains("single") || tile.classList.contains("big") || full || e.ctrlKey || z.s > 1;
    if (!focus || (z.s === 1 && e.deltaY >= 0)) return;
    e.preventDefault();
    const step = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
    zoomAt(tile, z.s * Math.exp(-step * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
  }, { passive: false });

  grid.addEventListener("pointerdown", (e) => {
    const tile = zoomTile(e);
    if (!tile || (e.pointerType === "mouse" && e.button !== 0)) return;
    const z = zoomOf(tile);
    if (e.isPrimary) {
      z.pts.clear();
      z.moved = false;
    }
    z.pts.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    zoomHeld.set(e.pointerId, tile);
  });

  window.addEventListener("pointermove", (e) => {
    const tile = zoomHeld.get(e.pointerId);
    const z = tile && zoomState.get(tile);
    const p = z && z.pts.get(e.pointerId);
    if (!p) return;
    if (e.pointerType === "mouse" && !(e.buttons & 1)) return z.pts.delete(e.pointerId);
    const before = z.pts.size === 2 ? zoomPair(z) : null;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (before) {
      const now = zoomPair(z);
      z.moved = true;
      z.x += now.x - before.x;
      z.y += now.y - before.y;
      if (before.d) zoomAt(tile, (z.s * now.d) / before.d, now.x, now.y);
      return;
    }
    if (z.s === 1) return;
    if (!z.moved) {
      if (Math.hypot(p.x - p.sx, p.y - p.sy) < 5) return;
      z.moved = true;
      tile.setPointerCapture(e.pointerId);
    }
    z.x += dx;
    z.y += dy;
    zoomApply(tile);
  });

  const end = (e) => {
    const tile = zoomHeld.get(e.pointerId);
    const z = tile && zoomState.get(tile);
    if (z) z.pts.delete(e.pointerId);
    zoomHeld.delete(e.pointerId);
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);

  grid.addEventListener("click", (e) => {
    const tile = e.target.closest(".tile");
    const z = tile && zoomState.get(tile);
    if (!z || !z.moved) return;
    z.moved = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);
}

zoomWatch($("hostGrid"));
zoomWatch($("viewGrid"));
