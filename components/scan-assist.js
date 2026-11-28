'use client'
// My Collection → Scan Assist (Chrome / Edge on a computer; runs entirely in the browser).
// Watches the folder your scanner saves to (File System Access API). For each scan it finds up to 4
// cards on the black background (lib/card-find.js), crops and straightens each — raw, one-touch,
// Card Saver or slab, told apart by size at the scan's dpi — and saves them to Cropped/ as
// "Scan 283_1.jpg", "Scan 283_2.jpg"…; the back scan "Scan 283 B.jpg" becomes "Scan 283_1 B.jpg"…
// (cards flipped over on the glass mirror left↔right, so backs are matched by mirrored position).
// Scans it isn't sure about go to Review/ with the reason and a debug image. Nothing is uploaded
// unless "Add to my collection" is on; then the cropped cards go through the normal uploader.
import { useEffect, useRef, useState } from 'react'
import { ACCENT, ACCENT_TEXT, title, eyebrow } from '../lib/theme'
import { card, btnAccent, btnGhost, btnSmall, input, muted, plural, Toggle } from './collection-ui'
import { Select } from './dropdown'
import { useColl, KINDS } from './collection-cards'
import { findCards } from '../lib/card-find'
import { photoRole } from '../lib/photo-pairs'

const MANIFEST = '.cardhq-scan-assist.json'
const SCAN = /\.(jpe?g|png|tiff?|bmp|webp)$/i
const OUT_DIRS = new Set(['cropped', 'review'])
const HOLDER = { raw: 'raw card', 'one-touch': 'one-touch', 'card-saver': 'Card Saver', slab: 'slab' }

