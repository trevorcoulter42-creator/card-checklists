// Finds cards in a photo or a flatbed scan (Scan Assist, automatic export crop on upload).
// Pure functions over ImageData-shaped objects ({ data, width, height }, RGBA), so they run in the
// browser and in node (scripts/test-card-find.mjs).
//
// findCards(img, { max, dpi }) -> [{ corners: [[x,y]×4] (tl, tr, br, bl, in img pixels), angle, w, h,
//   cx, cy, fill, holder, sure, why }]
//   holder: 'raw' | 'one-touch' | 'card-saver' | 'slab' (from the size when dpi is known, else the shape)
//   sure:   false when the outline is ragged or the shape isn't card-like → "Check crop" / Review folder

const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]

// downscale by an integer step (nearest; plenty for finding outlines)
function sample(img, maxSide) {
  const step = Math.max(1, Math.ceil(Math.max(img.width, img.height) / maxSide))
  const w = Math.floor(img.width / step), h = Math.floor(img.height / step)
  const out = new Float32Array(w * h), rgb = new Uint8Array(w * h * 3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y * step) * img.width + x * step) * 4, j = y * w + x
    out[j] = lum(img.data, i); rgb[j * 3] = img.data[i]; rgb[j * 3 + 1] = img.data[i + 1]; rgb[j * 3 + 2] = img.data[i + 2]
  }
  return { w, h, step, L: out, rgb }
}

// background colour: median of the outer border
function background(s) {
  const pts = []
  const push = (x, y) => { const j = y * s.w + x; pts.push([s.rgb[j * 3], s.rgb[j * 3 + 1], s.rgb[j * 3 + 2]]) }
  const b = Math.max(1, Math.round(Math.min(s.w, s.h) * 0.01))
  for (let x = 0; x < s.w; x += 2) for (let k = 0; k < b; k++) { push(x, k); push(x, s.h - 1 - k) }
  for (let y = 0; y < s.h; y += 2) for (let k = 0; k < b; k++) { push(k, y); push(s.w - 1 - k, y) }
  const med = (c) => { const a = pts.map(p => p[c]).sort((x, y) => x - y); return a[a.length >> 1] }
  return [med(0), med(1), med(2)]
}

function mask(s, bg, thr) {
  const m = new Uint8Array(s.w * s.h)
  for (let j = 0; j < m.length; j++) {
    const dr = s.rgb[j * 3] - bg[0], dg = s.rgb[j * 3 + 1] - bg[1], db = s.rgb[j * 3 + 2] - bg[2]
    m[j] = Math.sqrt(dr * dr + dg * dg + db * db) > thr ? 1 : 0
  }
  return m
}
function morph(m, w, h, r, grow) {
  const out = new Uint8Array(m.length)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = grow ? 0 : 1
    for (let dy = -r; dy <= r && (grow ? !v : v); dy++) for (let dx = -r; dx <= r; dx++) {
      const xx = x + dx, yy = y + dy
      const p = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : m[yy * w + xx]
      if (grow && p) { v = 1; break }
      if (!grow && !p) { v = 0; break }
    }
    out[y * w + x] = v
  }
  return out
}
// fill holes: background reachable from the border stays background
function fillHoles(m, w, h) {
  const seen = new Uint8Array(m.length), st = []
  for (let x = 0; x < w; x++) { st.push(x, (h - 1) * w + x) }
  for (let y = 0; y < h; y++) { st.push(y * w, y * w + w - 1) }
  while (st.length) {
    const j = st.pop()
    if (seen[j] || m[j]) continue
    seen[j] = 1
    const x = j % w, y = (j / w) | 0
    if (x > 0) st.push(j - 1); if (x < w - 1) st.push(j + 1); if (y > 0) st.push(j - w); if (y < h - 1) st.push(j + w)
  }
  const out = new Uint8Array(m.length)
  for (let j = 0; j < m.length; j++) out[j] = m[j] || !seen[j] ? 1 : 0
  return out
}
function components(m, w, h, minArea) {
  const lab = new Int32Array(m.length), comps = []
  let n = 0
  for (let j = 0; j < m.length; j++) {
    if (!m[j] || lab[j]) continue
    n++
    const st = [j], pts = []
    lab[j] = n
    while (st.length) {
      const k = st.pop(); pts.push(k)
      const x = k % w, y = (k / w) | 0
      const nb = [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, y > 0 ? k - w : -1, y < h - 1 ? k + w : -1]
      for (const q of nb) if (q >= 0 && m[q] && !lab[q]) { lab[q] = n; st.push(q) }
    }
    if (pts.length >= minArea) comps.push(pts)
  }
  return comps
}
function hull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (p.length < 3) return p
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo = [], up = []
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q) }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q) }
  return lo.slice(0, -1).concat(up.slice(0, -1))
}
// minimum-area bounding rectangle (rotating calipers over hull edges)
export function minRect(points) {
  const hp = hull(points)
  let best = null
  for (let i = 0; i < hp.length; i++) {
    const a = hp[i], b = hp[(i + 1) % hp.length]
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0])
    const c = Math.cos(ang), s = Math.sin(ang)
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const q of hp) { const u = q[0] * c + q[1] * s, v = -q[0] * s + q[1] * c; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v }
    const area = (x1 - x0) * (y1 - y0)
    if (!best || area < best.area) best = { area, ang, x0, x1, y0, y1 }
  }
  if (!best) return null
  const c = Math.cos(best.ang), s = Math.sin(best.ang)
  const back = (u, v) => [u * c - v * s, u * s + v * c]
  const corners = orderCorners([back(best.x0, best.y0), back(best.x1, best.y0), back(best.x1, best.y1), back(best.x0, best.y1)])
  const d = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])
  return { corners, angle: Math.atan2(corners[1][1] - corners[0][1], corners[1][0] - corners[0][0]), w: d(corners[0], corners[1]), h: d(corners[1], corners[2]), area: best.area }
}
// tl, tr, br, bl in screen order (y down), so the straighten angle stays within ±45°
export function orderCorners(cs) {
  const cx = cs.reduce((a, c) => a + c[0], 0) / cs.length, cy = cs.reduce((a, c) => a + c[1], 0) / cs.length
  const s = cs.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx))   // clockwise on screen
  let k = 0
  for (let i = 1; i < s.length; i++) if (s[i][0] + s[i][1] < s[k][0] + s[k][1]) k = i
  return s.slice(k).concat(s.slice(0, k))
}

