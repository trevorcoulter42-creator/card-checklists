'use client'
// Card photos: <CardImage> (a photo with its edits and export crop applied), the Edit photo screen
// (crop / straighten the whole photo, light & colour, spot-heal; the original is always kept) and the
// Export crop screen (the card's outline with corners, plus the slab label's).
import { useEffect, useRef, useState } from 'react'
import { ACCENT, ACCENT_TEXT, title, eyebrow } from '../lib/theme'
import { btnAccent, btnGhost, btnSmall, muted, Modal } from './collection-ui'
import { renderPhoto, needsRender, cssFilter, sideUrl, sideEdit, sideCrop, loadImage, drawEdited, warpQuad, EMPTY_ADJ } from '../lib/photo-render'
import { findCards } from '../lib/card-find'

export function CardImage({ it, side = 'front', mode = 'card', maxSide = 500, style, imgStyle, contain }) {
  const url = sideUrl(it, side), edit = sideEdit(it, side), crop = sideCrop(it, side)
  const want = url && needsRender(edit, crop, mode)
  const [src, setSrc] = useState(null)
  const [failed, setFailed] = useState(false)
  const ek = JSON.stringify([edit, mode === 'card' ? crop : null])
  useEffect(() => {
    setSrc(null); setFailed(false)
    if (!want) return
    let live = true
    renderPhoto(url, edit, crop, { mode, maxSide }).then(u => { if (!live) return; if (u) setSrc(u); else setFailed(true) })
    return () => { live = false }
  }, [url, ek, maxSide, mode]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!url) return null
  const rot = failed && edit?.rot ? `rotate(${edit.rot}deg)` : undefined
  const shown = want && src ? src : url
  return (
    <div style={{ position: 'relative', overflow: 'hidden', display: contain ? 'flex' : 'block', alignItems: 'center', justifyContent: 'center', ...style }}>
      <img src={shown} alt="" loading="lazy" draggable={false}
        style={{ display: 'block', width: contain ? 'auto' : '100%', height: '100%', maxWidth: '100%', objectFit: 'cover', borderRadius: 4,
          filter: want && !src ? (failed ? cssFilter(edit?.adj) : 'blur(2px)') : undefined, opacity: want && !src && !failed ? 0.7 : 1, transform: rot, ...imgStyle }} />
    </div>
  )
}

