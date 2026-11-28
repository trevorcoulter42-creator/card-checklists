// CardHQ — "The Well" intro. A scroll-driven Three.js scene: rings of card-shaped windows
// line a dark well (two rows per ring). Each window is the shape of its card: vertical,
// horizontal (upright), graded slabs and big cards at their real scale. Some cards sit in
// front of their own checklist (public/well/checklists.json), scrolling behind them. Rings
// don't spin: each one holds, then slides exactly one window along and settles, alternating
// direction, and the window you're facing steps forward. All scans share one texture atlas
// and each ring is a single merged mesh. Click a card to pull it off the wall and unroll it.
// At the bottom a lone figure in Prussian-blue light watches
// whichever card you look at while one big screen cranks through the cards like a
// zoetrope. The finale lifts the camera until the well is a ring of light.
//
// Loaded at runtime by components/well-intro.js (no bundler; three comes from esm.sh).
import * as THREE from 'https://esm.sh/three@0.170.0'
import { EffectComposer } from 'https://esm.sh/three@0.170.0/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'https://esm.sh/three@0.170.0/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'https://esm.sh/three@0.170.0/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'https://esm.sh/three@0.170.0/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'https://esm.sh/three@0.170.0/examples/jsm/postprocessing/OutputPass.js'
import { GLTFLoader } from 'https://esm.sh/three@0.170.0/examples/jsm/loaders/GLTFLoader.js'

const INK = '#050404'
const BONE = '#f2ede4'
const PRUSSIAN = 0x1f5f94   // Prussian blue (#003153), lifted so it reads as light
const LEVELS = 6, SPACING = 6.5
const CARD_ASPECT = 5 / 7           // width / height of a trading card (2.5" x 3.5")
const CARD_L = 2.0                  // long side of a raw card's window, world units
const SLAB_K = 1.38                 // a graded slab's long side vs a raw card's
const BACK_K = 1.32                 // a checklist window vs the card in front of it
const ROW_H = 2.8                   // tallest window a row holds
const WIN_GAP = 0.3                 // minimum gap between windows, world units
const WIN_SEGS = 6                  // columns per window (curvature)
const ROWS = 2
const STEP_HOLD = 2.2, STEP_MOVE = 0.9       // pane step: seconds resting, seconds sliding one pane over
const POP = 0.9                     // how far the faced pane steps toward the centre
const BOTTOM = -(LEVELS * SPACING) - 3
const PAGE_W = 640, PAGE_H = 2560

const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const lerp = (a, b, t) => a + (b - a) * t
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
const seg = (p, a, b) => clamp((p - a) / (b - a), 0, 1)

// ---------------------------------------------------------------- styles + DOM
const LOCKUP = (size = 30) => `<span class="hw-lock"><svg width="${size}" height="${size}" viewBox="0 0 96 96" aria-hidden="true"><path d="M14 32V14h18M64 14h18v18M82 64v18H64M32 82H14V64" fill="none" stroke="#ECEEF3" stroke-width="7" stroke-linecap="square"/><path d="M61.4 34.6A19 19 0 1 0 61.4 61.4" fill="none" stroke="#3B6EF5" stroke-width="12"/></svg><span class="hw-word" style="font-size:${size * 0.83}px">CardHQ</span></span>`
const CSS = `
.hw{position:fixed;inset:0;z-index:2000;background:${INK};color:${BONE};font-family:Inter,system-ui,sans-serif;transition:opacity .8s ease}
.hw canvas{position:fixed;inset:0;width:100%!important;height:100%!important;display:block}
.hw-scroll{position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;scrollbar-width:none}
.hw-scroll::-webkit-scrollbar{display:none}
.hw-spacer{height:900vh}
.hw-ui{position:fixed;inset:0;pointer-events:none}
.hw-top{position:absolute;top:0;left:0;right:0;display:flex;align-items:center;justify-content:space-between;padding:22px 28px}
.hw-lock{display:inline-flex;align-items:center;gap:12px}.hw-word{font-family:Inter,system-ui,sans-serif;font-weight:800;line-height:1;letter-spacing:-.03em;color:#ECEEF3}
.hw-btn{pointer-events:auto;background:none;border:1px solid rgba(242,237,228,.28);color:${BONE};font:500 12px Inter,system-ui,sans-serif;letter-spacing:.2em;text-transform:uppercase;padding:10px 16px;border-radius:999px;cursor:pointer;transition:background .2s,border-color .2s}
.hw-btn:hover{background:rgba(242,237,228,.08);border-color:rgba(242,237,228,.6)}
.hw-btn.solid{background:${BONE};color:${INK};border-color:${BONE}}
.hw-btn.solid:hover{background:#fff}
.hw-row{display:flex;gap:10px}
.hw-ch{position:absolute;left:clamp(20px,5vw,72px);bottom:clamp(70px,12vh,130px);max-width:min(900px,88vw)}
.hw-ch h2{font-family:'Barlow Condensed','Arial Narrow',sans-serif;font-weight:800;text-transform:uppercase;font-size:clamp(56px,10vw,150px);line-height:.88;letter-spacing:0;margin:0}
.hw-ch p{font:300 clamp(15px,1.5vw,19px)/1.5 Inter,system-ui,sans-serif;margin:18px 0 0;opacity:0;transform:translateY(10px);transition:opacity .6s .35s,transform .6s .35s;color:rgba(242,237,228,.82);max-width:520px}
.hw-ch.on p{opacity:1;transform:none}
.hw-ch .l{display:inline-block;opacity:0;transform:translateY(.55em) rotate(4deg);filter:blur(8px);transition:opacity .5s,transform .7s cubic-bezier(.2,.8,.2,1),filter .6s}
.hw-ch.on .l{opacity:1;transform:none;filter:none}
.hw-ch .sp{display:inline-block;width:.28em}
.hw-ch .cta{margin-top:26px;opacity:0;transition:opacity .6s .9s}
.hw-ch.on .cta{opacity:1}
.hw-ch:not(.on) .cta{pointer-events:none}
.hw-hint{position:absolute;left:50%;bottom:26px;transform:translateX(-50%);font:500 11px Inter,system-ui,sans-serif;letter-spacing:.3em;text-transform:uppercase;opacity:.7;transition:opacity .5s;text-align:center}
.hw-hint i{display:block;width:1px;height:34px;margin:10px auto 0;background:linear-gradient(${BONE},transparent);animation:hwdrip 1.8s infinite}
@keyframes hwdrip{0%{transform:scaleY(0);transform-origin:top}50%{transform:scaleY(1);transform-origin:top}51%{transform-origin:bottom}100%{transform:scaleY(0);transform-origin:bottom}}
.hw-gate{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;background:radial-gradient(ellipse at 50% 60%,rgba(31,95,148,.22),${INK} 62%);pointer-events:auto;transition:opacity 1s ease}
.hw-gate h1{font-family:'Barlow Condensed','Arial Narrow',sans-serif;font-weight:800;text-transform:uppercase;font-size:clamp(60px,11vw,160px);line-height:.88;margin:26px 0 12px}
.hw-gate p{max-width:560px;font:400 17px/1.6 Inter,system-ui,sans-serif;color:rgba(242,237,228,.75);margin:0 0 34px}
.hw-gate .hw-row{flex-wrap:wrap;justify-content:center}
.hw-gate .skip{margin-top:26px;font:400 12px Inter,system-ui,sans-serif;letter-spacing:.14em;color:rgba(242,237,228,.55);background:none;border:0;cursor:pointer;text-decoration:underline;text-underline-offset:4px}
.hw-panel{position:absolute;left:50%;bottom:clamp(18px,4vh,40px);transform:translate(-50%,16px);opacity:0;pointer-events:none;transition:opacity .45s,transform .45s;display:flex;align-items:center;gap:22px;flex-wrap:wrap;justify-content:center;background:rgba(5,4,4,.72);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(242,237,228,.14);border-radius:18px;padding:16px 20px;max-width:92vw}
.hw-panel.on{opacity:1;transform:translate(-50%,0);pointer-events:auto}
.hw-panel b{display:block;font:800 26px 'Barlow Condensed',sans-serif;text-transform:uppercase}
.hw-panel span{font:400 13px Inter,system-ui,sans-serif;color:rgba(242,237,228,.65);letter-spacing:.04em}
.hw-panel a{text-decoration:none}
.hw-zname{position:absolute;right:clamp(20px,5vw,72px);top:84px;text-align:right;font:500 11px Inter,system-ui,sans-serif;letter-spacing:.28em;text-transform:uppercase;opacity:0;transition:opacity .5s}
.hw-zname b{display:block;font:800 24px 'Barlow Condensed',sans-serif;letter-spacing:0;margin-top:6px}
@media (max-width:640px){.hw-top{padding:16px}.hw-mark{font-size:11px}.hw-btn{padding:9px 12px;font-size:11px}.hw-zname{top:64px}}
`