// remember the chosen folder between visits (IndexedDB; handles can't go in localStorage)
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('cardhq-scan-assist', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
const idbGet = async (k) => { try { const d = await idb(); return await new Promise(res => { const t = d.transaction('h').objectStore('h').get(k); t.onsuccess = () => res(t.result); t.onerror = () => res(null) }) } catch { return null } }
const idbSet = async (k, v) => { try { const d = await idb(); d.transaction('h', 'readwrite').objectStore('h').put(v, k) } catch {} }

async function writeFile(dir, name, blob) {
  const fh = await dir.getFileHandle(name, { create: true })
  const w = await fh.createWritable(); await w.write(blob); await w.close()
}
const toBlob = (c, type = 'image/jpeg', q = 0.93) => new Promise(r => c.toBlob(r, type, q))

// detect on a reduced copy, crop from the full-size scan
async function analyse(file, { dpi, max }) {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  const g = c.getContext('2d'); g.drawImage(bmp, 0, 0, c.width, c.height)
  const found = findCards(g.getImageData(0, 0, c.width, c.height), { max, dpi: dpi * k, maxSide: 900 })
  return { bmp, k, small: c, found }
}
function cropOne(bmp, k, f) {
  const [tl, tr, , bl] = f.corners.map(([x, y]) => [x / k, y / k])
  const w = Math.round(Math.hypot(tr[0] - tl[0], tr[1] - tl[1])), h = Math.round(Math.hypot(bl[0] - tl[0], bl[1] - tl[1]))
  const ang = Math.atan2(tr[1] - tl[1], tr[0] - tl[0])
  const cx = f.cx / k, cy = f.cy / k
  const out = document.createElement('canvas'); out.width = Math.max(1, w); out.height = Math.max(1, h)
  const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'
  g.translate(w / 2, h / 2); g.rotate(-ang); g.drawImage(bmp, -cx, -cy)
  return out
}
function debugImage(small, found, why) {
  const c = document.createElement('canvas'); c.width = small.width; c.height = small.height
  const g = c.getContext('2d'); g.drawImage(small, 0, 0)
  g.lineWidth = 3; g.font = 'bold 22px sans-serif'
  found.forEach((f, i) => {
    g.strokeStyle = f.sure ? '#22c55e' : '#ef4444'; g.beginPath(); f.corners.forEach(([x, y], j) => j ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.stroke()
    g.fillStyle = '#fff'; g.fillText(String(i + 1) + ' ' + f.holder, f.cx - 30, f.cy)
  })
  g.fillStyle = '#000c'; g.fillRect(0, c.height - 34, c.width, 34); g.fillStyle = '#fca5a5'; g.font = '16px sans-serif'; g.fillText(why.slice(0, 140), 8, c.height - 12)
  return c
}

export function ScanAssist() {
  const ctx = useColl()
  const supported = typeof window !== 'undefined' && 'showDirectoryPicker' in window
  const [dir, setDir] = useState(null)
  const [needPerm, setNeedPerm] = useState(null)
  const [opts, setOpts] = useState(() => ({ dpi: 600, max: 4, newOnly: true, loose: false, upload: false, cid: '', ...(ctx.prefs.scanAssist || {}) }))
  const [watching, setWatching] = useState(false)
  const [log, setLog] = useState([])
  const [busy, setBusy] = useState(false)
  const timer = useRef(null), busyRef = useRef(false), optsRef = useRef(opts)
  optsRef.current = opts
  const setOpt = (p) => { setOpts(o => { const n = { ...o, ...p }; ctx.setPrefs({ scanAssist: n }); return n }) }
  const say = (line, tone) => setLog(l => [{ t: new Date().toLocaleTimeString(), line, tone }, ...l].slice(0, 300))
  useEffect(() => { if (!supported) return; idbGet('dir').then(async h => { if (!h) return; const p = await h.queryPermission?.({ mode: 'readwrite' }); if (p === 'granted') setDir(h); else setNeedPerm(h) }) }, [supported])
  useEffect(() => () => clearInterval(timer.current), [])
  const pick = async () => {
    try { const h = await window.showDirectoryPicker({ id: 'cardhq-scans', mode: 'readwrite' }); setDir(h); setNeedPerm(null); idbSet('dir', h); say('Watching “' + h.name + '”.') } catch {}
  }
  const regrant = async () => { const p = await needPerm.requestPermission({ mode: 'readwrite' }); if (p === 'granted') { setDir(needPerm); setNeedPerm(null) } }

  const runOnce = async () => {
    if (!dir || busyRef.current) return
    busyRef.current = true; setBusy(true)
    const o = optsRef.current
    try {
      let man = { done: {} }
      try { man = JSON.parse(await (await (await dir.getFileHandle(MANIFEST)).getFile()).text()) || man } catch {}
      man.done = man.done || {}
      const files = []
      for await (const [name, h] of dir.entries()) if (h.kind === 'file' && SCAN.test(name) && !OUT_DIRS.has(name.toLowerCase())) files.push([name, h])
      // fronts first, so a back scan finds its front's positions
      const role = (n) => photoRole(n)
      files.sort((a, b) => (role(a[0]).side === 'back') - (role(b[0]).side === 'back') || a[0].localeCompare(b[0], 'en', { numeric: true }))
      const cropped = await dir.getDirectoryHandle('Cropped', { create: true })
      const toUpload = [], loose = {}
      let did = 0
      for (const [name, h] of files) {
        const file = await h.getFile()
        const seen = man.done[name]
        if (o.newOnly && seen && seen.size === file.size && seen.mod === file.lastModified) continue
        const r = role(name), base = r.base.replace(/[\s_\-]+(b|bb|back|f|front)$/i, '')
        if (r.side === 'back' && !Object.entries(man.done).some(([n, v]) => role(n).key === r.key && role(n).side === 'front' && v.cards)) { say(`${name}: waiting for its front scan.`); continue }
        let a
        try { a = await analyse(file, { dpi: +o.dpi || 600, max: Math.max(1, Math.min(4, +o.max || 4)) }) } catch { say(`${name}: couldn’t open it (TIFF scans: save as JPEG or PNG).`, 'error'); man.done[name] = { size: file.size, mod: file.lastModified, review: 'unreadable' }; continue }
        const why = !a.found.length ? 'no card found — is the scanner lid closed on a black background?' : a.found.filter(f => !f.sure).map((f, i) => '#' + (a.found.indexOf(f) + 1) + ': ' + f.why).join('; ')
        if (why) {
          const rev = await dir.getDirectoryHandle('Review', { create: true })
          await writeFile(rev, name, file)
          await writeFile(rev, base + (r.side === 'back' ? ' B' : '') + ' - why.txt', new Blob([why + '\n'], { type: 'text/plain' }))
          await writeFile(rev, base + (r.side === 'back' ? ' B' : '') + ' - debug.png', await toBlob(debugImage(a.small, a.found, why), 'image/png'))
          man.done[name] = { size: file.size, mod: file.lastModified, review: why }
          say(`${name} → Review: ${why}`, 'error'); a.bmp.close?.(); did++; continue
        }
        let order = a.found.map((f, i) => i)
        if (r.side === 'back') {
          // flipped cards mirror left↔right: match each back to the nearest mirrored front position
          const fr = Object.entries(man.done).find(([n, v]) => role(n).key === r.key && role(n).side === 'front' && v.cards)?.[1]
          const W = a.small.width / a.k
          if (fr?.pos?.length) {
            const used = new Set()
            order = fr.pos.map(([fx, fy]) => { let best = -1, bd = 1e12; a.found.forEach((f, j) => { if (used.has(j)) return; const d = Math.hypot(W - f.cx / a.k - fx, f.cy / a.k - fy); if (d < bd) { bd = d; best = j } }); if (best >= 0) used.add(best); return best })
          }
        }
        const holders = []
        for (let i = 0; i < order.length; i++) {
          const f = a.found[order[i]]; if (!f) continue
          const out = cropOne(a.bmp, a.k, f)
          const fname = `${base}_${i + 1}${r.side === 'back' ? ' B' : ''}.jpg`
          const blob = await toBlob(out)
          await writeFile(cropped, fname, blob)
          holders.push(f.holder)
          if (o.upload) toUpload.push(new File([blob], fname, { type: 'image/jpeg' }))
          if (o.loose && f.holder === 'raw' && r.side !== 'back') loose[`${base}_${i + 1}`.toLowerCase()] = true
        }
        man.done[name] = { size: file.size, mod: file.lastModified, cards: holders.length, holders, pos: r.side === 'back' ? undefined : a.found.map(f => [f.cx / a.k, f.cy / a.k]) }
        say(`${name} → ${plural(holders.length, 'card')} (${holders.map(x => HOLDER[x]).join(', ')})`)
        a.bmp.close?.(); did++
      }
      await writeFile(dir, MANIFEST, new Blob([JSON.stringify(man)], { type: 'application/json' }))
      if (toUpload.length) ctx.uploadFiles(toUpload, o.cid ? +o.cid : null, { tagsFor: (key) => loose[key.replace(/#.*$/, '')] ? ['loose'] : [] })
      if (!did && !watching) say('No new scans.')
    } catch (e) { say('Stopped: ' + (e.message || e), 'error') }
    busyRef.current = false; setBusy(false)
  }
  const toggleWatch = () => {
    if (watching) { clearInterval(timer.current); setWatching(false); say('Stopped watching.'); return }
    setWatching(true); runOnce(); timer.current = setInterval(runOnce, 4000); say('Watching for new scans every few seconds…')
  }
  if (!supported) return (
    <div style={{ ...card, padding: 22 }}>
      <h3 style={{ ...title(20), margin: 0, color: '#fff' }}>Scan Assist</h3>
      <p style={{ color: '#A1A1AA', fontSize: 14, lineHeight: 1.6, margin: '8px 0 0' }}>Scan Assist watches your scanner’s folder and crops each card for you. It needs Chrome or Edge on a computer (it reads the folder directly; nothing leaves your computer until you add the cards). On this browser, use Upload cards instead.</p>
    </div>
  )
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ ...card, padding: '18px 20px' }}>
        <h3 style={{ ...title(20), margin: 0, color: '#fff' }}>Scan Assist</h3>
        <p style={{ color: '#A1A1AA', fontSize: 14, lineHeight: 1.6, margin: '8px 0 12px' }}>Scan up to 4 cards at a time at 600 dpi on a black background (lid open with black card stock behind, or a black scanner mat). Scan Assist finds each card, crops and straightens it — raw, one-touch, Card Saver or slab — and saves <code style={{ color: ACCENT_TEXT }}>Cropped/Scan 283_1.jpg</code>, <code style={{ color: ACCENT_TEXT }}>_2</code>… Flip the cards over and scan the backs as <code style={{ color: ACCENT_TEXT }}>Scan 283 B.jpg</code>. Anything it isn’t sure of goes to <code style={{ color: ACCENT_TEXT }}>Review/</code> with the reason and a debug image. It all runs on your computer.</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {needPerm && !dir ? <button style={btnAccent} onClick={regrant}>Keep watching “{needPerm.name}”</button> : null}
          <button style={dir ? btnGhost : btnAccent} onClick={pick}>{dir ? 'Change folder' : 'Choose the scanner folder'}</button>
          {dir && <span style={{ color: '#EDEDEF', fontSize: 14, fontWeight: 600 }}>📁 {dir.name}</span>}
        </div>
      </div>
      {dir && <div style={{ ...card, padding: '16px 20px', display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
          <label style={{ color: '#D4D4D8', fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>Scan resolution <input aria-label="Scan dpi" inputMode="numeric" value={opts.dpi} onChange={(e) => setOpt({ dpi: +e.target.value.replace(/\D/g, '') || 600 })} style={{ ...input, width: 80, padding: '6px 8px' }} /> dpi</label>
          <label style={{ color: '#D4D4D8', fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>Cards per scan <Select ariaLabel="Cards per scan" value={String(opts.max)} onChange={(v) => setOpt({ max: +v })} width={120} options={[['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]} /></label>
        </div>
        <Toggle checked={opts.newOnly} onChange={(v) => setOpt({ newOnly: v })} hint="Skip scans already done (Scan Assist keeps a list in the folder).">New scans only</Toggle>
        <Toggle checked={opts.upload} onChange={(v) => setOpt({ upload: v })} hint="Cropped cards (with their backs) go into your collection as new cards to review.">Add to my collection</Toggle>
        {opts.upload && <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginLeft: 28 }}>
          <Select label="Into" ariaLabel="Put scanned cards in" value={opts.cid} onChange={(v) => setOpt({ cid: v })} width={260} options={[['', 'Unsorted'], ...ctx.containers.map(c => [String(c.id), c.name + ' · ' + KINDS[c.kind || 'folder'].name])]} />
          <Toggle checked={opts.loose} onChange={(v) => setOpt({ loose: v })} hint="Raw cards scanned without a holder get the tag “loose”.">Mark loose cards</Toggle>
        </div>}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button style={btnAccent} onClick={toggleWatch}>{watching ? 'Stop watching' : 'Start watching'}</button>
          <button style={btnGhost} disabled={busy} onClick={runOnce}>{busy ? 'Working…' : 'Process now'}</button>
        </div>
      </div>}
      {log.length > 0 && <div style={{ ...card, padding: '14px 18px' }}>
        <p style={{ ...eyebrow, color: '#8A93A8', margin: '0 0 8px' }}>Activity</p>
        <div style={{ display: 'grid', gap: 3, maxHeight: 320, overflowY: 'auto' }}>
          {log.map((l, i) => <p key={i} style={{ margin: 0, fontSize: 12, color: l.tone === 'error' ? '#fca5a5' : '#A1A1AA' }}><span style={{ color: '#8A93A8' }}>{l.t}</span> {l.line}</p>)}
        </div>
      </div>}
    </div>
  )
}