// fit a canvas into a box, keep the scale for pointer maths
function useFitted(ref, canvasEl, deps) {
  const [k, setK] = useState(1)
  useEffect(() => {
    const c = canvasEl.current, box = ref.current
    if (!c || !box) return
    const kk = Math.min(1, (box.clientWidth - 4) / c.width, (Math.min(window.innerHeight * 0.62, 640)) / c.height)
    c.style.width = c.width * kk + 'px'; c.style.height = c.height * kk + 'px'
    setK(kk)
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  return k
}
function useImage(url) {
  const [im, setIm] = useState(null), [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    loadImage(url).then(i => {
      try { const t = document.createElement('canvas'); t.width = t.height = 2; t.getContext('2d').drawImage(i, 0, 0, 2, 2); t.getContext('2d').getImageData(0, 0, 1, 1) }
      catch { if (live) setErr('This photo is stored where Card HQ can’t edit it. Re-upload it to edit.'); return }
      if (live) setIm(i)
    }).catch(() => live && setErr('Couldn’t load the photo.'))
    return () => { live = false }
  }, [url])
  return [im, err]
}

const SLIDERS = [['brightness', 'Brightness'], ['contrast', 'Contrast'], ['saturation', 'Saturation'], ['vibrance', 'Vibrance']]
export function PhotoEditor({ it, side, onClose, onSave, onCopy }) {
  const url = sideUrl(it, side)
  const [im, err] = useImage(url)
  const [e, setE] = useState(() => ({ rot: 0, angle: 0, crop: null, adj: { ...EMPTY_ADJ }, heal: [], ...(sideEdit(it, side) || {}) }))
  const [tool, setTool] = useState('crop')   // crop | light | heal
  const [healR, setHealR] = useState(0.01)
  const box = useRef(null), cv = useRef(null), drag = useRef(null)
  const [frame, setFrame] = useState(0)
  // draw: the crop tool shows the whole (rotated) photo with the crop box; the others show the result
  useEffect(() => {
    if (!im || !cv.current) return
    const id = requestAnimationFrame(() => {
      const src = drawEdited(im, tool === 'crop' ? { ...e, crop: null, adj: e.adj, heal: [] } : e, 1100)
      const c = cv.current; c.width = src.width; c.height = src.height
      c.getContext('2d').drawImage(src, 0, 0)
      setFrame(f => f + 1)
    })
    return () => cancelAnimationFrame(id)
  }, [im, JSON.stringify(e), tool]) // eslint-disable-line react-hooks/exhaustive-deps
  const k = useFitted(box, cv, [frame])
  const pt = (ev) => { const r = cv.current.getBoundingClientRect(); return [Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))] }
  const cr = e.crop || { x: 0, y: 0, w: 1, h: 1 }
  const down = (ev) => {
    if (!im) return
    const [x, y] = pt(ev)
    if (tool === 'heal') { setE(v => ({ ...v, heal: [...(v.heal || []), { x, y, r: healR }].slice(-200) })); return }
    if (tool !== 'crop') return
    ev.currentTarget.setPointerCapture?.(ev.pointerId)
    const r = cv.current.getBoundingClientRect(), near = 16 / r.width
    const corners = [[cr.x, cr.y], [cr.x + cr.w, cr.y], [cr.x + cr.w, cr.y + cr.h], [cr.x, cr.y + cr.h]]
    const ci = corners.findIndex(([cx, cy]) => Math.abs(cx - x) < near && Math.abs(cy - y) < near * r.width / r.height)
    if (ci >= 0) drag.current = { type: 'corner', ci, cr }
    else if (x > cr.x && x < cr.x + cr.w && y > cr.y && y < cr.y + cr.h && e.crop) drag.current = { type: 'move', x, y, cr }
    else drag.current = { type: 'new', x, y }
  }
  const move = (ev) => {
    const d = drag.current; if (!d) return
    const [x, y] = pt(ev)
    let n
    if (d.type === 'new') n = { x: Math.min(d.x, x), y: Math.min(d.y, y), w: Math.abs(x - d.x), h: Math.abs(y - d.y) }
    else if (d.type === 'move') n = { ...d.cr, x: Math.max(0, Math.min(1 - d.cr.w, d.cr.x + x - d.x)), y: Math.max(0, Math.min(1 - d.cr.h, d.cr.y + y - d.y)) }
    else {
      const c = d.cr, xs = [c.x, c.x + c.w], ys = [c.y, c.y + c.h]
      const fx = d.ci === 0 || d.ci === 3 ? 1 : 0, fy = d.ci < 2 ? 1 : 0
      const ax = xs[fx], ay = ys[fy]
      n = { x: Math.min(ax, x), y: Math.min(ay, y), w: Math.abs(x - ax), h: Math.abs(y - ay) }
    }
    if (n.w > 0.03 && n.h > 0.03) setE(v => ({ ...v, crop: n }))
  }
  const up = () => { drag.current = null }
  return (
    <Modal open onClose={onClose} labelText="Edit photo" width={980}>
      <h3 style={{ ...title(20), margin: '0 40px 4px 0', color: '#fff' }}>Edit photo <span style={{ ...muted, fontWeight: 400 }}>· {side}</span></h3>
      <p style={{ ...muted, margin: '0 0 12px' }}>Crop, straighten, light & colour and spot-heal. Your original photo is always kept — Reset brings it back.</p>
      {err ? <p style={{ color: '#fca5a5' }}>{err}</p> : (
        <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'minmax(0, 1fr) minmax(220px, 260px)' }} className="hq-editor-grid">
          <div ref={box} style={{ position: 'relative', background: '#07090f', borderRadius: 10, minHeight: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 2 }}>
            {!im && <p role="status" style={muted}>Loading…</p>}
            <div style={{ position: 'relative', lineHeight: 0 }} onPointerDown={down} onPointerMove={move} onPointerUp={up}>
              <canvas ref={cv} style={{ touchAction: 'none', cursor: tool === 'heal' ? 'crosshair' : tool === 'crop' ? 'crosshair' : 'default', display: im ? 'block' : 'none' }} />
              {im && tool === 'crop' && e.crop && cv.current && (
                <div style={{ position: 'absolute', left: cr.x * 100 + '%', top: cr.y * 100 + '%', width: cr.w * 100 + '%', height: cr.h * 100 + '%', border: '2px solid ' + ACCENT_TEXT, boxShadow: '0 0 0 9999px #0009', pointerEvents: 'none' }}>
                  {[[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b], i) => <span key={i} style={{ position: 'absolute', left: a * 100 + '%', top: b * 100 + '%', width: 12, height: 12, margin: -6, background: '#fff', borderRadius: 3 }} />)}
                </div>
              )}
              {im && tool === 'heal' && (e.heal || []).map((s, i) => <span key={i} style={{ position: 'absolute', left: s.x * 100 + '%', top: s.y * 100 + '%', width: 10, height: 10, margin: -5, borderRadius: 99, border: '1px solid #fff8', pointerEvents: 'none' }} />)}
            </div>
            <span style={{ position: 'absolute', bottom: 6, left: 8, ...muted, fontSize: 11 }}>{Math.round(k * 100)}%</span>
          </div>
          <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
            <div role="tablist" style={{ display: 'flex', gap: 4 }}>
              {[['crop', 'Crop'], ['light', 'Light & colour'], ['heal', 'Spot heal']].map(([t, l]) => <button key={t} role="tab" aria-selected={tool === t} onClick={() => setTool(t)} style={{ ...btnSmall, background: tool === t ? ACCENT : 'transparent', color: tool === t ? '#fff' : '#A1A1AA', borderColor: tool === t ? ACCENT : '#232A3E' }}>{l}</button>)}
            </div>
            {tool === 'crop' && <>
              <div style={{ display: 'flex', gap: 6 }}>
                <button style={btnSmall} onClick={() => setE(v => ({ ...v, rot: ((v.rot || 0) + 270) % 360, crop: null }))}>⟲ Rotate left</button>
                <button style={btnSmall} onClick={() => setE(v => ({ ...v, rot: ((v.rot || 0) + 90) % 360, crop: null }))}>⟳ Right</button>
              </div>
              <label style={{ color: '#D4D4D8', fontSize: 13 }}>Straighten {(+e.angle || 0).toFixed(1)}°
                <input type="range" min="-15" max="15" step="0.1" value={e.angle || 0} onChange={(ev) => setE(v => ({ ...v, angle: +ev.target.value }))} style={{ width: '100%', accentColor: ACCENT }} /></label>
              <p style={{ ...muted, fontSize: 12, margin: 0 }}>Drag on the photo to draw the crop; drag a corner to adjust.</p>
              {e.crop && <button style={btnSmall} onClick={() => setE(v => ({ ...v, crop: null }))}>Clear crop</button>}
            </>}
            {tool === 'light' && SLIDERS.map(([kk, l]) => (
              <label key={kk} style={{ color: '#D4D4D8', fontSize: 13 }}>{l} {e.adj?.[kk] || 0}
                <input type="range" min="-100" max="100" value={e.adj?.[kk] || 0} onChange={(ev) => setE(v => ({ ...v, adj: { ...EMPTY_ADJ, ...v.adj, [kk]: +ev.target.value } }))} onDoubleClick={() => setE(v => ({ ...v, adj: { ...v.adj, [kk]: 0 } }))} style={{ width: '100%', accentColor: ACCENT }} /></label>
            ))}
            {tool === 'light' && onCopy && <button style={btnSmall} onClick={() => onCopy(e.adj)}>Copy adjustments</button>}
            {tool === 'heal' && <>
              <p style={{ ...muted, fontSize: 12, margin: 0 }}>Click each speck of dust or scratch to heal it.</p>
              <label style={{ color: '#D4D4D8', fontSize: 13 }}>Brush size
                <input type="range" min="0.003" max="0.04" step="0.001" value={healR} onChange={(ev) => setHealR(+ev.target.value)} style={{ width: '100%', accentColor: ACCENT }} /></label>
              <div style={{ display: 'flex', gap: 6 }}>
                <button style={btnSmall} disabled={!(e.heal || []).length} onClick={() => setE(v => ({ ...v, heal: v.heal.slice(0, -1) }))}>Undo spot</button>
                <button style={btnSmall} disabled={!(e.heal || []).length} onClick={() => setE(v => ({ ...v, heal: [] }))}>Clear spots</button>
              </div>
            </>}
            <button style={btnSmall} onClick={() => setE({ rot: 0, angle: 0, crop: null, adj: { ...EMPTY_ADJ }, heal: [] })}>Reset to original</button>
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
        <button style={btnAccent} disabled={!im} onClick={() => onSave(e)}>Save</button>
        <button style={btnGhost} onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  )
}

