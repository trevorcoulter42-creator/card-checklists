'use client'
// My Collection → Room: a canvas of containers (Folder, Binder, Storage Box, Vault, Display Case,
// Showcase, Sorting Pile) you can drag anywhere, plus each container's own view and Examine.
// Containers are cardhq_collections rows (kind, x, y, color, locked, page, settings).
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ACCENT, ACCENT_TEXT, title, eyebrow, buttonText } from '../lib/theme'
import { card, btnAccent, btnGhost, btnSmall, input, label, muted, plural, Modal, Toggle, urlParam, setUrlParam } from './collection-ui'
import { useColl, KINDS, CASE_MAX, CardGrid, CardTile, containerEntries, readDrag, nameOf, subOf, gradeText, Money, numberText } from './collection-cards'
import { CardImage } from './collection-photos'
import { createCollection, updateCollection, deleteCollection, updateCopy, updateWholeItems } from '../lib/collection'
import { uploadCardImage } from '../lib/supa'

export const COLORS = ['#3B6EF5', '#7c3aed', '#db2777', '#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0d9488', '#0891b2', '#475569', '#78350f', '#111827']
const DEFAULT_COLOR = { folder: '#3B6EF5', binder: '#7c3aed', box: '#a16207', vault: '#475569', case: '#78350f', showcase: '#111827', pile: '#0d9488' }
const colorOf = (c) => c?.color || DEFAULT_COLOR[c?.kind] || '#3B6EF5'
const TILE_W = 150, TILE_H = 140

// ---------------- illustrations ----------------
export function KindArt({ kind, color = DEFAULT_COLOR[kind], size = 96 }) {
  const c = color
  const s = { width: size, height: size * 0.78, display: 'block' }
  const card_ = (x, y, r = 0, f = '#e5e7eb') => <rect x={x} y={y} width="18" height="25" rx="2" fill={f} stroke="#0006" strokeWidth="0.6" transform={`rotate(${r} ${x + 9} ${y + 12})`} />
  switch (kind) {
    case 'binder': return (<svg viewBox="0 0 120 94" style={s} aria-hidden="true"><rect x="14" y="8" width="92" height="78" rx="6" fill={c} /><rect x="14" y="8" width="14" height="78" rx="4" fill="#0003" /><g fill="#fff9">{[22, 42, 62].map(y => <circle key={y} cx="21" cy={y + 6} r="3" />)}</g><rect x="40" y="22" width="52" height="16" rx="3" fill="#fff3" /><rect x="40" y="44" width="34" height="5" rx="2" fill="#fff2" /></svg>)
    case 'box': return (<svg viewBox="0 0 120 94" style={s} aria-hidden="true"><rect x="10" y="30" width="100" height="54" rx="4" fill={c} /><path d="M10 30 L22 14 H98 L110 30 Z" fill="#fff2" />{[0, 1, 2, 3, 4, 5, 6, 7].map(i => <rect key={i} x={24 + i * 9} y="18" width="7" height="16" rx="1" fill={i % 3 ? '#e5e7eb' : '#cbd5e1'} />)}<rect x="44" y="50" width="32" height="12" rx="2" fill="#fff4" /></svg>)
    case 'vault': return (<svg viewBox="0 0 120 94" style={s} aria-hidden="true"><rect x="12" y="6" width="96" height="82" rx="6" fill={c} /><rect x="18" y="12" width="84" height="70" rx="4" fill="#0b0e17" /><rect x="22" y="44" width="76" height="3" fill="#fde68a" opacity=".7" /><rect x="22" y="76" width="76" height="3" fill="#fde68a" opacity=".7" />{card_(30, 19)}{card_(52, 19, 0, '#fcd34d')}{card_(74, 19)}{card_(40, 51, 0, '#93c5fd')}{card_(62, 51)}<circle cx="60" cy="10" r="2" fill="#fde68a" /></svg>)
    case 'case': return (<svg viewBox="0 0 120 94" style={s} aria-hidden="true"><rect x="8" y="14" width="104" height="70" rx="5" fill={c} /><rect x="14" y="20" width="92" height="58" rx="3" fill="#1e1b4b" />{[0, 1, 2, 3, 4].map(i => card_(18 + i * 18, 24, 0, i % 2 ? '#e5e7eb' : '#fcd34d'))}{[0, 1, 2, 3, 4].map(i => card_(18 + i * 18, 50))}<path d="M14 20 L60 20 L30 78 L14 78 Z" fill="#fff" opacity=".12" /></svg>)
    case 'showcase': return (<svg viewBox="0 0 120 94" style={s} aria-hidden="true"><rect x="4" y="4" width="112" height="86" rx="4" fill={c} /><path d="M30 4 L18 60 H42 Z M60 4 L48 60 H72 Z M90 4 L78 60 H102 Z" fill="#fde68a" opacity=".18" />{card_(21, 34)}{card_(51, 34, 0, '#fcd34d')}{card_(81, 34)}{card_(36, 64, 0, '#93c5fd')}{card_(66, 64)}</svg>)
    case 'pile': return (<svg viewBox="0 0 120 94" style={s} aria-hidden="true"><ellipse cx="60" cy="80" rx="46" ry="8" fill="#0004" />{card_(34, 38, -18, '#cbd5e1')}{card_(52, 34, 12, '#e5e7eb')}{card_(44, 44, -4, '#fcd34d')}{card_(62, 46, 24, '#93c5fd')}{card_(48, 52, 8)}<rect x="8" y="8" width="20" height="8" rx="3" fill={c} /></svg>)
    default: return (<svg viewBox="0 0 120 94" style={s} aria-hidden="true"><path d="M10 20 a6 6 0 0 1 6 -6 H48 l8 8 H104 a6 6 0 0 1 6 6 V80 a6 6 0 0 1 -6 6 H16 a6 6 0 0 1 -6 -6 Z" fill={c} /><rect x="22" y="30" width="18" height="25" rx="2" fill="#e5e7eb" transform="rotate(-8 31 42)" /><rect x="10" y="36" width="100" height="50" rx="6" fill={c} /><rect x="10" y="36" width="100" height="50" rx="6" fill="#fff" opacity=".12" /></svg>)
  }
}