function letters(text) {
  return text.split(' ').map(w => `<span style="white-space:nowrap">${[...w].map((c, i) => `<span class="l">${c}</span>`).join('')}</span>`).join('<span class="sp"></span>')
}

// Copy is CardHQ's own home-page hero (app/home.js) — keep them in sync.
const CHAPTERS = [
  { a: 0.012, b: 0.17, h: 'Every Card.', p: 'Searchable checklists for every sports and TCG set.' },
  { a: 0.21, b: 0.37, h: 'Every Checklist.', p: 'Broken down by base, inserts, parallels and autos.' },
  { a: 0.41, b: 0.55, h: 'Base. Inserts.', p: '' },
  { a: 0.59, b: 0.73, h: 'Parallels. Autos.', p: '' },
  { a: 0.935, b: 1.01, h: 'Every Card. Every Checklist.', p: 'The definitive card set database.', cta: true },
]

// ---------------------------------------------------------------- page textures
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0) / 4294967295 }
const CHIPS = [['Refractor', '#7FA2FF'], ['Gold /50', '#E9B949'], ['Auto', '#E26D5A'], ['RC', '#5BC98C'], ['Red /5', '#F0525B'], ['1/1', '#f2ede4']]

function wrap(ctx, text, maxW) {
  const words = text.split(' '), lines = []; let cur = ''
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w } else cur = t }
  if (cur) lines.push(cur); return lines
}

function drawPage(set) {
  const c = document.createElement('canvas'); c.width = PAGE_W; c.height = PAGE_H
  const g = c.getContext('2d')
  g.fillStyle = '#0B0E17'; g.fillRect(0, 0, PAGE_W, PAGE_H)
  // nav
  g.fillStyle = '#0F1320'; g.fillRect(0, 0, PAGE_W, 64)
  g.fillStyle = '#ECEEF3'; g.font = '800 24px Inter'; g.fillText('CardHQ', 28, 41)
  g.fillStyle = '#8A93A8'; g.font = '500 13px Inter'; g.fillText('SETS    PLAYERS    MY PC    THE GRID', 300, 39)
  g.fillStyle = '#232A3E'; g.fillRect(0, 64, PAGE_W, 1)
  // hero
  let y = 118
  g.fillStyle = '#7FA2FF'; g.font = '600 14px Inter'; g.fillText(`${set.sport.toUpperCase()}  ·  CHECKLIST`, 28, y)
  g.fillStyle = '#ECEEF3'; g.font = '800 58px "Barlow Condensed"'
  for (const line of wrap(g, set.name, PAGE_W - 56)) { y += 56; g.fillText(line, 28, y) }
  y += 54
  g.font = '600 38px Inter'; g.fillStyle = '#ECEEF3'; g.fillText(set.total.toLocaleString(), 28, y)
  g.fillText(String(set.sections), 300, y)
  g.font = '500 12px Inter'; g.fillStyle = '#8A93A8'; g.fillText('CARDS', 28, y + 22); g.fillText('SECTIONS', 300, y + 22)
  y += 56
  const pct = 0.2 + hash(set.slug) * 0.6
  g.fillStyle = '#1A1F31'; roundRect(g, 28, y, PAGE_W - 56, 10, 5); g.fill()
  g.fillStyle = '#3B6EF5'; roundRect(g, 28, y, (PAGE_W - 56) * pct, 10, 5); g.fill()
  g.fillStyle = '#A1A1AA'; g.font = '400 13px Inter'; g.fillText(`Collected ${Math.round(pct * 100)}%`, 28, y + 32)
  y += 64
  // sections, repeating until the page is full
  let si = 0
  while (y < PAGE_H - 40) {
    const s = set.rows[si % set.rows.length]; si++
    g.fillStyle = '#121626'; roundRect(g, 20, y, PAGE_W - 40, 46, 10); g.fill()
    g.fillStyle = '#ECEEF3'; g.font = '600 18px Inter'; g.fillText(s.t.slice(0, 40), 36, y + 30)
    g.fillStyle = '#8A93A8'; g.font = '500 13px Inter'; const cnt = `${s.c.length} cards`; g.fillText(cnt, PAGE_W - 36 - g.measureText(cnt).width, y + 29)
    y += 58
    for (const [n, p, t] of s.c) {
      if (y > PAGE_H - 40) break
      const h = hash(set.slug + p + n)
      const on = h < pct
      g.strokeStyle = on ? '#3B6EF5' : '#2E3852'; g.lineWidth = 2
      g.fillStyle = on ? '#3B6EF5' : 'transparent'
      roundRect(g, 30, y + 9, 20, 20, 5); if (on) g.fill(); g.stroke()
      if (on) { g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(35, y + 19); g.lineTo(39, y + 23); g.lineTo(46, y + 14); g.stroke() }
      g.fillStyle = '#8A93A8'; g.font = '500 13px Inter'; g.fillText(n ? '#' + String(n).slice(0, 7) : '—', 64, y + 24)
      g.fillStyle = '#ECEEF3'; g.font = '500 17px Inter'; const name = p.slice(0, 28); g.fillText(name, 150, y + 25)
      let x = 150 + g.measureText(name).width + 10
      if (h > 0.72 && x < 470) {
        const [lab, col] = CHIPS[Math.floor(hash(p + 'c') * CHIPS.length)]
        g.font = '600 11px Inter'; const w = g.measureText(lab).width + 14
        g.strokeStyle = col; g.lineWidth = 1.2; roundRect(g, x, y + 10, w, 20, 10); g.stroke()
        g.fillStyle = col; g.fillText(lab, x + 7, y + 24)
      }
      g.fillStyle = '#6F788C'; g.font = '400 12px Inter'; const tm = (t || '').slice(0, 22); g.fillText(tm, PAGE_W - 30 - g.measureText(tm).width, y + 24)
      g.fillStyle = '#161B2A'; g.fillRect(28, y + 37, PAGE_W - 56, 1)
      y += 38
    }
    y += 18
  }
  return c
}
// A card scan framed for the wide zoetrope screen: blurred, darkened copy behind, the card
// sharp in front. Draws into a canvas the caller owns (the zoetrope reuses two).
const CARD_W = 1280, CARD_H = 640
function drawCard(c, img) {
  const cw = c.width, ch = c.height
  const g = c.getContext('2d')
  g.fillStyle = '#050404'; g.fillRect(0, 0, cw, ch)
  const cover = Math.max(cw / img.width, ch / img.height) * 1.15
  g.filter = 'blur(28px) brightness(0.32) saturate(1.2)'
  g.drawImage(img, (cw - img.width * cover) / 2, (ch - img.height * cover) / 2, img.width * cover, img.height * cover)
  g.filter = 'none'
  const fit = Math.min((cw * 0.9) / img.width, (ch * 0.94) / img.height)
  const w = img.width * fit, h = img.height * fit
  g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 40; g.shadowOffsetY = 10
  g.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h)
  g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0
  return c
}