const DEFAULT_QUAD = [[0.08, 0.06], [0.92, 0.06], [0.92, 0.94], [0.08, 0.94]]
export function CropEditor({ it, side, onClose, onSave }) {
  const url = sideUrl(it, side)
  const [im, err] = useImage(url)
  const prev = sideCrop(it, side)
  const [quad, setQuad] = useState(prev?.card || null)
  const [labelQ, setLabelQ] = useState(prev?.label || null)
  const [which, setWhich] = useState('card')
  const [note, setNote] = useState('')
  const box = useRef(null), cv = useRef(null), base = useRef(null), drag = useRef(null), pv = useRef(null)
  const [frame, setFrame] = useState(0)
  useEffect(() => {
    if (!im || !cv.current) return
    const src = drawEdited(im, sideEdit(it, side), 1200)
    base.current = src
    const c = cv.current; c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0)
    setFrame(f => f + 1)
    if (!prev?.card) auto(src)
  }, [im]) // eslint-disable-line react-hooks/exhaustive-deps
  useFitted(box, cv, [frame])
  useEffect(() => {
    if (!quad || !base.current || !pv.current) return
    const out = warpQuad(base.current, quad, 260)
    const p = pv.current; p.width = out.width; p.height = out.height; p.getContext('2d').drawImage(out, 0, 0)
  }, [quad, frame])
  function auto(src = base.current) {
    if (!src) return
    const d = src.getContext('2d').getImageData(0, 0, src.width, src.height)
    const [c] = findCards(d, { max: 1, maxSide: 600 })
    if (!c) { setQuad(DEFAULT_QUAD); setNote('Couldn’t find the card’s edges — drag the corners onto them.'); return }
    setQuad(c.corners.map(([x, y]) => [x / src.width, y / src.height]))
    setNote(c.sure ? 'Found the card — fine-tune the corners if needed.' : 'Not sure about this outline (' + c.why + ') — check the corners.')
  }
  const q = which === 'card' ? quad : labelQ, setQ = which === 'card' ? setQuad : setLabelQ
  const pt = (ev) => { const r = cv.current.getBoundingClientRect(); return [Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))] }
  const down = (ev) => {
    if (!q) return
    const [x, y] = pt(ev)
    let best = -1, bd = 1e9
    q.forEach(([a, b], i) => { const dd = Math.hypot(a - x, b - y); if (dd < bd) { bd = dd; best = i } })
    if (bd < 0.12) { drag.current = best; ev.currentTarget.setPointerCapture?.(ev.pointerId) }
  }
  const move = (ev) => { if (drag.current == null) return; const p = pt(ev); setQ(qq => qq.map((c, i) => i === drag.current ? p : c)) }
  const poly = (qq, color) => qq && <polygon points={qq.map(([x, y]) => x * 100 + ',' + y * 100).join(' ')} fill={color + '22'} stroke={color} strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
  return (
    <Modal open onClose={onClose} labelText="Export crop" width={980}>
      <h3 style={{ ...title(20), margin: '0 40px 4px 0', color: '#fff' }}>Export crop <span style={{ ...muted, fontWeight: 400 }}>· {side}</span></h3>
      <p style={{ ...muted, margin: '0 0 12px' }}>The card’s outline (drag its four corners) — used for binder pockets, showcases and exports. Add the slab label’s outline for graded cards.</p>
      {err ? <p style={{ color: '#fca5a5' }}>{err}</p> : (
        <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'minmax(0, 1fr) minmax(200px, 240px)' }} className="hq-editor-grid">
          <div ref={box} style={{ background: '#07090f', borderRadius: 10, minHeight: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 2 }}>
            {!im && <p role="status" style={muted}>Loading…</p>}
            <div style={{ position: 'relative', lineHeight: 0, touchAction: 'none' }} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null }}>
              <canvas ref={cv} style={{ display: im ? 'block' : 'none' }} />
              {im && <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>{poly(quad, '#7FA2FF')}{poly(labelQ, '#facc15')}</svg>}
              {im && q && q.map(([x, y], i) => <span key={i} style={{ position: 'absolute', left: x * 100 + '%', top: y * 100 + '%', width: 16, height: 16, margin: -8, borderRadius: 99, background: which === 'card' ? '#7FA2FF' : '#facc15', border: '2px solid #fff', pointerEvents: 'none' }} />)}
            </div>
          </div>
          <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
            <div style={{ display: 'flex', gap: 4 }}>
              <button style={{ ...btnSmall, background: which === 'card' ? ACCENT : 'transparent', color: which === 'card' ? '#fff' : '#A1A1AA' }} onClick={() => setWhich('card')}>Card outline</button>
              <button style={{ ...btnSmall, background: which === 'label' ? ACCENT : 'transparent', color: which === 'label' ? '#fff' : '#A1A1AA' }} onClick={() => { setWhich('label'); if (!labelQ && quad) setLabelQ(quad.map(([x, y], i) => [x, i < 2 ? y : quad[0][1] + (quad[3][1] - quad[0][1]) * 0.22])) }}>Slab label</button>
            </div>
            <button style={btnSmall} disabled={!im} onClick={() => auto()}>Find the card automatically</button>
            {labelQ && <button style={btnSmall} onClick={() => { setLabelQ(null); setWhich('card') }}>Remove label outline</button>}
            {note && <p style={{ ...muted, fontSize: 12, margin: 0 }}>{note}</p>}
            <p style={{ ...eyebrow, color: '#8A93A8', margin: '6px 0 0' }}>Preview</p>
            <canvas ref={pv} style={{ maxWidth: '100%', borderRadius: 6, background: '#000' }} />
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
        <button style={btnAccent} disabled={!quad} onClick={() => {
          const w = Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]) * (base.current?.width || 1), h = Math.hypot(quad[3][0] - quad[0][0], quad[3][1] - quad[0][1]) * (base.current?.height || 1)
          onSave({ card: quad.map(p => p.map(v => Math.round(v * 10000) / 10000)), label: labelQ ? labelQ.map(p => p.map(v => Math.round(v * 10000) / 10000)) : null, landscape: w > h * 1.1 })
        }}>Save crop</button>
        <button style={btnGhost} onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  )
}
