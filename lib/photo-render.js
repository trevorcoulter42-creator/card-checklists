'use client'
// Card photos with their edits applied, in the browser. The original photo is never changed: an
// item keeps edit parameters (photo_edit) and an export crop (export_crop), and this draws them.
//
// photo_edit  = { front: Edit, back: Edit }
//   Edit = { rot: 0|90|180|270, angle: -45..45 (straighten), crop: {x,y,w,h} | null (0..1 of the rotated photo),
//            adj: { brightness, contrast, saturation, vibrance } (-100..100), heal: [{ x, y, r }] (0..1 of the edited photo) }
// export_crop = { front: { card: [[x,y]×4] tl,tr,br,bl, label: [[x,y]×4] | null }, back: … } (0..1 of the edited photo)
//
// Photos in Card HQ's storage are served with CORS, so canvases stay readable. If a photo can't be
// read (another host), callers fall back to a plain <img> with cssFilter().

export const EMPTY_ADJ = { brightness: 0, contrast: 0, saturation: 0, vibrance: 0 }
export const sideEdit = (it, side = 'front') => (it?.photo_edit && it.photo_edit[side]) || null
export const sideCrop = (it, side = 'front') => (it?.export_crop && it.export_crop[side]) || null
export const sideUrl = (it, side = 'front') => (side === 'back' ? it?.back_url : it?.image_url) || null
const hasAdj = (a) => !!a && Object.values(a).some(v => +v)
export const isEdited = (e) => !!e && (!!e.rot || !!+e.angle || !!e.crop || hasAdj(e.adj) || !!(e.heal && e.heal.length))

export function cssFilter(adj) {
  if (!hasAdj(adj)) return undefined
  const a = { ...EMPTY_ADJ, ...adj }
  return `brightness(${1 + a.brightness / 200}) contrast(${1 + a.contrast / 100}) saturate(${Math.max(0, 1 + (a.saturation + a.vibrance * 0.5) / 100)})`
}

const imgCache = new Map()
export function loadImage(url) {
  if (!imgCache.has(url)) {
    imgCache.set(url, new Promise((res, rej) => {
      const im = new Image()
      im.crossOrigin = 'anonymous'
      im.onload = () => res(im)
      im.onerror = () => { imgCache.delete(url); rej(new Error('Couldn’t load the photo')) }
      im.src = url
    }))
  }
  return imgCache.get(url)
}

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c }

// rotation + straighten + crop, at most maxSide px on the long side
export function drawEdited(im, e, maxSide = 2400) {
  const rot = ((e?.rot || 0) % 360 + 360) % 360, ang = (+e?.angle || 0) * Math.PI / 180
  const W0 = im.naturalWidth || im.width, H0 = im.naturalHeight || im.height
  const swap = rot === 90 || rot === 270
  const RW = swap ? H0 : W0, RH = swap ? W0 : H0
  const cr = e?.crop || { x: 0, y: 0, w: 1, h: 1 }
  const outW0 = RW * cr.w, outH0 = RH * cr.h
  const k = Math.min(1, maxSide / Math.max(outW0, outH0))
  const c = canvas(outW0 * k, outH0 * k), g = c.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.scale(k, k)
  g.translate(-cr.x * RW, -cr.y * RH)
  g.translate(RW / 2, RH / 2)
  g.rotate(rot * Math.PI / 180 + ang)
  if (ang) { const z = Math.abs(Math.cos(ang)) + Math.abs(Math.sin(ang)) * Math.max(RW / RH, RH / RW); g.scale(z, z) }   // straighten zooms in so no corners show
  g.drawImage(im, -W0 / 2, -H0 / 2)
  g.setTransform(1, 0, 0, 1, 0, 0)
  if (hasAdj(e?.adj) || (e?.heal && e.heal.length)) {
    const d = g.getImageData(0, 0, c.width, c.height)
    if (e.heal && e.heal.length) heal(d, e.heal)
    if (hasAdj(e.adj)) adjust(d, e.adj)
    g.putImageData(d, 0, 0)
  }
  return c
}

export function adjust(d, adj) {
  const a = { ...EMPTY_ADJ, ...adj }
  const b = a.brightness * 1.0, C = a.contrast * 1.28
  const cf = (259 * (C + 255)) / (255 * (259 - C))
  const s = 1 + a.saturation / 100, vib = a.vibrance / 100
  const p = d.data
  for (let i = 0; i < p.length; i += 4) {
    let r = cf * (p[i] + b - 128) + 128, g = cf * (p[i + 1] + b - 128) + 128, bl = cf * (p[i + 2] + b - 128) + 128
    const gray = 0.299 * r + 0.587 * g + 0.114 * bl
    const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl)
    const k = s * (1 + vib * (1 - Math.min(1, Math.max(0, (mx - mn) / 255))))
    p[i] = gray + (r - gray) * k; p[i + 1] = gray + (g - gray) * k; p[i + 2] = gray + (bl - gray) * k
  }
}