// The scans are photos of a card on black with margin around it (some landscape). Find the
// lit area on a small copy, then centre-crop that to card shape. Landscape cards (lit area
// wider than tall) keep their 7:5 shape and are drawn turned 90° (rot), like in a binder page.
function cardCrop(img) {
  const S = 96, c = document.createElement('canvas'); c.width = c.height = S
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0, S, S)
  let x0 = 0, x1 = S - 1, y0 = 0, y1 = S - 1
  try {
    const d = g.getImageData(0, 0, S, S).data
    const lit = (x, y) => { const i = (y * S + x) * 4; return Math.max(d[i], d[i + 1], d[i + 2]) > 28 }
    const colLit = x => { let n = 0; for (let y = 0; y < S; y++) n += lit(x, y); return n > S * 0.04 }
    const rowLit = y => { let n = 0; for (let x = 0; x < S; x++) n += lit(x, y); return n > S * 0.04 }
    while (x0 < x1 && !colLit(x0)) x0++
    while (x1 > x0 && !colLit(x1)) x1--
    while (y0 < y1 && !rowLit(y0)) y0++
    while (y1 > y0 && !rowLit(y1)) y1--
    if (x1 - x0 < S * 0.2 || y1 - y0 < S * 0.2) { x0 = y0 = 0; x1 = y1 = S - 1 }
  } catch { /* tainted canvas: fall back to the whole frame */ }
  const kx = img.width / S, ky = img.height / S
  let bx = x0 * kx, by = y0 * ky, bw = (x1 - x0 + 1) * kx, bh = (y1 - y0 + 1) * ky
  const rot = bw > bh * 1.1, A = rot ? 1 / CARD_ASPECT : CARD_ASPECT
  // A graded slab is much longer than a card (about 3:5): keep the whole slab, flag it
  // so its window is drawn at slab scale.
  const long = Math.max(bw, bh) / Math.min(bw, bh)
  if (long > 1.55 && long < 1.95) return { sx: bx, sy: by, sw: bw, sh: bh, rot, slab: true }
  // otherwise centre-crop the lit box to card shape (5:7, or 7:5 for landscape)
  let sw = bw, sh = bh
  if (sw / sh > A) sw = sh * A; else sh = sw / A
  return { sx: bx + (bw - sw) / 2, sy: by + (bh - sh) / 2, sw, sh, rot, slab: false }
}

// Draw a cropped card into (x, y, w, h) with slightly rounded corners on the well's ink.
// turn: draw a landscape card rotated 90° clockwise to fill a portrait box.
function drawCropped(g, img, crop, x, y, w, h, r, turn = false) {
  g.save(); roundRect(g, x, y, w, h, r); g.clip()
  if (turn) { g.translate(x + w / 2, y + h / 2); g.rotate(Math.PI / 2); g.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, -h / 2, -w / 2, h, w) }
  else g.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, x, y, w, h)
  g.restore()
}
const loadImg = (src) => new Promise((res) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => res(null); i.src = src })

function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath() }

// ---------------------------------------------------------------- audio (Web Audio, all synthesized)
function makeAudio() {
  const AC = window.AudioContext || window.webkitAudioContext
  const ctx = new AC()
  const master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination)
  master.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 2.5)
  const sr = ctx.sampleRate
  const noise = (brown) => {
    const b = ctx.createBuffer(1, sr * 4, sr), d = b.getChannelData(0); let last = 0
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5 } else d[i] = w }
    const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; return s
  }
  // room tone: brown noise through a low shelf + a quiet 55 Hz hum
  const room = noise(true), roomF = ctx.createBiquadFilter(); roomF.type = 'lowpass'; roomF.frequency.value = 380
  const roomG = ctx.createGain(); roomG.gain.value = 0.35; room.connect(roomF).connect(roomG).connect(master); room.start()
  const hum = ctx.createOscillator(); hum.frequency.value = 55; const humG = ctx.createGain(); humG.gain.value = 0.018
  hum.connect(humG).connect(master); hum.start()
  // wind: white noise, band-passed, swells with scroll speed
  const wind = noise(false), windF = ctx.createBiquadFilter(); windF.type = 'bandpass'; windF.Q.value = 0.8; windF.frequency.value = 500
  const windG = ctx.createGain(); windG.gain.value = 0; wind.connect(windF).connect(windG).connect(master); wind.start()
  const clickBuf = ctx.createBuffer(1, Math.floor(sr * 0.06), sr); { const d = clickBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6) }
  return {
    ctx,
    setWind(v, depth) {
      const t = ctx.currentTime
      windG.gain.setTargetAtTime(0.03 + v * 0.22, t, 0.15)
      windF.frequency.setTargetAtTime(350 + v * 1400 + depth * 200, t, 0.2)
    },
    clack(vol = 0.3, pitch = 1) {
      const t = ctx.currentTime
      const s = ctx.createBufferSource(); s.buffer = clickBuf; s.playbackRate.value = pitch * (0.9 + Math.random() * 0.2)
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600 * pitch; f.Q.value = 4
      const g = ctx.createGain(); g.gain.value = vol
      s.connect(f).connect(g).connect(master); s.start(t)
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 180 * pitch
      const og = ctx.createGain(); og.gain.setValueAtTime(vol * 0.25, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.04)
      o.connect(og).connect(master); o.start(t); o.stop(t + 0.05)
    },
    whoosh(up = true) {
      const t = ctx.currentTime, s = noise(false), f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4
      f.frequency.setValueAtTime(up ? 300 : 1800, t); f.frequency.exponentialRampToValueAtTime(up ? 1800 : 300, t + 0.7)
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8)
      s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + 0.85)
    },
    mute(m) { master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.2) },
    close() { try { ctx.close() } catch {} },
  }
}