// ---------------- the room ----------------
const useWide = (min = 760) => {
  const [w, setW] = useState(true)
  useEffect(() => { const f = () => setW(window.innerWidth >= min); f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [min])
  return w
}

export function Room({ goTab }) {
  const ctx = useColl()
  const st = ctx.store
  const p = ctx.prefs
  const pages = p.roomPages?.length ? p.roomPages : [{ id: 'main', name: 'Room 1' }]
  const [page, setPage] = useState(() => urlParam('cpage') || 'main')
  const [open, setOpenState] = useState(() => { const v = urlParam('croom'); return v === 'unsorted' ? 'unsorted' : v ? +v : null })
  const setOpen = (v) => { setOpenState(v); setUrlParam('croom', v == null ? null : String(v)); window.scrollTo?.({ top: 0 }) }
  const [picker, setPicker] = useState(null)       // { x, y } where to drop the new container
  const [sel, setSel] = useState(() => new Set())  // selected container ids
  const [renaming, setRenaming] = useState(null)   // { ids }
  const [pos, setPos] = useState({})               // live drag positions
  const [over, setOver] = useState(null)
  const wide = useWide()
  const canvas = useRef(null)
  const curPage = pages.some(x => x.id === page) ? page : pages[0].id
  const conts = ctx.containers.filter(c => (c.page || 'main') === curPage || (!pages.some(x => x.id === (c.page || 'main')) && curPage === pages[0].id))
  const counts = useMemo(() => {
    const m = new Map()
    for (const it of ctx.items) if (it.status !== 'sold') m.set(it.collection_id ?? 'u', (m.get(it.collection_id ?? 'u') || 0) + 1)
    for (const c of st.copies || []) m.set(c.collection_id, (m.get(c.collection_id) || 0) + 1)
    return m
  }, [ctx.items, st.copies])
  useEffect(() => { if (typeof open === 'number' && !ctx.containers.some(c => c.id === open) && ctx.containers.length) setOpen(null) }, [ctx.containers]) // eslint-disable-line react-hooks/exhaustive-deps

  // auto layout for containers that were never placed (old named collections, phone)
  const spot = (c, i) => {
    if (pos[c.id]) return pos[c.id]
    if (c.x != null && c.y != null) return { x: c.x, y: c.y }
    const cols = Math.max(1, Math.floor(((canvas.current?.clientWidth || 900) - 40) / (TILE_W + 30)))
    const k = i + 1   // slot 0 is Unsorted
    return { x: 20 + (k % cols) * (TILE_W + 30), y: 20 + Math.floor(k / cols) * (TILE_H + 40) }
  }
  const freeSpot = () => {
    const taken = conts.map((c, i) => spot(c, i))
    const cols = Math.max(1, Math.floor(((canvas.current?.clientWidth || 900) - 40) / (TILE_W + 30)))
    for (let k = 1; k < 400; k++) {
      const x = 20 + (k % cols) * (TILE_W + 30), y = 20 + Math.floor(k / cols) * (TILE_H + 40)
      if (!taken.some(t => Math.abs(t.x - x) < TILE_W && Math.abs(t.y - y) < TILE_H)) return { x, y }
    }
    return { x: 20, y: 20 }
  }
  const make = async (kind, at) => {
    const base = KINDS[kind].name
    let n = 1, name = base
    while (ctx.containers.some(c => c.name.toLowerCase() === name.toLowerCase())) name = base + ' ' + ++n
    const where = at || freeSpot()
    const { data, error } = await createCollection(ctx.uid, name, { kind, x: Math.round(where.x), y: Math.round(where.y), page: curPage })
    if (error) { ctx.say('Couldn’t make it — ' + error.message, 'error'); return }
    st.setCollections(cs => [...cs, data])
    setRenaming({ ids: [data.id] })
  }
  const patch = async (ids, fields) => {
    st.setCollections(cs => cs.map(c => ids.includes(c.id) ? { ...c, ...fields } : c))
    for (const id of ids) { const { error } = await updateCollection(id, fields); if (error) { ctx.say('Couldn’t save — ' + error.message, 'error'); st.reloadCollections(); return } }
  }
  const remove = async (ids) => {
    const cs = ctx.containers.filter(c => ids.includes(c.id))
    if (cs.some(c => c.locked)) { ctx.say('Unlock it first.', 'error'); return }
    const n = cs.reduce((s, c) => s + (counts.get(c.id) || 0), 0)
    if (!window.confirm(`Delete ${cs.length > 1 ? cs.length + ' containers' : '“' + cs[0].name + '”'}?${n ? ` Its ${plural(n, 'card')} move to Unsorted (display copies are removed).` : ''}`)) return
    for (const c of cs) { const { error } = await deleteCollection(c.id); if (error) { ctx.say(error.message, 'error'); break } }
    setSel(new Set()); await st.reloadCollections(); st.reloadItems(); st.reloadCopies()
  }
  const containerMenu = (c, ids = [c.id]) => {
    const many = ids.length > 1
    const these = ctx.containers.filter(x => ids.includes(x.id))
    const locked = these.every(x => x.locked)
    return [
      ...(!many ? [{ label: 'Open', onClick: () => setOpen(c.id) }] : []),
      { label: many ? 'Rename ' + ids.length + '…' : 'Rename…', onClick: () => setRenaming({ ids }) },
      { label: 'Recolour', sub: COLORS.map(col => ({ label: <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><span style={{ width: 14, height: 14, borderRadius: 4, background: col, display: 'inline-block' }} />{col}</span>, onClick: () => patch(ids, { color: col }) })) },
      { label: locked ? 'Unlock' : 'Lock', onClick: () => patch(ids, { locked: !locked }) },
      ...(!many ? [{ label: 'Change type', sub: Object.entries(KINDS).map(([k, v]) => ({ label: v.name, disabled: c.kind === k, onClick: () => { if (k === 'case' && (counts.get(c.id) || 0) > CASE_MAX) ctx.say(`A display case holds ${CASE_MAX} cards — this one has ${counts.get(c.id)}.`, 'error'); else patch([c.id], { kind: k }) } })) }] : []),
      ...(pages.length > 1 ? [{ label: 'Move to page', sub: pages.map(pg => ({ label: pg.name, disabled: pg.id === curPage, onClick: () => patch(ids, { page: pg.id, x: null, y: null }) })) }] : []),
      { label: 'Export CSV', onClick: () => ctx.exportCsv(ctx.items.filter(it => ids.includes(it.collection_id) && it.status !== 'sold'), these.map(x => x.name).join('-')) },
      { divider: true },
      { label: many ? 'Delete ' + ids.length : 'Delete', danger: true, disabled: these.some(x => x.locked), onClick: () => remove(ids) },
    ]
  }
  const roomMenu = (e) => {
    if (e.target !== canvas.current) return
    const r = canvas.current.getBoundingClientRect()
    const at = { x: e.clientX - r.left - TILE_W / 2, y: e.clientY - r.top - 40 }
    ctx.openMenu(e, [
      { label: 'Add container', sub: Object.entries(KINDS).map(([k, v]) => ({ label: v.name, onClick: () => make(k, at) })) },
      { label: 'Import CSV', onClick: () => goTab('import') },
      ...(sel.size ? [{ label: 'Clear selection', onClick: () => setSel(new Set()) }] : []),
    ])
  }
  // dragging containers (pointer); a click without movement opens it, Shift-click selects
  const startDrag = (e, c) => {
    if (e.button !== 0 || e.target.closest?.('button')) return
    if (!wide) { const up = (ev) => { window.removeEventListener('pointerup', up); if (ev.shiftKey) setSel(s => { const n = new Set(s); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n }); else setOpen(c.id) }; window.addEventListener('pointerup', up); return }
    const ids = sel.has(c.id) ? [...sel] : [c.id]
    const start = { x: e.clientX, y: e.clientY }, orig = Object.fromEntries(ids.map(id => { const k = ctx.containers.findIndex(x => x.id === id); return [id, spot(ctx.containers[k], conts.findIndex(x => x.id === id))] }))
    let moved = false
    const move = (ev) => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y
      if (!moved && Math.hypot(dx, dy) < 5) return
      moved = true
      if (ids.some(id => ctx.containers.find(x => x.id === id)?.locked)) return
      const W = canvas.current?.clientWidth || 900
      setPos(Object.fromEntries(ids.map(id => [id, { x: Math.max(0, Math.min(W - TILE_W, orig[id].x + dx)), y: Math.max(0, orig[id].y + dy) }])))
    }
    const up = (ev) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      if (!moved) {
        if (ev.shiftKey || ev.ctrlKey || ev.metaKey) setSel(s => { const n = new Set(s); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n })
        else { setSel(new Set()); setOpen(c.id) }
        return
      }
      setPos(cur => {
        const done = Object.entries(cur)
        if (done.length && !ids.some(id => ctx.containers.find(x => x.id === id)?.locked)) {
          st.setCollections(cs => cs.map(x => cur[x.id] ? { ...x, x: Math.round(cur[x.id].x), y: Math.round(cur[x.id].y) } : x))
          for (const [id, v] of done) updateCollection(+id, { x: Math.round(v.x), y: Math.round(v.y) })
        }
        return {}
      })
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }
  const dropOn = async (e, cid) => {
    e.preventDefault(); setOver(null)
    const d = readDrag(e)
    if (d) { ctx.setDragging(null); ctx.moveTo(d.ids, cid); return }
    const files = [...(e.dataTransfer.files || [])].filter(f => /^image\//.test(f.type))
    if (files.length) { if (ctx.uploadFiles) ctx.uploadFiles(files, cid); else ctx.say('Use Upload cards to add photos.') }
  }
  const dropProps = (cid) => ({
    onDragOver: (e) => { e.preventDefault(); setOver(cid ?? 'u') },
    onDragLeave: () => setOver(o => o === (cid ?? 'u') ? null : o),
    onDrop: (e) => dropOn(e, cid),
  })

  if (open != null) {
    const c = open === 'unsorted' ? null : ctx.containers.find(x => x.id === open)
    if (open === 'unsorted' || c) return <ContainerView c={c} onBack={() => setOpen(null)} menu={c ? (e) => ctx.openMenu(e, containerMenu(c)) : null} onRename={() => c && setRenaming({ ids: [c.id] })} patch={patch} renaming={renaming} setRenaming={setRenaming} />
  }
  const tiles = conts.map((c, i) => ({ c, at: spot(c, i) }))
  const height = Math.max(520, ...tiles.map(t => t.at.y + TILE_H + 60))
  const uPos = p.unsortedPos?.[curPage] || { x: 20, y: 20 }
  const Tile_ = ({ c, at, unsorted }) => {  // called as a function (not <Tile_/>) so a re-render doesn't remount it mid-drag
    const id = unsorted ? null : c.id
    const n = counts.get(unsorted ? 'u' : c.id) || 0
    const selected = !unsorted && sel.has(c.id)
    return (
      <div role="button" tabIndex={0} aria-label={(unsorted ? 'Unsorted' : c.name + ', ' + KINDS[c.kind || 'folder'].name) + ', ' + plural(n, 'card')}
        onPointerDown={unsorted ? undefined : (e) => startDrag(e, c)}
        onClick={unsorted ? () => setOpen('unsorted') : undefined}
        onKeyDown={(e) => { if (e.key === 'Enter') setOpen(unsorted ? 'unsorted' : c.id) }}
        onContextMenu={(e) => { if (unsorted) { e.preventDefault(); return } ctx.openMenu(e, containerMenu(c, sel.has(c.id) && sel.size > 1 ? [...sel] : [c.id])) }}
        {...dropProps(id)} className="hq-ctile"
        style={{
          position: wide ? 'absolute' : 'relative', left: wide ? at.x : undefined, top: wide ? at.y : undefined, width: wide ? TILE_W : '100%',
          padding: '10px 8px 8px', borderRadius: 14, boxSizing: 'border-box', cursor: 'pointer', touchAction: 'none', userSelect: 'none', textAlign: 'center',
          background: over === (id ?? 'u') ? '#3B6EF533' : selected ? '#1A1F31' : 'transparent', outline: selected ? '2px solid ' + ACCENT_TEXT : over === (id ?? 'u') ? '2px dashed ' + ACCENT_TEXT : 'none',
          transition: pos[c?.id] ? 'none' : 'left .2s, top .2s',
        }}>
        {!unsorted && <button aria-label={'Options for ' + c.name} className="hq-ctile-more" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); ctx.openMenu(e, containerMenu(c, sel.has(c.id) && sel.size > 1 ? [...sel] : [c.id])) }}
          style={{ position: 'absolute', top: 4, right: 4, width: 28, height: 28, borderRadius: 8, border: 'none', background: '#000b', color: '#fff', cursor: 'pointer', fontSize: 16, zIndex: 2 }}>⋯</button>}
        <div style={{ display: 'flex', justifyContent: 'center', filter: 'drop-shadow(0 8px 14px #0008)' }}><KindArt kind={unsorted ? 'pile' : c.kind || 'folder'} color={unsorted ? '#334155' : colorOf(c)} size={wide ? 104 : 88} /></div>
        <div style={{ color: '#EDEDEF', fontSize: 13, fontWeight: 700, marginTop: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{!unsorted && c.locked ? '🔒 ' : ''}{unsorted ? 'Unsorted' : c.name}</div>
        <div style={{ ...muted, fontSize: 11 }}>{unsorted ? 'new cards land here' : KINDS[c.kind || 'folder'].name} · {n.toLocaleString()}</div>
      </div>
    )
  }
  const tipSeen = p.tipsSeen?.room
  return (
    <div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
        <div role="tablist" aria-label="Room pages" style={{ display: 'flex', gap: 4, overflowX: 'auto', flex: '1 1 200px' }}>
          {pages.map(pg => (
            <button key={pg.id} role="tab" aria-selected={pg.id === curPage} onClick={() => { setPage(pg.id); setUrlParam('cpage', pg.id === 'main' ? null : pg.id); setSel(new Set()) }}
              onDoubleClick={() => { const n = window.prompt('Rename this page', pg.name); if (n && n.trim()) ctx.setPrefs({ roomPages: pages.map(x => x.id === pg.id ? { ...x, name: n.trim().slice(0, 30) } : x) }) }}
              onContextMenu={(e) => ctx.openMenu(e, [
                { label: 'Rename…', onClick: () => { const n = window.prompt('Rename this page', pg.name); if (n && n.trim()) ctx.setPrefs({ roomPages: pages.map(x => x.id === pg.id ? { ...x, name: n.trim().slice(0, 30) } : x) }) } },
                ...(pages.length > 1 ? [{ label: 'Delete page', danger: true, onClick: async () => { const here = ctx.containers.filter(c => (c.page || 'main') === pg.id); if (here.length && !window.confirm(`Move its ${here.length} containers to ${pages.find(x => x.id !== pg.id).name}?`)) return; const to = pages.find(x => x.id !== pg.id).id; if (here.length) await patch(here.map(c => c.id), { page: to, x: null, y: null }); ctx.setPrefs({ roomPages: pages.filter(x => x.id !== pg.id) }); setPage(to) } }] : []),
              ])}
              style={{ ...btnSmall, padding: '6px 12px', fontSize: 13, whiteSpace: 'nowrap', background: pg.id === curPage ? '#1A1F31' : 'transparent', color: pg.id === curPage ? '#fff' : '#A1A1AA', borderColor: pg.id === curPage ? '#2E3D6B' : '#232A3E' }}>{pg.name}</button>
          ))}
          <button aria-label="Add a room page" title="Add a page" style={{ ...btnSmall, padding: '6px 10px' }} onClick={() => { const id = 'p' + Date.now().toString(36); ctx.setPrefs({ roomPages: [...pages, { id, name: 'Room ' + (pages.length + 1) }] }); setPage(id) }}>+</button>
        </div>
        <button style={btnAccent} onClick={() => setPicker({})}>+ New</button>
      </div>
      {!tipSeen && <div style={{ ...card, padding: '10px 14px', marginBottom: 10, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <span style={{ flex: 1, color: '#A1A1AA', fontSize: 13, lineHeight: 1.5 }}>Your room. Drag containers anywhere; click one to open it. Drag cards onto a container to move them; right-click for options (⋯ / long-press on phones). Shift-click several containers to change them together.</span>
        <button aria-label="Hide tip" onClick={() => ctx.setPrefs({ tipsSeen: { ...(p.tipsSeen || {}), room: true } })} style={{ background: 'none', border: 'none', color: '#8A93A8', cursor: 'pointer', fontSize: 16 }}>×</button>
      </div>}
      {sel.size > 0 && (
        <div style={{ ...card, padding: '8px 12px', marginBottom: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>{sel.size} selected</span>
          {containerMenu(ctx.containers.find(c => sel.has(c.id)), [...sel]).filter(m => !m.divider).map((m, i) => (
            <button key={i} style={{ ...btnSmall, color: m.danger ? '#f87171' : '#A1A1AA' }} disabled={m.disabled} onClick={(e) => m.sub ? ctx.openMenu(e, m.sub) : m.onClick()}>{m.label}{m.sub ? ' ›' : ''}</button>
          ))}
          <button style={btnSmall} onClick={() => setSel(new Set())}>Clear</button>
        </div>
      )}
      <div ref={canvas} data-room-canvas="" onContextMenu={roomMenu} onClick={(e) => { if (e.target === canvas.current) setSel(new Set()) }}
        onDragOver={(e) => { if (e.target === canvas.current) e.preventDefault() }} onDrop={(e) => { if (e.target === canvas.current) dropOn(e, null) }}
        style={wide ? { position: 'relative', height, borderRadius: 16, border: '1px solid #232A3E', background: 'radial-gradient(ellipse at 50% 0%, #1b2140 0%, #0d1120 60%), #0d1120', backgroundImage: 'radial-gradient(ellipse at 50% 0%, #1b214099 0%, transparent 65%), linear-gradient(#ffffff07 1px, transparent 1px), linear-gradient(90deg, #ffffff07 1px, transparent 1px)', backgroundSize: 'auto, 40px 40px, 40px 40px', overflow: 'hidden' }
          : { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8 }}>
        {curPage === pages[0].id && Tile_({ unsorted: true, at: uPos })}
        {tiles.map(({ c, at }) => <Fragment key={c.id}>{Tile_({ c, at })}</Fragment>)}
        {!conts.length && wide && <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', textAlign: 'center', pointerEvents: 'none' }}>
          <p style={{ color: '#A1A1AA', fontSize: 14, margin: '0 0 6px' }}>An empty room. Add a binder, a box or a display case.</p>
          <p style={{ ...muted, fontSize: 12, margin: 0 }}>+ New, or right-click anywhere here.</p>
        </div>}
      </div>
      {picker && <NewPicker onClose={() => setPicker(null)} onPick={(k) => { setPicker(null); make(k) }} />}
      {renaming && <RenameDialog ids={renaming.ids} onClose={() => setRenaming(null)} patch={patch} />}
    </div>
  )
}

function NewPicker({ onClose, onPick }) {
  return (
    <Modal open onClose={onClose} labelText="New container" width={760}>
      <h3 style={{ ...title(22), margin: '0 40px 14px 0', color: '#fff' }}>New</h3>
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(min(200px, 100%), 1fr))' }}>
        {Object.entries(KINDS).map(([k, v]) => (
          <button key={k} onClick={() => onPick(k)} style={{ ...card, padding: '14px 12px', cursor: 'pointer', textAlign: 'left', display: 'grid', gap: 6, justifyItems: 'center', fontFamily: 'inherit' }}>
            <KindArt kind={k} size={110} />
            <span style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>{v.name}</span>
            <span style={{ ...muted, fontSize: 12, textAlign: 'center' }}>{v.blurb}</span>
          </button>
        ))}
      </div>
    </Modal>
  )
}

function RenameDialog({ ids, onClose, patch }) {
  const ctx = useColl()
  const cs = ctx.containers.filter(c => ids.includes(c.id))
  const [name, setName] = useState(cs.length === 1 ? cs[0].name : '')
  if (!cs.length) return null
  const save = async () => {
    const n = name.trim().slice(0, 56)
    if (!n) return
    const taken = new Set(ctx.containers.filter(c => !ids.includes(c.id)).map(c => c.name.toLowerCase()))
    for (let i = 0; i < cs.length; i++) {
      let nm = cs.length > 1 ? n + ' ' + (i + 1) : n, k = 2
      while (taken.has(nm.toLowerCase())) nm = (cs.length > 1 ? n + ' ' + (i + 1) : n) + ' (' + k++ + ')'
      taken.add(nm.toLowerCase())
      await patch([cs[i].id], { name: nm })
    }
    onClose()
  }
  return (
    <Modal open onClose={onClose} labelText="Rename" width={420}>
      <h3 style={{ ...title(20), margin: '0 40px 12px 0', color: '#fff' }}>{cs.length > 1 ? 'Rename ' + cs.length + ' containers' : 'Name it'}</h3>
      <form onSubmit={(e) => { e.preventDefault(); save() }}>
        <input aria-label="Name" autoFocus value={name} maxLength={56} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} placeholder="Kane PC, Binder 3, Grails…" style={input} />
        {cs.length > 1 && <p style={{ ...muted, fontSize: 12, margin: '8px 0 0' }}>They’re numbered: {name || 'Name'} 1, {name || 'Name'} 2…</p>}
        <div style={{ display: 'flex', gap: 10, marginTop: 14 }}><button style={btnAccent}>Save</button><button type="button" style={btnGhost} onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  )
}

// ---------------- one container ----------------
function ContainerView({ c, onBack, menu, patch, renaming, setRenaming }) {
  const ctx = useColl()
  const kind = c ? c.kind || 'folder' : 'pile'
  const [asGrid, setAsGrid] = useState(false)
  const [dropping, setDropping] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const entries = useMemo(() => containerEntries(ctx.items, ctx.store.copies || [], c ? c.id : null), [ctx.items, ctx.store.copies, c])
  const shown = ['showcase', 'vault', 'case'].includes(kind) ? entries.filter(e => !e.it.hide_showcase) : entries
  const hidden = entries.length - shown.length
  const value = entries.filter(e => !e.copy).reduce((s, e) => s + (e.it.value != null ? +e.it.value * (e.it.qty || 1) : 0), 0)
  const examine = (i) => ctx.setExamine({ list: shown, i })
  const onDrop = (e) => {
    e.preventDefault(); setDropping(false)
    const d = readDrag(e)
    if (d) { ctx.setDragging(null); ctx.moveTo(d.ids, c ? c.id : null); return }
    const files = [...(e.dataTransfer.files || [])].filter(f => /^image\//.test(f.type))
    if (files.length) { if (ctx.uploadFiles) ctx.uploadFiles(files, c ? c.id : null); else ctx.say('Use Upload cards to add photos.') }
  }
  const empty = (
    <div style={{ ...card, padding: '48px 20px', textAlign: 'center', borderStyle: 'dashed' }}>
      <KindArt kind={kind} color={colorOf(c)} size={120} />
      <p style={{ color: '#A1A1AA', fontSize: 14, margin: '14px 0 0' }}>Drag card photos here from your computer, or drag cards in from another container.</p>
    </div>
  )
  const View = { binder: BinderView, box: BoxView, pile: PileView, vault: VaultView, case: CaseView, showcase: ShowcaseView }[kind]
  return (
    <div onDragOver={(e) => { e.preventDefault(); setDropping(true) }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropping(false) }} onDrop={onDrop}
      style={{ outline: dropping ? '2px dashed ' + ACCENT_TEXT : 'none', outlineOffset: 6, borderRadius: 12 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
        <button style={btnGhost} onClick={onBack}>← Room</button>
        <div style={{ flex: '1 1 200px', minWidth: 0 }}>
          <h2 style={{ ...title(22), margin: 0, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c?.locked ? '🔒 ' : ''}{c ? c.name : 'Unsorted'}</h2>
          <p style={{ ...muted, margin: '2px 0 0' }}>{c ? KINDS[kind].name : 'New cards land here'} · {plural(entries.length, 'card')}{value ? <> · <Money v={value} /></> : null}{kind === 'case' ? ` · holds ${CASE_MAX}` : ''}{hidden ? ` · ${hidden} hidden from showcase` : ''}</p>
        </div>
        {View && entries.length > 0 && <button style={btnSmall} onClick={() => setAsGrid(g => !g)}>{asGrid ? 'Show ' + KINDS[kind].name.toLowerCase() : 'Grid view'}</button>}
        {c && kind === 'binder' && <button style={btnSmall} onClick={() => setSettingsOpen(true)}>Binder settings</button>}
        {c && <button style={btnSmall} onClick={() => ctx.exportCsv(entries.filter(e => !e.copy).map(e => e.it), c.name)}>Export CSV</button>}
        {menu && <button aria-label="Container options" style={btnSmall} onClick={menu}>⋯</button>}
      </div>
      {!entries.length && kind !== 'binder' ? empty
        : View && !asGrid ? <View c={c} entries={shown} examine={examine} patch={patch} empty={empty} />
        : <CardGrid entries={entries} size={ctx.prefs.cardSize || 'M'} cid={c ? c.id : null} onExamine={(i) => ctx.setExamine({ list: entries, i })} />}
      {settingsOpen && c && <BinderSettings c={c} patch={patch} onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}

// common card handlers for the special views
function useCardHandlers(entries, examine) {
  const ctx = useColl()
  const list = entries.map(e => e.it.id)
  return (e, i) => ({
    onClick: () => ctx.openDetail(e.it.id, list),
    onContextMenu: (ev) => ctx.openMenu(ev, ctx.cardMenu(e, [e.it.id], { list, examine: () => examine(i) })),
    draggable: true,
    onDragStart: (ev) => { ev.dataTransfer.setData('application/x-cardhq', JSON.stringify({ ids: [e.it.id], copyIds: e.copy ? [e.copy.id] : [] })); ctx.setDragging({ ids: [e.it.id] }) },
    onDragEnd: () => ctx.setDragging(null),
    role: 'button', tabIndex: 0, 'aria-label': nameOf(e.it) + (subOf(e.it) ? ', ' + subOf(e.it) : ''),
    onKeyDown: (ev) => { if (ev.key === 'Enter') ctx.openDetail(e.it.id, list); if (ev.key === ' ') { ev.preventDefault(); examine(i) } },
  })
}
const Face = ({ it, w, style, maxSide }) => it.image_url
  ? <CardImage it={it} maxSide={maxSide || w * 2} style={{ width: '100%', height: '100%', ...style }} imgStyle={{ objectFit: 'cover', borderRadius: 3 }} />
  : <div style={{ width: '100%', height: '100%', background: 'linear-gradient(160deg, #2a3150, #151a2c)', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 4, boxSizing: 'border-box', color: '#D4D4D8', fontSize: Math.max(9, w / 11), fontWeight: 700, borderRadius: 3, ...style }}>{nameOf(it)}</div>
const CopyMark = () => <span title="Display copy" style={{ position: 'absolute', top: 3, left: 3, background: '#000b', color: '#fff', fontSize: 10, borderRadius: 4, padding: '1px 4px', zIndex: 2 }}>⚲</span>

// Storage box: a dense row of upright cards to thumb through
function BoxView({ entries, examine }) {
  const h = useCardHandlers(entries, examine)
  const rows = []
  for (let i = 0; i < entries.length; i += 30) rows.push(entries.slice(i, i + 30).map((e, k) => [e, i + k]))
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {rows.map((row, r) => (
        <div key={r} style={{ position: 'relative', background: 'linear-gradient(#5b4321, #3f2e16)', borderRadius: 10, padding: '70px 18px 14px', boxShadow: 'inset 0 -10px 20px #0006', overflowX: 'auto' }}>
          <span style={{ position: 'absolute', top: 10, left: 16, ...eyebrow, color: '#f5deb3aa' }}>Row {r + 1}</span>
          <div style={{ display: 'flex', alignItems: 'flex-end', paddingTop: 6, minWidth: 'max-content' }}>
            {row.map(([e, i]) => (
              <div key={e.key} {...h(e, i)} className="hq-boxcard" style={{ position: 'relative', width: 96, height: 134, marginRight: -62, flex: 'none', cursor: 'pointer', transition: 'transform .15s', boxShadow: '-6px 0 10px #0007', borderRadius: 4, background: '#151A2C' }}>
                {e.copy && <CopyMark />}
                <Face it={e.it} w={96} />
              </div>
            ))}
            <div style={{ width: 70, flex: 'none' }} />
          </div>
        </div>
      ))}
      <style>{'.hq-boxcard:hover,.hq-boxcard:focus{transform:translateY(-56px) rotate(-2deg);z-index:5}'}</style>
    </div>
  )
}

// Sorting pile: loose cards scattered on a table
const rnd = (n) => { const x = Math.sin(n * 9301 + 49297) * 233280; return x - Math.floor(x) }
function PileView({ entries, examine }) {
  const h = useCardHandlers(entries, examine)
  const W = 120
  const cols = Math.max(3, Math.ceil(Math.sqrt(entries.length * 1.6)))
  const rows = Math.ceil(entries.length / cols)
  return (
    <div style={{ position: 'relative', height: Math.max(360, rows * 120 + 200), borderRadius: 14, background: 'radial-gradient(ellipse at center, #1f2a24, #0e1411)', overflow: 'hidden' }}>
      {entries.map((e, i) => {
        const col = i % cols, row = Math.floor(i / cols)
        const x = (col + 0.5) / cols * 100, y = 40 + row * 120 + rnd(e.it.id) * 30
        return (
          <div key={e.key} {...h(e, i)} className="hq-pilecard" style={{ position: 'absolute', left: `calc(${x}% - ${W / 2}px)`, top: y, width: W, height: W * 1.4, transform: `rotate(${(rnd(e.it.id + 7) - 0.5) * 34}deg)`, cursor: 'pointer', boxShadow: '0 6px 14px #000a', borderRadius: 4, transition: 'transform .15s', zIndex: i }}>
            {e.copy && <CopyMark />}<Face it={e.it} w={W} />
          </div>
        )
      })}
      <style>{'.hq-pilecard:hover,.hq-pilecard:focus{transform:rotate(0) scale(1.15)!important;z-index:999!important}'}</style>
    </div>
  )
}

// hover / focus card details (Vault, Showcase)
function Plaque({ it }) {
  return (
    <span className="hq-plaque" style={{ position: 'absolute', left: '50%', top: '100%', transform: 'translate(-50%, 8px)', background: '#0B0E17f2', border: '1px solid #2E3D6B', borderRadius: 8, padding: '6px 9px', width: 190, zIndex: 20, pointerEvents: 'none', textAlign: 'left' }}>
      <span style={{ display: 'block', color: '#fff', fontSize: 12, fontWeight: 700 }}>{nameOf(it)}</span>
      <span style={{ display: 'block', color: '#8A93A8', fontSize: 11 }}>{subOf(it)}</span>
      {it.value != null && <span style={{ display: 'block', color: ACCENT_TEXT, fontSize: 12, fontWeight: 700, marginTop: 2 }}><Money v={it.value} cur={it.currency} /></span>}
    </span>
  )
}

// Vault: a few cards big on one lit shelf; more = two shelves, paged with arrows
function VaultView({ entries, examine }) {
  const h = useCardHandlers(entries, examine)
  const wide = useWide(700)
  const one = entries.length <= (wide ? 5 : 3)
  const per = one ? entries.length : (wide ? 6 : 3) * 2
  const pages = Math.max(1, Math.ceil(entries.length / per))
  const [pg, setPg] = useState(0)
  const cur = entries.slice(pg * per, pg * per + per)
  const shelves = one ? [cur] : [cur.slice(0, per / 2), cur.slice(per / 2)]
  const W = one ? (wide ? 170 : 110) : wide ? 120 : 92
  return (
    <div style={{ position: 'relative', borderRadius: 18, padding: '26px 20px 20px', background: 'linear-gradient(#1c2030, #0b0d14)', border: '6px solid #2b3245', boxShadow: 'inset 0 0 60px #000' }}>
      {shelves.map((row, s) => (
        <div key={s} style={{ position: 'relative', padding: '30px 10px 0', marginBottom: 26, background: 'radial-gradient(ellipse at 50% 0%, #fde68a22, transparent 70%)' }}>
          <div style={{ display: 'flex', gap: wide ? 26 : 14, justifyContent: 'center', alignItems: 'flex-end', minHeight: W * 1.4 }}>
            {row.map((e) => { const i = entries.indexOf(e); return (
              <div key={e.key} {...h(e, i)} className="hq-vaultcard" style={{ position: 'relative', width: W, height: W * 1.4, cursor: 'pointer', transition: 'transform .2s', boxShadow: '0 18px 24px #000c, 0 0 30px #fde68a14' }}>
                {e.copy && <CopyMark />}<Face it={e.it} w={W} maxSide={W * 3} /><Plaque it={e.it} />
              </div>) })}
          </div>
          <div style={{ height: 12, margin: '0 -10px', background: 'linear-gradient(#e5e7eb33, #1f2937)', borderRadius: 2, boxShadow: '0 8px 14px #000c' }} />
        </div>
      ))}
      {pages > 1 && <div style={{ display: 'flex', justifyContent: 'center', gap: 10, alignItems: 'center' }}>
        <button aria-label="Previous shelf" style={btnSmall} disabled={pg === 0} onClick={() => setPg(p => p - 1)}>‹</button>
        <span style={muted}>{pg + 1} / {pages}</span>
        <button aria-label="Next shelf" style={btnSmall} disabled={pg >= pages - 1} onClick={() => setPg(p => p + 1)}>›</button>
      </div>}
      <style>{'.hq-vaultcard:hover,.hq-vaultcard:focus{transform:translateY(-6px);z-index:5}'}</style>
    </div>
  )
}

// Display case: up to 10 favourites under glass
function CaseView({ entries, examine }) {
  const h = useCardHandlers(entries, examine)
  const wide = useWide(700)
  const W = wide ? 112 : 70
  return (
    <div style={{ borderRadius: 14, padding: wide ? 22 : 12, background: 'linear-gradient(135deg, #7c4a1e, #4a2a0f)', boxShadow: '0 20px 40px #000a, inset 0 2px 0 #ffffff22' }}>
      <div style={{ position: 'relative', borderRadius: 6, padding: wide ? '26px 18px' : '16px 8px', background: 'radial-gradient(ellipse at top, #2d1f4f, #140d26)', boxShadow: 'inset 0 6px 20px #000c' }}>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(5, ${W}px)`, gap: wide ? 18 : 8, justifyContent: 'center' }}>
          {Array.from({ length: CASE_MAX }, (_, i) => entries[i]).map((e, i) => e ? (
            <div key={e.key} {...h(e, i)} style={{ position: 'relative', width: W, height: W * 1.4, cursor: 'pointer', boxShadow: '0 8px 14px #000c' }}>{e.copy && <CopyMark />}<Face it={e.it} w={W} /></div>
          ) : <div key={'x' + i} style={{ width: W, height: W * 1.4, borderRadius: 4, border: '1px dashed #ffffff22' }} />)}
        </div>
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: 6, pointerEvents: 'none', background: 'linear-gradient(115deg, #ffffff1f 0%, #ffffff08 30%, transparent 31%, transparent 60%, #ffffff0d 61%, transparent 75%)' }} />
      </div>
      <p style={{ ...muted, color: '#f5deb3aa', fontSize: 12, margin: '10px 0 0', textAlign: 'center' }}>{entries.length} of {CASE_MAX}</p>
    </div>
  )
}

// Showcase: a card-show style lit wall; hover brings a card up close
function ShowcaseView({ entries, examine }) {
  const h = useCardHandlers(entries, examine)
  const wide = useWide(700)
  const W = wide ? 116 : 86
  return (
    <div style={{ position: 'relative', borderRadius: 14, padding: '40px 20px 30px', background: 'linear-gradient(#0a0c13, #161a26)', overflow: 'hidden' }}>
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: Array.from({ length: 5 }, (_, i) => `radial-gradient(ellipse 14% 70% at ${10 + i * 20}% 0%, #fde68a1c, transparent 70%)`).join(',') }} />
      <div style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: wide ? 34 : 18, paddingBottom: 40 }}>
        {entries.map((e, i) => (
          <div key={e.key} {...h(e, i)} className="hq-showcard" style={{ position: 'relative', width: W, height: W * 1.4, cursor: 'pointer', transition: 'transform .2s, box-shadow .2s', boxShadow: '0 14px 20px #000c' }}>
            {e.copy && <CopyMark />}<Face it={e.it} w={W} maxSide={W * 4} /><Plaque it={e.it} />
            {e.it.status === 'sale' && e.it.ask_price != null && <span style={{ position: 'absolute', right: -6, bottom: -6, background: '#22c55e', color: '#fff', fontWeight: 800, fontSize: 11, padding: '3px 7px', borderRadius: 999 }}><Money v={e.it.ask_price} cur={e.it.ask_currency} /></span>}
          </div>
        ))}
      </div>
      <style>{'.hq-showcard:hover,.hq-showcard:focus{transform:scale(1.7);z-index:10;box-shadow:0 30px 50px #000}.hq-showcard:hover .hq-plaque,.hq-showcard:focus .hq-plaque{transform:translate(-50%, 8px) scale(.6);transform-origin:top center}'}</style>
    </div>
  )
}

// ---------------- binder ----------------
const POCKETS = { 9: [3, 3], 6: [3, 2], 4: [2, 2], 1: [1, 1] }
const PLATE_FIELDS = [['player', 'Player'], ['year', 'Year'], ['set', 'Set'], ['number', 'Card #'], ['parallel', 'Parallel'], ['grade', 'Grade'], ['value', 'Value']]
function plateText(it, fields) {
  const y = it.year || (/^(\d{4}(?:-\d{2})?)/.exec(it.set_name || '') || [])[1]
  return fields.map(f => f === 'player' ? nameOf(it) : f === 'year' ? y : f === 'set' ? String(it.set_name || '').replace(/^\d{4}(-\d{2,4})?\s+/, '') : f === 'number' ? numberText(it) : f === 'parallel' ? it.parallel || (it.section && !/^base/i.test(it.section) ? it.section : '') : f === 'grade' ? gradeText(it) : '').filter(Boolean).join(' · ')
}
function BinderView({ c, entries, examine, patch }) {
  const ctx = useColl()
  const s = c.settings || {}
  const per = POCKETS[s.pockets] ? +s.pockets : 9
  const [cols, rows] = POCKETS[per]
  const wide = useWide(900)
  // pocket index -> entry: saved positions first, then the rest fill the free pockets
  const slots = useMemo(() => {
    const m = new Map(), rest = []
    for (const e of entries) { const p = e.pos; if (Number.isInteger(p) && p >= 0 && p < 100000 && !m.has(p)) m.set(p, e); else rest.push(e) }
    let k = 0
    for (const e of rest) { while (m.has(k)) k++; m.set(k, e) }
    return m
  }, [entries])
  const used = slots.size ? Math.max(...slots.keys()) + 1 : 0
  const pageCount = Math.max(2, Math.ceil((used + 1) / per) + (Math.ceil((used + 1) / per) % 2 ? 1 : 0))
  // spread 0 = cover (right) ; spread k>0 = pages 2k-1 (left) and 2k (right), pages numbered from 1
  const spreads = Math.ceil((pageCount + 1) / 2)
  const [sp, setSp] = useState(0)
  const [flip, setFlip] = useState(null)
  const go = (d) => {
    const n = wide ? sp + d : sp + d
    if (n < 0 || n >= (wide ? spreads : pageCount + 1)) return
    setFlip(d > 0 ? 'next' : 'prev'); setTimeout(() => setFlip(null), 420)
    setSp(n)
  }
  useEffect(() => {
    const onKey = (e) => { if (document.querySelector('[aria-modal="true"]') || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return; if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1) }
    document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey)
  })
  const list = entries.map(e => e.it.id)
  const order = [...slots.entries()].sort((a, b) => a[0] - b[0]).map(x => x[1])
  const setPos = async (e, p) => {
    if (e.copy) { await updateCopy(e.copy.id, { pos: p }); ctx.store.setCopies(cs => cs.map(x => x.id === e.copy.id ? { ...x, pos: p } : x)) }
    else await ctx.patchItem(e.it.id, { pos: p })
  }
  const dropInPocket = async (ev, p) => {
    ev.preventDefault(); ev.stopPropagation()
    const d = readDrag(ev); if (!d) { const files = [...(ev.dataTransfer.files || [])].filter(f => /^image\//.test(f.type)); if (files.length && ctx.uploadFiles) ctx.uploadFiles(files, c.id); return }
    ctx.setDragging(null)
    const id = d.ids[0]
    const cur = slots.get(p)
    const mine = entries.find(e => (d.copyIds?.length ? e.copy && d.copyIds.includes(e.copy.id) : !e.copy && e.it.id === id))
    if (!mine) {   // from another container: move it in, into this pocket
      const it = ctx.byId.get(id); if (!it) return
      if (cur) { const free = (() => { let k = 0; while (slots.has(k)) k++; return k })(); await setPos(cur, free) }
      await ctx.moveTo([id], c.id); await ctx.patchItem(id, { pos: p }); return
    }
    const from = [...slots.entries()].find(([, e]) => e === mine)?.[0]
    if (from === p) return
    if (cur) await setPos(cur, from)
    await setPos(mine, p)
  }
  const pocketMenu = (ev, p) => ctx.openMenu(ev, [{ label: 'Pocket colour', sub: [...COLORS, null].map(col => ({ label: col || 'None', onClick: () => patch([c.id], { settings: { ...s, pocketColor: { ...(s.pocketColor || {}), [p]: col } } }) })) }])
  const Page = (n) => {
    if (n === 0) return <Cover c={c} />
    if (n > pageCount) return <div style={{ flex: 1 }} />
    const start = (n - 1) * per
    const pageBg = s.pageImage?.[n] ? `center / cover url(${s.pageImage[n]})` : s.pageColor?.[n] || s.pageColor?.all || '#e8e8ec'
    return (
      <div style={{ flex: 1, minWidth: 0, background: pageBg, borderRadius: 6, padding: wide ? 14 : 8, boxShadow: 'inset 0 0 0 1px #0002', position: 'relative' }}>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: wide ? 10 : 6 }}>
          {Array.from({ length: per }, (_, k) => {
            const p = start + k, e = slots.get(p)
            return (
              <div key={p} onDragOver={(ev) => { ev.preventDefault(); ev.stopPropagation() }} onDrop={(ev) => dropInPocket(ev, p)} onContextMenu={e ? undefined : (ev) => pocketMenu(ev, p)}
                style={{ position: 'relative', minWidth: 0, overflow: 'hidden', aspectRatio: per === 6 ? '3.5 / 3.2' : '2.5 / 3.6', borderRadius: 4, background: s.pocketColor?.[p] || '#ffffff55', boxShadow: 'inset 0 0 0 1px #00000022', padding: 4, display: 'flex', flexDirection: 'column' }}>
                {e && <Pocket e={e} i={entries.indexOf(e)} list={list} examine={examine} plate={s.nameplates !== false ? plateText(e.it, s.plateFields || ['player', 'year', 'set']) : ''} onPocketMenu={(ev) => pocketMenu(ev, p)} />}
                <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: 4, background: 'linear-gradient(125deg, #ffffff40 0%, #ffffff10 22%, transparent 23%, transparent 70%, #ffffff18 100%)', pointerEvents: 'none' }} />
              </div>
            )
          })}
        </div>
        <span style={{ position: 'absolute', bottom: 3, right: 8, fontSize: 10, color: '#0007' }}>{n}</span>
      </div>
    )
  }
  const left = wide ? (sp === 0 ? null : sp * 2 - 1) : null
  const right = wide ? (sp === 0 ? 0 : sp * 2) : sp
  return (
    <div>
      <div style={{ position: 'relative', display: 'flex', gap: 0, padding: wide ? 18 : 10, borderRadius: 14, background: 'linear-gradient(#2b2440, #1b1730)', perspective: 1600, maxWidth: per === 1 ? 640 : per === 4 ? 860 : 980, margin: '0 auto' }}>
        <div style={{ flex: '1 1 0', minWidth: 0, display: 'flex', opacity: left == null ? 0 : 1 }}>{left != null && Page(left)}</div>
        {wide && <div style={{ width: 18, background: 'linear-gradient(90deg, #0006, #0000 40%, #0000 60%, #0006)', margin: '0 2px' }} />}
        <div className={flip ? 'hq-flip-' + flip : ''} style={{ flex: '1 1 0', minWidth: 0, display: 'flex', transformOrigin: flip === 'prev' ? 'right center' : 'left center' }}
>{Page(right)}</div>
        <style>{'@keyframes hqFlipN{from{transform:rotateY(70deg);opacity:.4}to{transform:rotateY(0)}}@keyframes hqFlipP{from{transform:rotateY(-70deg);opacity:.4}to{transform:rotateY(0)}}.hq-flip-next{animation:hqFlipN .4s ease-out}.hq-flip-prev{animation:hqFlipP .4s ease-out}'}</style>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 10, alignItems: 'center', marginTop: 12 }}>
        <button aria-label="Previous page" style={btnGhost} disabled={sp === 0} onClick={() => go(-1)}>‹ Prev</button>
        <span style={muted}>{sp === 0 ? 'Cover' : wide ? `Pages ${left}–${Math.min(right, pageCount)}` : 'Page ' + right} of {pageCount}</span>
        <button aria-label="Next page" style={btnGhost} disabled={wide ? sp >= spreads - 1 : sp >= pageCount} onClick={() => go(1)}>Next ›</button>
      </div>
      <p style={{ ...muted, fontSize: 12, textAlign: 'center', margin: '8px 0 0' }}>Drag a card onto any pocket to place it (it swaps with a card already there). ← → turn pages.</p>
    </div>
  )
}
function Pocket({ e, i, list, examine, plate, onPocketMenu }) {
  const ctx = useColl()
  const it = e.it
  const graded = !!it.grader
  const h = {
    onClick: () => ctx.openDetail(it.id, list),
    onContextMenu: (ev) => ctx.openMenu(ev, [...ctx.cardMenu(e, [it.id], { list, examine: () => examine(i) }), { divider: true }, { label: 'Pocket colour…', onClick: () => onPocketMenu({ clientX: ev.clientX, clientY: ev.clientY, preventDefault() {}, stopPropagation() {} }) }]),
    draggable: true,
    onDragStart: (ev) => { ev.dataTransfer.setData('application/x-cardhq', JSON.stringify({ ids: [it.id], copyIds: e.copy ? [e.copy.id] : [] })); ctx.setDragging({ ids: [it.id] }) },
    onDragEnd: () => ctx.setDragging(null),
  }
  return (
    <div {...h} role="button" tabIndex={0} aria-label={nameOf(it)} onKeyDown={(ev) => { if (ev.key === 'Enter') ctx.openDetail(it.id, list) }} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', cursor: 'pointer', position: 'relative' }}>
      {e.copy && <CopyMark />}
      {graded ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'linear-gradient(#f8fafc, #cbd5e1)', borderRadius: 4, padding: 3, boxShadow: '0 2px 6px #0005' }}>
          <div style={{ background: it.grader === 'PSA' ? '#fff' : it.grader === 'BGS' ? '#111' : '#f1f5f9', border: '1px solid ' + (it.grader === 'PSA' ? '#c00' : '#888'), borderRadius: 2, padding: '1px 3px', marginBottom: 3, fontSize: 8, lineHeight: 1.2, color: it.grader === 'BGS' ? '#d4af37' : '#111', display: 'flex', justifyContent: 'space-between', gap: 4, fontWeight: 700, overflow: 'hidden', whiteSpace: 'nowrap' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.grader} · {nameOf(it)}</span><span>{it.grade}</span>
          </div>
          <div style={{ flex: 1, minHeight: 0, margin: '0 6%' }}><Face it={it} w={80} /></div>
        </div>
      ) : <div style={{ flex: 1, minHeight: 0, boxShadow: '0 1px 4px #0004' }}><Face it={it} w={90} /></div>}
      {plate && <span style={{ display: 'block', marginTop: 3, background: '#111827', color: '#e5e7eb', fontSize: 9, lineHeight: 1.3, padding: '2px 4px', borderRadius: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'center' }}>{plate}</span>}
    </div>
  )
}
function Cover({ c }) {
  const s = c.settings || {}
  const cov = s.cover || {}
  return (
    <div style={{ flex: 1, minHeight: 360, borderRadius: 8, background: cov.image ? `center / cover url(${cov.image})` : `linear-gradient(135deg, ${cov.color || colorOf(c)}, #0b0e17)`, boxShadow: 'inset 14px 0 18px #0006', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <span style={{ ...title(26), color: '#fff', textShadow: '0 2px 10px #000', textAlign: 'center' }}>{cov.title ?? c.name}</span>
    </div>
  )
}
function BinderSettings({ c, patch, onClose }) {
  const ctx = useColl()
  const s = c.settings || {}
  const [busy, setBusy] = useState(false)
  const set = (x) => patch([c.id], { settings: { ...s, ...x } })
  const upload = async (file, apply) => {
    if (!file) return
    setBusy(true); const { url, error } = await uploadCardImage(ctx.uid, file); setBusy(false)
    if (error) ctx.say('Couldn’t upload — ' + error.message, 'error'); else apply(url)
  }
  const fields = s.plateFields || ['player', 'year', 'set']
  return (
    <Modal open onClose={onClose} labelText="Binder settings" width={520}>
      <h3 style={{ ...title(20), margin: '0 40px 12px 0', color: '#fff' }}>Binder settings</h3>
      <p style={label}>Pockets per page</p>
      <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>{[9, 6, 4, 1].map(n => <button key={n} aria-pressed={(+s.pockets || 9) === n} onClick={() => set({ pockets: n })} style={{ ...btnSmall, background: (+s.pockets || 9) === n ? ACCENT : 'transparent', color: (+s.pockets || 9) === n ? '#fff' : '#A1A1AA' }}>{n}</button>)}</div>
      <Toggle checked={s.nameplates !== false} onChange={(v) => set({ nameplates: v })}>Nameplates under each card</Toggle>
      {s.nameplates !== false && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0 14px 28px' }}>
        {PLATE_FIELDS.map(([k, l]) => { const on = fields.includes(k); return <button key={k} aria-pressed={on} onClick={() => set({ plateFields: on ? fields.filter(f => f !== k) : [...fields, k] })} style={{ ...btnSmall, background: on ? ACCENT : 'transparent', color: on ? '#fff' : '#A1A1AA' }}>{l}</button> })}
      </div>}
      <p style={{ ...label, marginTop: 10 }}>Page colour</p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>{['#e8e8ec', '#111827', '#1e1b4b', '#14532d', '#7f1d1d', '#f5deb3', ...COLORS.slice(0, 4)].map(col => <button key={col} aria-label={'Page colour ' + col} onClick={() => set({ pageColor: { ...(s.pageColor || {}), all: col } })} style={{ width: 24, height: 24, borderRadius: 6, background: col, border: s.pageColor?.all === col ? '2px solid #fff' : '1px solid #444', cursor: 'pointer' }} />)}</div>
      <p style={{ ...muted, fontSize: 12, margin: '0 0 6px' }}>A picture behind one page: <label style={{ ...btnSmall, display: 'inline-block', cursor: 'pointer' }}>Choose…<input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; const n = parseInt(window.prompt('Which page number?', '1'), 10); if (n > 0) upload(f, (url) => set({ pageImage: { ...(s.pageImage || {}), [n]: url } })) }} /></label>{s.pageImage && Object.keys(s.pageImage).length ? <button style={{ ...btnSmall, marginLeft: 6 }} onClick={() => set({ pageImage: {} })}>Remove pictures</button> : null}</p>
      <p style={{ ...muted, fontSize: 12, margin: '0 0 14px' }}>Pocket colours: right-click an empty pocket (or a card → Pocket colour).</p>
      <p style={label}>Cover</p>
      <input aria-label="Cover title" placeholder={c.name} defaultValue={s.cover?.title ?? ''} onBlur={(e) => set({ cover: { ...(s.cover || {}), title: e.target.value || undefined } })} style={{ ...input, marginBottom: 8 }} />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {COLORS.map(col => <button key={col} aria-label={'Cover colour ' + col} onClick={() => set({ cover: { ...(s.cover || {}), color: col, image: null } })} style={{ width: 22, height: 22, borderRadius: 6, background: col, border: s.cover?.color === col ? '2px solid #fff' : '1px solid #444', cursor: 'pointer' }} />)}
        <label style={{ ...btnSmall, cursor: 'pointer' }}>{busy ? 'Uploading…' : 'Cover picture…'}<input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; upload(f, (url) => set({ cover: { ...(s.cover || {}), image: url } })) }} /></label>
      </div>
      <div style={{ marginTop: 18 }}><button style={btnAccent} onClick={onClose}>Done</button></div>
    </Modal>
  )
}