// spot heal: fill each spot from the ring of pixels around it (dust, small scratches)
export function heal(d, spots) {
  const { width: W, height: H, data: p } = d
  for (const s of spots) {
    const cx = s.x * W, cy = s.y * H, r = Math.max(1.5, s.r * Math.max(W, H))
    const ring = []
    for (let k = 0; k < 24; k++) {
      const t = (k / 24) * Math.PI * 2, x = Math.round(cx + Math.cos(t) * r * 1.35), y = Math.round(cy + Math.sin(t) * r * 1.35)
      if (x >= 0 && y >= 0 && x < W && y < H) { const i = (y * W + x) * 4; ring.push([x, y, p[i], p[i + 1], p[i + 2]]) }
    }
    if (!ring.length) continue
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
        const dd = Math.hypot(x - cx, y - cy)
        if (dd > r) continue
        let sw = 0, R = 0, G = 0, B = 0
        for (const q of ring) { const w = 1 / (1 + (q[0] - x) ** 2 + (q[1] - y) ** 2); sw += w; R += q[2] * w; G += q[3] * w; B += q[4] * w }
        const i = (y * W + x) * 4, f = dd > r * 0.75 ? (r - dd) / (r * 0.25) : 1   // feathered edge
        p[i] = p[i] * (1 - f) + (R / sw) * f; p[i + 1] = p[i + 1] * (1 - f) + (G / sw) * f; p[i + 2] = p[i + 2] * (1 - f) + (B / sw) * f
      }
  }
}

// homography from the unit square to a quad (tl, tr, br, bl)
function squareToQuad(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3
  let g = 0, h = 0
  if (sx || sy) { const den = dx1 * dy2 - dx2 * dy1; g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den }
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h]
}
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])

// the card cut out along its outline and squared up (perspective-corrected)
export function warpQuad(src, quad01, maxSide = 900) {
  const W = src.width, H = src.height
  const q = quad01.map(([x, y]) => [x * W, y * H])
  let ow = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, oh = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2
  const k = Math.min(1, maxSide / Math.max(ow, oh)); ow = Math.max(1, Math.round(ow * k)); oh = Math.max(1, Math.round(oh * k))
  const [a, b, c, d, e, f, g, h] = squareToQuad(q)
  const sp = src.getContext('2d').getImageData(0, 0, W, H).data
  const out = canvas(ow, oh), og = out.getContext('2d'), od = og.createImageData(ow, oh), o = od.data
  for (let y = 0; y < oh; y++) {
    const v = (y + 0.5) / oh
    for (let x = 0; x < ow; x++) {
      const u = (x + 0.5) / ow, den = g * u + h * v + 1
      const sx = (a * u + b * v + c) / den - 0.5, sy = (d * u + e * v + f) / den - 0.5
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0, j = (y * ow + x) * 4
      if (x0 < 0 || y0 < 0 || x0 + 1 >= W || y0 + 1 >= H) { o[j + 3] = 0; continue }
      const i00 = (y0 * W + x0) * 4, i10 = i00 + 4, i01 = i00 + W * 4, i11 = i01 + 4
      for (let ch = 0; ch < 3; ch++) o[j + ch] = (sp[i00 + ch] * (1 - fx) + sp[i10 + ch] * fx) * (1 - fy) + (sp[i01 + ch] * (1 - fx) + sp[i11 + ch] * fx) * fy
      o[j + 3] = 255
    }
  }
  og.putImageData(od, 0, 0)
  return out
}

// rendered photo -> object URL; small queue so a big grid doesn't lock the page
const outCache = new Map()
let running = 0
const waiting = []
const slot = () => new Promise(r => { if (running < 2) { running++; r() } else waiting.push(r) })
const release = () => { const n = waiting.shift(); if (n) n(); else running-- }
const toUrl = (c, type = 'image/jpeg', q = 0.9) => new Promise(r => c.toBlob(b => r(b ? URL.createObjectURL(b) : null), type, q))

export function renderKey(url, edit, crop, mode, maxSide) { return [url, JSON.stringify(edit || null), mode === 'card' ? JSON.stringify(crop || null) : '', mode, maxSide].join('|') }
export function renderPhoto(url, edit, crop, { mode = 'card', maxSide = 700 } = {}) {
  const key = renderKey(url, edit, crop, mode, maxSide)
  if (!outCache.has(key)) {
    outCache.set(key, (async () => {
      await slot()
      try {
        const im = await loadImage(url)
        let c = drawEdited(im, edit, mode === 'card' && crop?.card ? 2400 : maxSide)
        if (mode === 'card' && crop?.card) c = warpQuad(c, crop.card, maxSide)
        return await toUrl(c, mode === 'card' && crop?.card ? 'image/png' : 'image/jpeg')
      } catch { outCache.delete(key); return null }
      finally { release() }
    })())
  }
  return outCache.get(key)
}
export const needsRender = (edit, crop, mode) => isEdited(edit) || (mode === 'card' && !!crop?.card)

// the export crop as a full-size JPEG file (Export crop → Download)
export async function exportCropBlob(url, edit, crop) {
  const im = await loadImage(url)
  let c = drawEdited(im, edit, 4000)
  if (crop?.card) c = warpQuad(c, crop.card, 3000)
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.93))
}

// a File/Blob -> JPEG no bigger than maxSide (uploads); keeps small JPEGs as they are
export async function shrinkFile(file, maxSide = 2400, q = 0.9) {
  const bmp = await createImageBitmap(file).catch(() => null)
  if (!bmp) return file
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  if (k === 1 && /jpe?g/i.test(file.type) && file.size < 3.5 * 1024 * 1024) { bmp.close?.(); return file }
  const c = canvas(bmp.width * k, bmp.height * k)
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg', q))
  return b ? new File([b], String(file.name || 'card').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }) : file
}
// ImageData of a photo at most maxSide px (card finder)
export async function imageDataOf(src, maxSide = 900) {
  const bmp = await createImageBitmap(src)
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const c = canvas(bmp.width * k, bmp.height * k), g = c.getContext('2d')
  g.drawImage(bmp, 0, 0, c.width, c.height)
  const out = { img: g.getImageData(0, 0, c.width, c.height), scale: k, width: bmp.width, height: bmp.height, bitmap: bmp }
  return out
}