// ---------------------------------------------------------------- main
export async function start(root, { onExit } = {}) {
  // fonts
  if (!document.getElementById('hw-fonts')) {
    const l = document.createElement('link'); l.id = 'hw-fonts'; l.rel = 'stylesheet'
    l.href = 'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800&family=Inter:wght@300;400;500;600;700;800&display=swap'
    document.head.appendChild(l)
  }
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style)

  root.classList.add('hw')
  root.innerHTML = `
    <div class="hw-scroll"><div class="hw-spacer"></div></div>
    <div class="hw-ui">
      <div class="hw-top">${LOCKUP(30)}<div class="hw-row"><button class="hw-btn" data-sound>Sound off</button><button class="hw-btn" data-skip>Skip intro →</button></div></div>
      ${CHAPTERS.map((c, i) => `<div class="hw-ch" data-ch="${i}"><h2>${letters(c.h)}</h2>${c.p ? `<p>${c.p}</p>` : ''}${c.cta ? `<div class="cta hw-row"><button class="hw-btn solid" data-skip>Enter CardHQ</button><button class="hw-btn" data-replay>Back to the top</button></div>` : ''}</div>`).join('')}
      <div class="hw-zname">Now showing<b></b></div>
      <div class="hw-hint">Scroll to descend<i></i></div>
      <div class="hw-panel"><div><b></b><span></span></div><div class="hw-row"><a class="hw-btn solid" data-open href="#">View on Instagram →</a><button class="hw-btn" data-close>Back to the well</button></div></div>
      <div class="hw-gate">
        ${LOCKUP(52)}
        <h1>Every Card.<br>Every Checklist.</h1>
        <p>Searchable checklists for every sports and TCG set, broken down by base, inserts, parallels and autos.</p>
        <div class="hw-row"><button class="hw-btn solid" data-enter="sound">Enter with sound</button><button class="hw-btn" data-enter="quiet">Enter quietly</button></div>
        <button class="skip" data-skip>Skip to CardHQ</button>
      </div>
    </div>`
  const $ = s => root.querySelector(s)
  const scroller = $('.hw-scroll'), gate = $('.hw-gate'), hint = $('.hw-hint'), panel = $('.hw-panel'), zname = $('.hw-zname')
  const chEls = [...root.querySelectorAll('.hw-ch')]

  let audio = null, muted = true, disposed = false, ready = false
  const exit = () => {
    if (disposed) return
    disposed = true
    root.style.opacity = '0'
    setTimeout(() => {
      if (ready) cleanup(); else { audio && audio.close(); style.remove(); root.innerHTML = '' }
      onExit && onExit()
    }, 800)
  }
  root.querySelectorAll('[data-skip]').forEach(b => b.addEventListener('click', exit))
  $('[data-replay]').addEventListener('click', () => scroller.scrollTo({ top: 0, behavior: 'smooth' }))
  const soundBtn = $('[data-sound]')
  const setSound = on => {
    if (on && !audio) { try { audio = makeAudio() } catch { audio = null } }
    muted = !on; audio && audio.mute(muted)
    soundBtn.textContent = on ? 'Sound on' : 'Sound off'
  }
  soundBtn.addEventListener('click', () => setSound(muted))
  root.querySelectorAll('[data-enter]').forEach(b => b.addEventListener('click', () => {
    setSound(b.dataset.enter === 'sound')
    gate.style.opacity = '0'; gate.style.pointerEvents = 'none'
    setTimeout(() => gate.remove(), 1000)
  }))

  // data + textures
  const deck = await fetch('/well/cards.json').then(r => r.json())
  const lowMem = innerWidth < 700 || (navigator.deviceMemory && navigator.deviceMemory <= 4)
  const pick = lowMem ? deck.cards.slice(0, 20) : deck.cards
  await Promise.race([
    Promise.all([document.fonts.load('800 50px "Barlow Condensed"'), document.fonts.load('500 17px Inter'), document.fonts.load('800 24px Inter')]),
    new Promise(r => setTimeout(r, 2500)),
  ]).catch(() => {})
  if (disposed) return
  const imgs = (await Promise.all(pick.map(c => loadImg('/well/cards/' + c.f)))).map((im, i) => im && { im, card: pick[i], n: deck.cards.indexOf(pick[i]) + 1 }).filter(Boolean)
  if (disposed) return
  imgs.forEach(x => { x.crop = cardCrop(x.im) })
  // Checklists for some cards (public/well/checklists.json, keyed by scan file): the card's own
  // set, its player's sections first. Each becomes one tall page texture that scrolls behind it.
  const lists = await fetch('/well/checklists.json').then(r => r.ok ? r.json() : {}).catch(() => ({}))
  if (disposed) return
  imgs.forEach(x => {
    const l = lists[x.card.f]; if (!l) return
    x.list = l
    const t = new THREE.CanvasTexture(drawPage(l))
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping
    x.page = t
  })
  const sets = imgs.map(x => ({ name: deck.by + ' · No. ' + x.n, post: x.card.post, from: x.list ? x.list.name : 'From the collection' }))

  // Window size from the card's real shape: raw cards share a long side, slabs are bigger,
  // horizontal cards lie horizontal. A checklist window is bigger than its card (capped to the row).
  imgs.forEach(x => {
    const A = x.crop.sw / x.crop.sh, L = CARD_L * (x.crop.slab ? SLAB_K : 1)
    let w = A < 1 ? L * A : L, h = A < 1 ? L : L / A
    if (x.list) {   // shrink the card if needed so its checklist shows above, below and either side
      const s = Math.min(1, ROW_H / BACK_K / h); w *= s; h *= s
      x.back = { w: Math.max(w * 2.3, h * 1.05), h: h * BACK_K }
    }
    x.size = { w, h }
  })

  // One atlas holds every card, each fitted upright in a square cell with a dark gutter so
  // mipmaps don't bleed neighbours.
  const CELL = lowMem ? 192 : 288, PAD = 4, SLOT = CELL + PAD * 2
  const ACOLS = Math.ceil(Math.sqrt(imgs.length)), AROWS = Math.ceil(imgs.length / ACOLS)
  const atlasCv = document.createElement('canvas'); atlasCv.width = ACOLS * SLOT; atlasCv.height = AROWS * SLOT
  {
    const g = atlasCv.getContext('2d'); g.fillStyle = INK; g.fillRect(0, 0, atlasCv.width, atlasCv.height)
    imgs.forEach((x, i) => {
      const A = x.crop.sw / x.crop.sh, cw = A < 1 ? CELL * A : CELL, ch = A < 1 ? CELL : CELL / A
      const cx = (i % ACOLS) * SLOT + PAD, cy = Math.floor(i / ACOLS) * SLOT + PAD
      drawCropped(g, x.im, x.crop, cx, cy, cw, ch, Math.min(cw, ch) * 0.035)
      x.uv = [cx / atlasCv.width, cy / atlasCv.height, (cx + cw) / atlasCv.width, (cy + ch) / atlasCv.height]
    })
  }
  const atlas = new THREE.CanvasTexture(atlasCv)
  atlas.colorSpace = THREE.SRGBColorSpace; atlas.flipY = false
  const cellUV = i => imgs[i].uv   // [u0, v0, u1, v1] with v down the canvas (flipY off)

  // Zoetrope: two reusable canvases (A = showing, B = next), redrawn as the reel advances.
  const zCv = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = lowMem ? 1024 : CARD_W; c.height = c.width / 2; return c })
  const zTex = zCv.map(c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t })
  const zDraw = (slot, i) => { drawCard(zCv[slot], imgs[i].im); zTex[slot].needsUpdate = true }
  zDraw(0, 0); zDraw(1, 1 % imgs.length)

  // Unrolled card: one reusable canvas, redrawn at full resolution from the scan on each click.
  // Its shape follows the card (vertical, horizontal or slab), long side 1008.
  const focusCv = document.createElement('canvas'); focusCv.width = 720; focusCv.height = Math.round(720 / CARD_ASPECT)
  const focusTex = new THREE.CanvasTexture(focusCv); focusTex.colorSpace = THREE.SRGBColorSpace

  // renderer
  const mobile = innerWidth < 700
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75))
  renderer.setSize(innerWidth, innerHeight)
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95
  root.insertBefore(renderer.domElement, root.firstChild)
  renderer.domElement.style.pointerEvents = 'none'
  atlas.anisotropy = focusTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(INK)
  scene.fog = new THREE.FogExp2(INK, 0.02)
  const camera = new THREE.PerspectiveCamera(mobile ? 74 : 60, innerWidth / innerHeight, 0.1, 400)

  // rings of card windows: ROWS rows each, one merged mesh per ring, all sampling the atlas
  const rings = [], wins = []   // wins[id] = { ring, a, y, r, angW, h, card }
  const bezelMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(BONE).multiplyScalar(1.5), toneMapped: false })
  const ringMat = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, side: THREE.DoubleSide })
  const BASE = 0.85, HOVER = 1.15, GONE = 0.03
  const VPW = (WIN_SEGS + 1) * 2   // vertices per window
  // Point on a window: u 0..1 left→right as seen from inside the well, v 0..1 bottom→top.
  // w.pop (0..1) pulls the pane toward the centre, keeping its width.
  const winPoint = (w, u, v, out) => {
    const r = w.r - w.pop * POP, a = w.a - (u - 0.5) * w.angW * (w.r / r)
    return out.set(Math.sin(a) * r, w.y + (v - 0.5) * w.h, Math.cos(a) * r)
  }
  const tv = new THREE.Vector3()
  for (let i = 0; i < LEVELS; i++) {
    const r = 13 - i * 1.25, C = Math.PI * 2 * r
    const group = new THREE.Group(); group.position.y = -i * SPACING - 1
    const pos = [], uvs = [], cols = [], idx = [], backs = new Map()   // backs: card → checklist window arrays
    let stops = null
    for (let row = 0; row < ROWS; row++) {
      const y = (row - (ROWS - 1) / 2) * (ROW_H + WIN_GAP)
      // fill the row with cards until the next one won't fit, then share out the spare room
      const picks = []; let used = 0
      for (let k = 0; ; k++) {
        const card = (k * 3 + row * 17 + i * 11) % imgs.length, x = imgs[card], ww = x.back ? x.back.w : x.size.w
        if (picks.length && used + ww + WIN_GAP * (picks.length + 1) > C) break
        picks.push(card); used += ww
      }
      const gap = (C - used) / picks.length
      let edge = 0
      const angles = picks.map(card => { const x = imgs[card], ww = x.back ? x.back.w : x.size.w, a = (edge + ww / 2) / r; edge += ww + gap; return a })
      if (row === 0) stops = angles.map(a => a - angles[0])
      picks.forEach((card, k) => {
        const x = imgs[card], a = angles[k]
        if (x.back) {   // checklist window just behind the card, scrolling its own page
          const B = backs.get(card) || { pos: [], uvs: [], idx: [] }; backs.set(card, B)
          const rb = r + 0.06, bw = { a, y, r: rb, angW: x.back.w / rb, h: x.back.h, pop: 0 }
          const span = (x.back.h / x.back.w) * (PAGE_W / PAGE_H), start = hash('s' + i + row + k) * 0.6, b = B.pos.length / 3
          for (let s = 0; s <= WIN_SEGS; s++) for (const v of [0, 1]) {
            winPoint(bw, s / WIN_SEGS, v, tv); B.pos.push(tv.x, tv.y, tv.z); B.uvs.push(s / WIN_SEGS, 1 - span - start + v * span)
          }
          for (let s = 0; s < WIN_SEGS; s++) { const q = b + s * 2; B.idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3) }
        }
        const w = { ring: group, a, y, r, angW: x.size.w / r, h: x.size.h, card, v0: pos.length / 3, pop: 0 }
        const [u0, v0, u1, v1] = cellUV(card), b = pos.length / 3
        for (let s = 0; s <= WIN_SEGS; s++) {
          const u = s / WIN_SEGS
          for (const v of [0, 1]) {
            winPoint(w, u, v, tv); pos.push(tv.x, tv.y, tv.z)
            uvs.push(lerp(u0, u1, u), lerp(v1, v0, v)); cols.push(BASE, BASE, BASE)
          }
        }
        for (let s = 0; s < WIN_SEGS; s++) { const q = b + s * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3) }
        wins.push(w)
      })
    }
    // stepping: k windows moved so far (along row 0's own widths), t = time into the current hold+slide
    group.userData = { dir: i % 2 ? -1 : 1, r, base: wins.length - pos.length / 3 / VPW, stops, k: 0, t: (i * 0.53) % (STEP_HOLD + STEP_MOVE) }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
    geo.setIndex(idx); geo.computeBoundingSphere()
    const mesh = new THREE.Mesh(geo, ringMat); mesh.userData.ring = group
    group.add(mesh); group.userData.mesh = mesh
    for (const [card, B] of backs) {
      const x = imgs[card]
      x.backMat = x.backMat || new THREE.MeshBasicMaterial({ map: x.page, side: THREE.DoubleSide, color: 0xc4c4c4 })
      const bg = new THREE.BufferGeometry()
      bg.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3))
      bg.setAttribute('uv', new THREE.Float32BufferAttribute(B.uvs, 2))
      bg.setIndex(B.idx); bg.computeBoundingSphere()
      group.add(new THREE.Mesh(bg, x.backMat))
    }
    const half = ROWS * (ROW_H + WIN_GAP) / 2
    for (const yy of [half + 0.12, -half - 0.12]) {
      const tor = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 6, 160), bezelMat)
      tor.rotation.x = Math.PI / 2; tor.position.y = yy; group.add(tor)
    }
    scene.add(group); rings.push(group)
  }
  const ringMeshes = rings.map(g => g.userData.mesh)
  const setWinShade = (id, k) => {
    const w = wins[id], col = w.ring.userData.mesh.geometry.attributes.color
    for (let j = 0; j < VPW; j++) col.setXYZ(w.v0 + j, k, k, k)
    col.needsUpdate = true
  }
  const winWorld = (id, out) => winPoint(wins[id], 0.5, 0.5, out).applyMatrix4(wins[id].ring.matrixWorld)
  // rewrite one pane's vertices (after its pop changes)
  const setWinGeo = id => {
    const w = wins[id], p = w.ring.userData.mesh.geometry.attributes.position
    for (let s = 0, j = w.v0; s <= WIN_SEGS; s++) for (const v of [0, 1]) { winPoint(w, s / WIN_SEGS, v, tv); p.setXYZ(j++, tv.x, tv.y, tv.z) }
    p.needsUpdate = true
  }
  let featured = null      // the pane you're facing; it steps forward
  const popping = new Set()

  // the bottom: pool of light, figure, zoetrope screen
  const poolTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    gr.addColorStop(0, 'rgba(80,150,220,0.95)'); gr.addColorStop(0.35, 'rgba(31,95,148,0.55)'); gr.addColorStop(1, 'rgba(0,49,83,0)')
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
  })()
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.35, metalness: 0.2 }))
  floor.rotation.x = -Math.PI / 2; floor.position.y = BOTTOM - 0.01; scene.add(floor)
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
  pool.rotation.x = -Math.PI / 2; pool.position.y = BOTTOM + 0.01; scene.add(pool)
  const spot = new THREE.SpotLight(PRUSSIAN, 260, 0, 0.42, 0.6, 2); spot.position.set(0, BOTTOM + 9, 0.5)
  spot.target.position.set(0, BOTTOM, 0); scene.add(spot, spot.target)
  scene.add(new THREE.HemisphereLight(0x1a2a40, 0x050404, 0.35))
  const rim = new THREE.PointLight(0xf2ede4, 22, 14, 2); rim.position.set(0, BOTTOM + 2.8, -4.2); scene.add(rim)

  // The figure: Remy (Mixamo), painted solid dark so he reads as a shadowed person in the
  // blue pool. He's hidden until the camera reaches the bottom, then drops into the well
  // (Mixamo "Hard Landing", pinned in place) and rolls into "Breathing Idle".
  // figure.glb = Remy + both clips, textures stripped, quantized. +Z is "forward" for the yaw below.
  const figure = new THREE.Group(); figure.position.y = BOTTOM; figure.visible = false
  let mixer = null, landAct = null, idleAct = null, landed = false
  const figMat = new THREE.MeshStandardMaterial({ color: 0x0d0f14, roughness: 0.55, metalness: 0.1 })
  new GLTFLoader().load('/well/figure.glb', gltf => {
    if (disposed) return
    const model = gltf.scene
    model.traverse(o => {
      if (!o.isMesh) return
      o.frustumCulled = false // skinned bounds don't follow the animation
      o.material.dispose(); o.material = figMat
    })
    const box = new THREE.Box3().setFromObject(model)
    model.scale.setScalar(2.85 / Math.max(0.01, box.max.y - box.min.y)) // same height as the old figure
    figure.add(model)
    mixer = new THREE.AnimationMixer(model)
    const clip = n => gltf.animations.find(a => a.name === n)
    idleAct = mixer.clipAction(clip('idle'))
    landAct = mixer.clipAction(clip('land')); landAct.setLoop(THREE.LoopOnce, 1); landAct.clampWhenFinished = true
    mixer.addEventListener('finished', e => { if (e.action === landAct) { idleAct.reset().play(); landAct.crossFadeTo(idleAct, 0.6, false) } })
  }, undefined, err => console.warn('[well] figure unavailable', err))
  const dropIn = () => { if (landed || !mixer) return; landed = true; figure.visible = true; landAct.reset().play() }
  scene.add(figure)

  const zMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, toneMapped: false, fog: false,
    uniforms: { mapA: { value: zTex[0] }, mapB: { value: zTex[1] }, uProg: { value: 0 }, uSlits: { value: 16 }, uRep: { value: 0.32 }, uOffA: { value: 0 }, uOffB: { value: 0 }, uGlow: { value: 1.0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D mapA, mapB; uniform float uProg, uSlits, uRep, uOffA, uOffB, uGlow; varying vec2 vUv;
      void main(){
        float k = floor(vUv.x*uSlits), f = fract(vUv.x*uSlits);
        float o = clamp(uProg*uSlits - k, 0.0, 1.0);
        float m = step(abs(f-0.5), o*0.5);
        vec2 q = vec2(vUv.x, (1.0-uRep)*0.5 + vUv.y*uRep);
        vec3 a = texture2D(mapA, q).rgb;
        vec3 b = texture2D(mapB, q).rgb;
        vec3 c = mix(a, b, m);
        float trans = sin(3.14159*uProg);
        float edge = smoothstep(0.0, 0.06, min(f, 1.0-f));
        c *= mix(1.0, mix(0.25, 1.0, edge), trans);
        c += vec3(0.95,0.93,0.89) * (1.0-edge) * trans * 0.35;
        gl_FragColor = vec4(c*uGlow, 1.0);
      }`,
  })
  const zR = 6.2, zLen = 1.85, zH = 5
  const zGeo = new THREE.CylinderGeometry(zR, zR, zH, 64, 1, true, -zLen / 2, zLen)
  { const uv = zGeo.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setX(j, 1 - uv.getX(j)) }
  const zScreen = new THREE.Mesh(zGeo, zMat); zScreen.rotation.y = Math.PI; zScreen.position.y = BOTTOM + 2.9; scene.add(zScreen)
  zMat.uniforms.uRep.value = Math.min(1, 2 / ((zR * zLen) / zH))   // 2:1 canvas on a wider screen: crop top/bottom
  const z = { a: 0, b: 1 % imgs.length, sa: 0, t: 0, offA: 0, offB: 0, lastSlit: -1 }   // sa = canvas slot showing card a

  // post: bloom → output → grain / vignette / speed streaks
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.4, 0.35, 0.86)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  const lens = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVel: { value: 0 }, uRes: { value: new THREE.Vector2(innerWidth, innerHeight) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uTime, uVel; uniform vec2 uRes; varying vec2 vUv;
      float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        vec2 d = vUv-0.5; float s = uVel*0.045;
        vec3 c = vec3(0.0);
        for(int i=0;i<12;i++){ float t=float(i)/11.0; vec2 o = d*s*t;
          c.r += texture2D(tDiffuse, vUv-o*1.06).r; c.g += texture2D(tDiffuse, vUv-o).g; c.b += texture2D(tDiffuse, vUv-o*0.94).b; }
        c /= 12.0;
        c *= smoothstep(1.05, 0.3, length(d*vec2(1.0,1.15))*1.25);
        float n = rnd(floor(vUv*uRes) + fract(uTime*7.0)*97.0);
        c += (n-0.5)*0.055;
        gl_FragColor = vec4(c, 1.0);
      }`,
  })
  composer.addPass(lens)

  // input
  const pointer = new THREE.Vector2(0, 0), look = { x: 0, y: 0 }
  const ray = new THREE.Raycaster()
  let hovered = null, focus = null
  scroller.addEventListener('pointermove', e => { pointer.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1) })
  scroller.addEventListener('click', () => { if (!focus && hovered != null) openScreen(hovered) })
  const onKey = e => { if (e.key === 'Escape' && focus) closeScreen() }
  addEventListener('keydown', onKey)
  $('[data-close]').addEventListener('click', () => closeScreen())

  // click: pull a card off the wall and unroll it flat toward you
  const FX = 12, FY = 8   // focus mesh segments
  const focusGeoTpl = new THREE.PlaneGeometry(1, 1, FX, FY)   // uv 0..1; positions rewritten every frame
  function curvedInto(id, geo, out) {
    const w = wins[id], uv = geo.attributes.uv; w.ring.updateMatrixWorld()
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = uv.getY(i)
      winPoint(w, u, v, tv).applyMatrix4(w.ring.matrixWorld); out.set([tv.x, tv.y, tv.z], i * 3)
    }
  }
  function openScreen(id) {
    const w = wins[id], x = imgs[w.card]
    const A = x.crop.sw / x.crop.sh, fw = Math.round(A < 1 ? 1008 * A : 1008), fh = Math.round(A < 1 ? 1008 : 1008 / A)
    if (focusCv.width !== fw) { focusCv.width = fw; focusCv.height = fh; focusTex.dispose() }   // new size: re-allocate on the GPU
    { const g = focusCv.getContext('2d'); g.fillStyle = INK; g.fillRect(0, 0, focusCv.width, focusCv.height)
      drawCropped(g, x.im, x.crop, 0, 0, focusCv.width, focusCv.height, Math.min(fw, fh) * 0.03); focusTex.needsUpdate = true }
    const geo = focusGeoTpl.clone(), curved = new Float32Array(geo.attributes.position.array.length)
    curvedInto(id, geo, curved)
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: focusTex, side: THREE.DoubleSide, toneMapped: true, fog: false }))
    mesh.frustumCulled = false; mesh.renderOrder = 10
    scene.add(mesh); setWinShade(id, GONE)
    focus = { id, mesh, curved, t: 0, dir: 1, aspect: fw / fh }
    scroller.style.overflowY = 'hidden'
    const s = sets[w.card]
    panel.querySelector('b').textContent = s.name
    panel.querySelector('span').textContent = s.from
    const open = panel.querySelector('[data-open]'); open.href = s.post; open.target = '_blank'; open.rel = 'noreferrer'
    if (audio && !muted) { audio.clack(0.4, 0.7); audio.whoosh(true) }
  }
  function closeScreen() {
    if (!focus || focus.dir < 0) return
    focus.dir = -1; panel.classList.remove('on')
    curvedInto(focus.id, focus.mesh.geometry, focus.curved)   // the ring may have stepped: fly back to where the pane is now
    if (audio && !muted) audio.whoosh(false)
  }
  const flatV = new THREE.Vector3()
  function updateFocus(dt) {
    const f = focus; if (!f) return
    f.t = clamp(f.t + f.dir * dt / 0.95, 0, 1)
    const e = ease(f.t)
    const d = 5.2, vh = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), vw = vh * camera.aspect
    let H = vh * (f.aspect > 1 ? 0.5 : 0.6), W = H * f.aspect
    if (W > vw * 0.9) { W = vw * 0.9; H = W / f.aspect }
    const pos = f.mesh.geometry.attributes.position, uv = f.mesh.geometry.attributes.uv
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i), vv = uv.getY(i)
      flatV.set((u - 0.5) * W, (vv - 0.5) * H + vh * 0.1, -d).applyMatrix4(camera.matrixWorld)
      // unroll: columns flatten in order from the centre outward
      const col = Math.abs(u - 0.5) * 2
      const ce = ease(clamp(e * 1.35 - col * 0.35, 0, 1))
      pos.setXYZ(i, lerp(f.curved[i * 3], flatV.x, ce), lerp(f.curved[i * 3 + 1], flatV.y, ce), lerp(f.curved[i * 3 + 2], flatV.z, ce))
    }
    pos.needsUpdate = true
    if (f.dir > 0 && f.t > 0.85) panel.classList.add('on')
    if (f.dir < 0 && f.t === 0) {
      scene.remove(f.mesh); f.mesh.geometry.dispose(); f.mesh.material.dispose()
      setWinShade(f.id, f.id === hovered ? HOVER : BASE); focus = null; scroller.style.overflowY = 'auto'
    }
  }

  // camera path
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3()
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3(), tmpD = new THREE.Vector3()
  function descent(d, out, target) {
    const y = lerp(1.5, BOTTOM + 9.5, ease(d))
    const yaw = d * 2.6 + look.x * 0.7, pitch = -0.18 - 0.28 * d + look.y * 0.28
    out.set(0, y, 0)
    target.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).add(out)
  }
  function bottomView(out, target) {
    out.set(look.x * 0.8, BOTTOM + 2.3 + look.y * 0.4, 5.4)
    target.set(look.x * 1.5, BOTTOM + 2.3 + look.y * 0.8, -6)
  }
  function cameraAt(p) {
    if (p < 0.74) { descent(p / 0.74, camPos, camLook); return }
    if (p < 0.84) { const t = ease(seg(p, 0.74, 0.84)); descent(1, tmpA, tmpB); bottomView(tmpC, tmpD); camPos.lerpVectors(tmpA, tmpC, t); camLook.lerpVectors(tmpB, tmpD, t); return }
    if (p < 0.91) { bottomView(camPos, camLook); return }
    const t = ease(seg(p, 0.91, 1)); bottomView(tmpA, tmpB)
    camPos.lerpVectors(tmpA, tmpC.set(0, 34, 2.5), t)
    camLook.lerpVectors(tmpB, tmpD.set(0, BOTTOM, 0), Math.min(1, t * 1.4))
  }

  // loop
  let p = 0, pTarget = 0, vel = 0, last = performance.now(), time = 0, frame = 0, raf = 0
  let figYaw = 0
  const watchPos = new THREE.Vector3(), fwd = new THREE.Vector3(), sp = new THREE.Vector3()
  function tick(now) {
    raf = requestAnimationFrame(tick)
    const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt; frame++
    const max = scroller.scrollHeight - scroller.clientHeight
    pTarget = max > 0 ? scroller.scrollTop / max : 0
    const prev = p
    p = lerp(p, pTarget, 1 - Math.pow(0.0025, dt))
    const raw = Math.abs(p - prev) / Math.max(dt, 1e-3)
    vel = lerp(vel, clamp(raw * 4.5, 0, 1.6), 1 - Math.pow(0.02, dt))
    look.x = lerp(look.x, pointer.x, 1 - Math.pow(0.05, dt)); look.y = lerp(look.y, pointer.y, 1 - Math.pow(0.05, dt))

    // panes: each ring rests, then slides exactly one pane over and settles (scrolling hurries
    // the rest). Rings stop while a card is open.
    if (!focus) for (const g of rings) {
      const u = g.userData
      u.t += dt * (1 + vel * 2.5)
      if (u.t >= STEP_HOLD + STEP_MOVE) {
        u.t -= STEP_HOLD + STEP_MOVE; u.k++
        if (audio && !muted) audio.clack(0.07, 0.55)
      }
      const n = u.stops.length, at = k => Math.floor(k / n) * Math.PI * 2 + u.stops[k % n]   // k-th window's offset from the first
      g.rotation.y = u.dir * lerp(at(u.k), at(u.k + 1), ease(clamp((u.t - STEP_HOLD) / STEP_MOVE, 0, 1)))
    }
    // checklists scroll down their pages behind the cards (faster while you scroll)
    for (const x of imgs) if (x.page) {
      x.page.offset.y -= 0.012 * (1 + vel * 6) * dt * (focus ? 0.1 : 1)
      if (x.page.offset.y < -1) x.page.offset.y += 1
    }
    // the faced pane eases forward, the one before it eases back
    for (const id of popping) {
      const w = wins[id], want = id === featured ? 1 : 0
      w.pop = lerp(w.pop, want, 1 - Math.pow(0.004, dt)); if (Math.abs(w.pop - want) < 0.002) w.pop = want
      setWinGeo(id); if (w.pop === 0 && want === 0) popping.delete(id)
    }

    if (!focus) { cameraAt(p); camera.position.copy(camPos); camera.lookAt(camLook) }
    camera.updateMatrixWorld()
    scene.fog.density = lerp(0.022, 0.004, seg(p, 0.9, 1))

    // zoetrope: hold, then crank open slit by slit
    z.t += dt; z.offA -= dt * 0.03; z.offB -= dt * 0.03
    const HOLD = 2.4, OPEN = 1.1
    let prog = 0
    if (z.t > HOLD) prog = clamp((z.t - HOLD) / OPEN, 0, 1)
    const slit = Math.floor(prog * zMat.uniforms.uSlits.value)
    if (prog > 0 && slit !== z.lastSlit && slit < zMat.uniforms.uSlits.value) {
      z.lastSlit = slit
      const near = seg(p, 0.6, 0.8) * (1 - seg(p, 0.94, 1))
      if (audio && !muted && near > 0.05) audio.clack(0.22 * near, 1 + slit * 0.02)
    }
    if (prog >= 1) {
      // B becomes the showing card; the old A canvas is redrawn with the next card
      z.a = z.b; z.b = (z.b + 1) % imgs.length; z.sa ^= 1; z.offA = z.offB; z.offB = 0; z.t = 0; z.lastSlit = -1; prog = 0
      zDraw(z.sa ^ 1, z.b)
      zMat.uniforms.mapA.value = zTex[z.sa]; zMat.uniforms.mapB.value = zTex[z.sa ^ 1]
    }
    zMat.uniforms.uProg.value = prog; zMat.uniforms.uOffA.value = z.offA; zMat.uniforms.uOffB.value = z.offB
    zname.style.opacity = String(seg(p, 0.78, 0.82) * (1 - seg(p, 0.9, 0.93)))
    const zb = zname.querySelector('b'), zn = sets[prog > 0.5 ? z.b : z.a].name; if (zb.textContent !== zn) zb.textContent = zn

    // hover + who the figure watches
    if (!focus && frame % 2 === 0) {
      ray.setFromCamera(pointer, camera)
      const hit = ray.intersectObjects(ringMeshes, false)[0]
      const h = hit && hit.distance < 40 ? hit.object.userData.ring.userData.base + Math.floor(hit.faceIndex / (WIN_SEGS * 2)) : null
      if (h !== hovered) {
        if (hovered != null) setWinShade(hovered, BASE)
        hovered = h; if (hovered != null) setWinShade(hovered, HOVER)
        scroller.style.cursor = hovered != null ? 'pointer' : ''
      }
    }
    if (frame % 4 === 0) {
      camera.getWorldDirection(fwd); let best = -1, ahead = null
      for (let id = 0; id < wins.length; id++) { const d = winWorld(id, sp).sub(camera.position).normalize().dot(fwd); if (d > best) { best = d; ahead = id } }
      if (!focus) {
        const f = best > 0.93 && p < 0.76 ? ahead : null
        if (f !== featured) { featured = f; if (f != null) popping.add(f) }
      }
      const target = focus ? focus.id : hovered != null ? hovered : ahead
      if (target != null) winWorld(target, watchPos)
    }
    const want = Math.atan2(watchPos.x - figure.position.x, watchPos.z - figure.position.z)
    let dY = want - figYaw; dY = Math.atan2(Math.sin(dY), Math.cos(dY))
    figYaw += dY * (1 - Math.pow(0.08, dt)); figure.rotation.y = figYaw
    if (p > 0.77) dropIn()
    if (mixer) mixer.update(dt)

    updateFocus(dt)

    // type + hints
    CHAPTERS.forEach((c, i) => chEls[i].classList.toggle('on', !focus && p >= c.a && p <= c.b))
    hint.style.opacity = String(1 - seg(p, 0.005, 0.03))
    if (audio && !muted) audio.setWind(vel, seg(p, 0, 0.8))

    lens.uniforms.uTime.value = time; lens.uniforms.uVel.value = vel
    bloom.strength = 0.38 + vel * 0.22 + seg(p, 0.92, 1) * 0.22
    composer.render()
  }
  raf = requestAnimationFrame(tick)
  ready = true

  const onResize = () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix()
    renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight)
    lens.uniforms.uRes.value.set(innerWidth, innerHeight)
  }
  addEventListener('resize', onResize)

  function cleanup() {
    cancelAnimationFrame(raf)
    removeEventListener('resize', onResize); removeEventListener('keydown', onKey)
    audio && audio.close()
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { o.material.map && o.material.map.dispose(); o.material.dispose() } })
    ;[atlas, focusTex, ...zTex, ...imgs.filter(x => x.page).map(x => x.page)].forEach(t => t.dispose()); focusGeoTpl.dispose()
    composer.dispose && composer.dispose()
    renderer.dispose(); renderer.forceContextLoss()
    style.remove(); root.innerHTML = ''
  }
  return { exit }
}