// ---------------- Examine: one card, up close, lit ----------------
export function Examine() {
  const ctx = useColl()
  const ex = ctx.examine
  const [side, setSide] = useState('front')
  const [tilt, setTilt] = useState([0, 0])
  useEffect(() => { setSide('front') }, [ex?.i])
  useEffect(() => {
    if (!ex) return
    const onKey = (e) => {
      if (e.key === 'Escape') ctx.setExamine(null)
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); ctx.setExamine(x => ({ ...x, i: Math.min(x.list.length - 1, x.i + 1) })) }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); ctx.setExamine(x => ({ ...x, i: Math.max(0, x.i - 1) })) }
      else if (e.key === 'f' || e.key === ' ') { e.preventDefault(); setSide(s => s === 'front' ? 'back' : 'front') }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [ex]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!ex || typeof document === 'undefined') return null
  const e = ex.list[ex.i]
  if (!e) return null
  const it = ctx.byId.get(e.it.id) || e.it
  const s = it.back_url ? side : 'front'
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={'Examine ' + nameOf(it)} onClick={() => ctx.setExamine(null)}
      onMouseMove={(ev) => setTilt([(ev.clientX / window.innerWidth - 0.5) * 14, (ev.clientY / window.innerHeight - 0.5) * -14])}
      style={{ position: 'fixed', inset: 0, zIndex: 160, background: 'radial-gradient(ellipse 45% 60% at 50% 42%, #2a2f45 0%, #07080c 70%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', perspective: 1400 }}>
      <div onClick={(ev) => ev.stopPropagation()} style={{ height: 'min(72vh, 760px)', aspectRatio: '2.5 / 3.5', maxWidth: '90vw', transform: `rotateY(${tilt[0]}deg) rotateX(${tilt[1]}deg)`, transition: 'transform .08s', boxShadow: '0 40px 80px #000, 0 0 60px #fde68a1a', borderRadius: 10, overflow: 'hidden', background: '#111' }}>
        {it.image_url ? <CardImage it={it} side={s} maxSide={1400} style={{ width: '100%', height: '100%' }} imgStyle={{ objectFit: 'contain' }} /> : <Face it={it} w={300} />}
        <span aria-hidden="true" style={{ position: 'absolute' }} />
      </div>
      <p style={{ ...title(20), color: '#fff', margin: '22px 0 2px', textAlign: 'center' }}>{nameOf(it)}</p>
      <p style={{ color: '#8A93A8', fontSize: 13, margin: 0, textAlign: 'center', padding: '0 16px' }}>{subOf(it)}</p>
      <p style={{ color: '#8A93A8', fontSize: 12, margin: '12px 0 0' }} onClick={(ev) => ev.stopPropagation()}>
        <button aria-label="Previous card" style={{ ...btnSmall, color: '#fff' }} disabled={ex.i === 0} onClick={() => ctx.setExamine(x => ({ ...x, i: x.i - 1 }))}>‹</button>
        <span style={{ margin: '0 10px' }}>{ex.i + 1} / {ex.list.length}{it.back_url ? ' · F flips' : ''} · Esc closes</span>
        <button aria-label="Next card" style={{ ...btnSmall, color: '#fff' }} disabled={ex.i >= ex.list.length - 1} onClick={() => ctx.setExamine(x => ({ ...x, i: x.i + 1 }))}>›</button>
      </p>
    </div>, document.body)
}