// card sizes in inches (portrait): raw 2.5×3.5, one-touch ≈3.2×4.0, Card Saver I ≈3.0×4.1, slab ≈3.1–3.3×5.2–5.4
export function holderOf(wIn, hIn) {
  const a = Math.min(wIn, hIn), b = Math.max(wIn, hIn)
  if (b >= 4.6) return 'slab'
  if (b <= 3.75) return 'raw'
  return a >= 3.15 ? 'one-touch' : 'card-saver'
}

export function findCards(img, { max = 4, dpi = 0, maxSide = 700, threshold = 0 } = {}) {
  const s = sample(img, maxSide)
  const bg = background(s)
  const bgL = 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2]
  const thr = threshold || (bgL < 60 ? 38 : 30)
  let m = mask(s, bg, thr)
  m = morph(morph(m, s.w, s.h, 2, true), s.w, s.h, 2, false)   // close small gaps (dark card borders)
  m = fillHoles(m, s.w, s.h)
  m = morph(m, s.w, s.h, 1, false)                              // drop dust specks
  const minArea = Math.max(30, s.w * s.h * 0.012)
  const comps = components(m, s.w, s.h, minArea).sort((a, b) => b.length - a.length).slice(0, max)
  const out = []
  for (const pts of comps) {
    const xy = pts.map(k => [k % s.w + 0.5, ((k / s.w) | 0) + 0.5])
    const r = minRect(xy)
    if (!r) continue
    const fill = pts.length / Math.max(1, r.area)
    const sc = s.step
    const corners = r.corners.map(([x, y]) => [x * sc, y * sc])
    const w = r.w * sc, h = r.h * sc
    const ratio = Math.min(w, h) / Math.max(w, h)
    const holder = dpi ? holderOf(w / dpi, h / dpi) : ratio < 0.66 ? 'slab' : 'raw'
    const why = []
    if (fill < 0.88) why.push('outline isn’t a clean rectangle (cards touching, or a bent corner)')
    if (ratio < 0.5 || ratio > 0.86) why.push('shape isn’t card-like')
    if (corners.some(([x, y]) => x < 2 * sc || y < 2 * sc || x > img.width - 2 * sc || y > img.height - 2 * sc)) why.push('touches the edge of the image')
    const cx = corners.reduce((a, c) => a + c[0], 0) / 4, cy = corners.reduce((a, c) => a + c[1], 0) / 4
    out.push({ corners, angle: r.angle, w, h, cx, cy, fill, holder, sure: !why.length, why: why.join('; ') })
  }
  // reading order: rows top to bottom, then left to right
  const rowH = out.length ? Math.min(...out.map(c => Math.min(c.w, c.h))) * 0.5 : 1
  out.sort((a, b) => Math.round(a.cy / rowH) - Math.round(b.cy / rowH) || a.cx - b.cx)
  return out
}

// card is portrait unless it's clearly wider than tall
export const isLandscape = (c) => c.w > c.h * 1.1
