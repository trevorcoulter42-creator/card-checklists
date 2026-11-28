'use client'
// My Collection, cards: the All Cards grid (tabs, sorts, sizes, eBay-style filter, multi-select +
// marquee, drag to a container), card tiles, the card detail panel, the full edit form, Mark as sold,
// Move to / Display in, right-click (⋯ on phones) menus, and the shared collection actions.
import { Fragment, createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ACCENT, ACCENT_TEXT, title, eyebrow, buttonText } from '../lib/theme'
import { Select } from './dropdown'
import { card, btnAccent, btnGhost, btnSmall, input, label, muted, plural, Notice, Toggle, Modal, download } from './collection-ui'
import {
  UNMATCHED, GRADES, updateItem, updateItems, deleteItems as dbDeleteItems, insertItems, addCopies, removeCopies, removeCopiesOfItems,
} from '../lib/collection'
import { collectionCardN, uploadCardImage, noCardNumber, grailfindrFindUrl } from '../lib/supa'
import { searchItems, printRunOf } from '../lib/card-search'
import { CURRENCIES, CURRENCY_SIGN } from '../lib/sell-fees'
import { CardImage, PhotoEditor, CropEditor } from './collection-photos'
import { autofillItem, autofillEnabled } from '../lib/autofill'
import { buildSetIndex, matchRows } from '../lib/match'
import { loadSet } from '../lib/catalog'
import { toCsv } from '../lib/csv'
import { exportCropBlob, sideUrl, sideEdit, sideCrop } from '../lib/photo-render'

// ---------------- constants ----------------
export const SPORTS = ['Baseball', 'Basketball', 'Football', 'Hockey', 'Soccer', 'Racing', 'Wrestling', 'UFC', 'Golf', 'Tennis', 'Boxing', 'Multi-Sport', 'Non-Sport',
  'Pokémon', 'Magic: The Gathering', 'Yu-Gi-Oh!', 'One Piece', 'Disney Lorcana', 'Other card game']
export const GAMES = new Set(['Pokémon', 'Magic: The Gathering', 'Yu-Gi-Oh!', 'One Piece', 'Disney Lorcana', 'Other card game'])
export const ATTRS = ['RC', 'Rookie Year', 'Autograph', 'Patch', 'Jersey', 'Tag', 'Shield', 'SP', 'SSP']
export const GRADING = ['Raw', 'PSA', 'BGS', 'SGC', 'CGC', 'TAG', 'Other']
export const STICKERS = { green: '#22c55e', orange: '#f97316', pink: '#ec4899', purple: '#a855f7' }
export const KINDS = {
  folder: { name: 'Folder', blurb: 'Simple. Cards in a grid.' },
  binder: { name: 'Binder', blurb: 'Flip pages of pocket sheets.' },
  box: { name: 'Storage Box', blurb: 'A dense box to thumb through.' },
  vault: { name: 'Vault', blurb: 'Your best cards on lit shelves.' },
  case: { name: 'Display Case', blurb: 'Up to 10 favourites under glass.' },
  showcase: { name: 'Showcase', blurb: 'A card-show style lit wall.' },
  pile: { name: 'Sorting Pile', blurb: 'A loose pile to sort later.' },
}
export const CASE_MAX = 10
export const SORTS = [['added', 'Date added'], ['value', 'Value'], ['paid', 'Price paid'], ['player', 'Player / name'], ['year', 'Year'], ['set', 'Set'], ['number', 'Card number'], ['grade', 'Grade'], ['run', 'Print run']]
const isGame = (it) => GAMES.has(it?.sport)
const yearOf = (it) => it.year || (/^(\d{4}(?:-\d{2,4})?)\b/.exec(it.set_name || '') || [])[1] || ''
const setOnly = (it) => String(it.set_name || '').replace(/^\d{4}(?:-\d{2,4})?\s+/, '')
const isBase = (s) => !s || /^base( set)?$/i.test(s)
export const numberText = (it) => (!it.card_n || String(it.card_n).startsWith('—') || noCardNumber(it.card_n) ? '' : '#' + it.card_n)
export const nameOf = (it) => it.player || (it.set_name ? setOnly(it) : 'New card')
export const serialText = (it) => it.serial_no ? (/\//.test(it.serial_no) ? it.serial_no : it.serial_no + (printRunOf(it) ? '/' + printRunOf(it) : '')) : printRunOf(it) ? '/' + printRunOf(it) : ''
export const gradeText = (it) => it.grader ? it.grader + (it.grade ? ' ' + it.grade : '') + (it.auto_grade ? ' / Auto ' + it.auto_grade : '') : ''
export function subOf(it) {
  return [yearOf(it) && !String(it.set_name || '').startsWith(yearOf(it)) ? yearOf(it) : '', it.set_name, !isBase(it.section) ? it.section : '', it.parallel, numberText(it), serialText(it), gradeText(it)].filter(Boolean).join(' · ')
}
const gradeNum = (it) => (it.grader ? (parseFloat(it.grade) || 0.5) : -1)
const numCmp = (a, b) => String(a || '').localeCompare(String(b || ''), 'en', { numeric: true })
export function sortItems(list, sort, dir) {
  const k = dir === 'asc' ? 1 : -1
  const val = (it) => it.value == null ? null : +it.value
  const f = {
    added: (a, b) => (a.id - b.id),
    value: (a, b) => (val(a) ?? -1) - (val(b) ?? -1),
    paid: (a, b) => (a.price_paid ?? -1) - (b.price_paid ?? -1),
    player: (a, b) => String(nameOf(a)).localeCompare(String(nameOf(b))),
    year: (a, b) => numCmp(yearOf(a), yearOf(b)),
    set: (a, b) => String(a.set_name || '').localeCompare(String(b.set_name || '')) || numCmp(a.card_n, b.card_n),
    number: (a, b) => numCmp(String(a.card_n).replace(/^—.*/, ''), String(b.card_n).replace(/^—.*/, '')),
    grade: (a, b) => gradeNum(a) - gradeNum(b),
    run: (a, b) => (printRunOf(a) ?? 1e9) - (printRunOf(b) ?? 1e9),
  }[sort] || ((a, b) => a.id - b.id)
  return list.slice().sort((a, b) => k * f(a, b) || b.id - a.id)
}
// cards in a container: real ones, then display copies, in their saved order
export function containerEntries(items, copies, cid) {
  const real = items.filter(it => it.status !== 'sold' && (cid == null ? it.collection_id == null : it.collection_id === cid)).map(it => ({ key: 'i' + it.id, it, pos: it.pos }))
  if (cid == null) return real.sort(byPos)
  const byId = new Map(items.map(it => [it.id, it]))
  const cps = copies.filter(c => c.collection_id === cid).map(c => ({ key: 'c' + c.id, it: byId.get(c.item_id), copy: c, pos: c.pos })).filter(e => e.it && e.it.status !== 'sold')
  return [...real, ...cps].sort(byPos)
}
const byPos = (a, b) => (a.pos ?? 1e15 + a.it.id) - (b.pos ?? 1e15 + b.it.id)

// ---------------- context: everything screens need to act on cards ----------------
export const CollCtx = createContext(null)
export const useColl = () => useContext(CollCtx)

export function useCollectionActions({ store, uid, say, indexBySlug, indexSets }) {
  const [detail, setDetail] = useState(null)        // { id, list: [ids] }
  const [editing, setEditing] = useState(null)      // item id
  const [selling, setSelling] = useState(null)      // [ids]
  const [picking, setPicking] = useState(null)      // { mode: 'move' | 'display', ids }
  const [menu, setMenu] = useState(null)            // { x, y, items }
  const [examine, setExamine] = useState(null)      // { list: [entries], i }
  const [photoEdit, setPhotoEdit] = useState(null)  // { id, side, mode: 'edit' | 'crop' }
  const [dragging, setDragging] = useState(null)    // { ids, copyIds }
  const [clip, setClip] = useState(null)            // copied photo adjustments { front, back }
  const prefs = store.prefs || {}
  const items = store.items || []
  const byId = useMemo(() => new Map(items.map(it => [it.id, it])), [items])
  const containers = store.collections || []
  const cName = (id) => id == null ? 'Unsorted' : containers.find(c => c.id === id)?.name || 'Unsorted'

  const localPatch = (ids, fields) => { const s = new Set(ids); store.setItems(cur => (cur || []).map(x => s.has(x.id) ? { ...x, ...fields } : x)) }
  const patchItem = async (id, fields) => {
    const before = byId.get(id)
    localPatch([id], fields)
    const { data, error } = await updateItem(id, fields)
    if (error) { say('Couldn’t save — ' + error.message, 'error'); if (before) store.setItems(cur => cur.map(x => x.id === id ? before : x)); return null }
    if (data) store.setItems(cur => cur.map(x => x.id === id ? data : x))
    return data
  }
  const patchMany = async (ids, fields, msg) => {
    if (!ids.length) return
    localPatch(ids, fields)
    const { error } = await updateItems(ids, fields)
    if (error) { say('Couldn’t save — ' + error.message, 'error'); store.reloadItems(); return false }
    if (msg) say(msg)
    return true
  }
  const kindOf = (cid) => containers.find(c => c.id === cid)?.kind
  const countIn = (cid) => items.filter(it => it.collection_id === cid && it.status !== 'sold').length + (store.copies || []).filter(c => c.collection_id === cid).length
  const caseRoom = (cid, adding) => {
    if (kindOf(cid) !== 'case') return true
    if (countIn(cid) + adding <= CASE_MAX) return true
    say(`A display case holds ${CASE_MAX} cards — it has ${countIn(cid)}. Move some out first.`, 'error')
    return false
  }
  const moveTo = async (ids, cid) => {
    ids = ids.filter(id => byId.get(id) && byId.get(id).collection_id !== cid)
    if (!ids.length || !caseRoom(cid, ids.length)) return
    // a display copy in the target is replaced by the real card
    const dup = (store.copies || []).filter(c => c.collection_id === cid && ids.includes(c.item_id))
    if (dup.length) { await removeCopies(dup.map(c => c.id)); store.setCopies(cs => cs.filter(c => !dup.includes(c))) }
    await patchMany(ids, { collection_id: cid, pos: null }, plural(ids.length, 'card') + ' moved to ' + cName(cid) + '.')
  }
  const displayIn = async (ids, cid) => {
    const have = new Set((store.copies || []).filter(c => c.collection_id === cid).map(c => c.item_id))
    ids = ids.filter(id => byId.get(id) && byId.get(id).collection_id !== cid && !have.has(id))
    if (!ids.length) { say('Those cards are already in ' + cName(cid) + '.'); return }
    if (!caseRoom(cid, ids.length)) return
    const { data, error } = await addCopies(uid, ids.map(item_id => ({ item_id, collection_id: cid })))
    if (error) { say('Couldn’t add display copies — ' + error.message, 'error'); return }
    store.setCopies(cs => [...cs, ...(data || [])])
    say(plural(ids.length, 'card') + ' now on display in ' + cName(cid) + ' (they stay where they are).')
  }
  const removeCopy = async (copyIds) => {
    const { error } = await removeCopies(copyIds)
    if (error) { say('Couldn’t remove — ' + error.message, 'error'); return }
    const s = new Set(copyIds); store.setCopies(cs => cs.filter(c => !s.has(c.id)))
  }
  const deleteCards = async (ids, ask = true) => {
    if (!ids.length) return
    if (ask && !window.confirm(`Remove ${plural(ids.length, 'card')} from your collection? This can’t be undone.`)) return false
    const { error } = await dbDeleteItems(ids)
    if (error) { say('Couldn’t remove — ' + error.message, 'error'); return false }
    const s = new Set(ids)
    store.setItems(cur => (cur || []).filter(x => !s.has(x.id)))
    store.setCopies(cs => cs.filter(c => !s.has(c.item_id)))
    if (detail && s.has(detail.id)) setDetail(null)
    say(plural(ids.length, 'card') + ' removed.')
    return true
  }
  const markSold = async (ids, f) => {
    const ok = await patchMany(ids, { status: 'sold', sold_price: f.traded ? null : f.price, sold_at: f.date, traded: !!f.traded, trade_value: f.traded ? f.tradeValue : null, hide_showcase: true },
      plural(ids.length, 'card') + (f.traded ? ' marked traded.' : ' marked sold.'))
    if (ok) { await removeCopiesOfItems(ids); const s = new Set(ids); store.setCopies(cs => cs.filter(c => !s.has(c.item_id))) }
  }
  const returnToCollection = (ids) => patchMany(ids, { status: 'have', sold_price: null, sold_at: null, traded: false, trade_value: null, hide_showcase: false }, plural(ids.length, 'card') + ' back in your collection.')
  const duplicate = async (it) => {
    const { id, created_at, collected_at, updated_at, ...rest } = it
    const { data, error } = await insertItems(uid, [{ ...rest, qty: 1, source: null, source_item_id: null, is_new: false }])
    if (error) { say('Couldn’t add a copy — ' + error.message, 'error'); return }
    store.setItems(cur => [...(cur || []), ...data])
    if (data[0]) setDetail({ id: data[0].id, list: [data[0].id] })
  }
  const copyAdj = (it) => {
    const pe = it?.photo_edit || {}
    setClip({ front: pe.front?.adj || null, back: pe.back?.adj || null })
    say('Photo adjustments copied. Select cards, right-click → Paste photo adjustments.')
  }
  const pasteAdj = async (ids, which) => {
    if (!clip) return
    for (const id of ids) {
      const it = byId.get(id); if (!it) continue
      const pe = { ...(it.photo_edit || {}) }
      if (which !== 'backs' && clip.front) pe.front = { ...(pe.front || {}), adj: clip.front }
      if (which !== 'fronts' && (clip.back || clip.front)) pe.back = { ...(pe.back || {}), adj: clip.back || clip.front }
      await patchItem(id, { photo_edit: pe })
    }
    say('Adjustments pasted onto ' + plural(ids.length, 'card') + '.')
  }
  const markReviewed = (ids) => patchMany(ids, { is_new: false })
  const exportCsv = (list, name) => {
    const H = ['Sport', 'Player', 'Year', 'Set', 'Subset / insert', 'Parallel', 'Card #', 'Team', 'Manufacturer', 'Attributes', 'Serial #', 'Print run', 'Grader', 'Grade', 'Cert #', 'Auto grade',
      'Qty', 'Status', 'Collection', 'Price paid', 'Value', 'Currency', 'Date acquired', 'Sold price', 'Sold date', 'Tags', 'Notes', 'Photo', 'Back photo', 'Card HQ set ID']
    const rows = list.map(it => ({ Sport: it.sport, Player: it.player, Year: yearOf(it), Set: it.set_name, 'Subset / insert': it.section, Parallel: it.parallel, 'Card #': numberText(it).slice(1), Team: it.team, Manufacturer: it.manufacturer,
      Attributes: (it.attrs || []).join('; '), 'Serial #': it.serial_no, 'Print run': printRunOf(it), Grader: it.grader, Grade: it.grade, 'Cert #': it.cert_no, 'Auto grade': it.auto_grade,
      Qty: it.qty, Status: it.status, Collection: cName(it.collection_id), 'Price paid': it.price_paid, Value: it.value, Currency: it.currency || prefs.currency || 'USD', 'Date acquired': it.acquired_on,
      'Sold price': it.sold_price, 'Sold date': it.sold_at, Tags: it.tags, Notes: it.notes, Photo: it.image_url, 'Back photo': it.back_url, 'Card HQ set ID': it.set_slug === UNMATCHED ? '' : it.set_slug }))
    download(String(name || 'cards').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '-' + new Date().toISOString().slice(0, 10) + '.csv', toCsv(H, rows))
  }
  const openDetail = (id, list) => setDetail({ id, list: list || [id] })

  // the right-click / ⋯ menu for one or more cards
  const cardMenu = (entry, keysOrIds, extra = {}) => {
    const it = entry.it
    const ids = keysOrIds && keysOrIds.length > 1 ? keysOrIds : [it.id]
    const many = ids.length > 1
    const conts = [{ id: null, name: 'Unsorted' }, ...containers]
    const out = []
    if (!many) out.push({ label: 'Open details', onClick: () => openDetail(it.id, extra.list) })
    if (!many && extra.examine) out.push({ label: 'Examine', onClick: extra.examine })
    if (!many) out.push({ label: 'Edit details', hint: 'E', onClick: () => setEditing(it.id) })
    if (it.status !== 'sold') {
      out.push({ label: 'Move to…', sub: conts.map(c => ({ label: c.name, disabled: !many && it.collection_id === c.id, onClick: () => moveTo(ids, c.id) })) })
      if (containers.length) out.push({ label: 'Display in…', sub: containers.map(c => ({ label: c.name, onClick: () => displayIn(ids, c.id) })) })
    }
    if (entry.copy) out.push({ label: 'Remove display copy', onClick: () => removeCopy(extra.copyIds?.length ? extra.copyIds : [entry.copy.id]) })
    if (it.status === 'sold') out.push({ label: 'Return to collection', onClick: () => returnToCollection(ids) })
    else out.push({ label: 'Mark as sold…', onClick: () => setSelling(ids) })
    if (!many) out.push({ label: 'Copy photo adjustments', hint: 'Ctrl+Shift+C', onClick: () => copyAdj(it) })
    if (clip) out.push({ label: 'Paste photo adjustments', sub: [['fronts', 'Fronts'], ['backs', 'Backs'], ['both', 'Fronts and backs']].map(([k, l]) => ({ label: l, onClick: () => pasteAdj(ids, k) })) })
    if (ids.some(id => byId.get(id)?.is_new)) out.push({ label: 'Mark reviewed', onClick: () => markReviewed(ids) })
    if (!many) out.push({ label: 'Add another copy', onClick: () => duplicate(it) })
    out.push({ label: many ? `Remove ${ids.length} cards` : 'Remove card', danger: true, onClick: () => deleteCards(ids) })
    return out
  }
  const openMenu = (e, items_) => {
    e.preventDefault?.(); e.stopPropagation?.()
    const r = e.currentTarget?.getBoundingClientRect?.()
    const x = e.clientX || (r ? r.right - 8 : 40), y = e.clientY || (r ? r.bottom : 40)
    setMenu({ x, y, items: items_ })
  }
  return {
    store, uid, say, prefs, setPrefs: store.setPrefs, items, byId, containers, cName, indexBySlug, indexSets,
    detail, setDetail, openDetail, editing, setEditing, selling, setSelling, picking, setPicking, menu, setMenu, openMenu, examine, setExamine,
    photoEdit, setPhotoEdit, dragging, setDragging, clip, setClip,
    patchItem, patchMany, moveTo, displayIn, removeCopy, deleteCards, markSold, returnToCollection, duplicate, copyAdj, pasteAdj, markReviewed, cardMenu, exportCsv, caseRoom,
  }
}

// ---------------- money ----------------
export function Money({ v, cur, sign, zero = '—' }) {
  const ctx = useColl()
  const p = ctx?.prefs || {}
  if (p.showValues === false) return null
  if (v == null || isNaN(v)) return <>{zero}</>
  const c = cur || p.currency || 'USD'
  const s = (sign && v > 0 ? '+' : v < 0 ? '−' : '') + (CURRENCY_SIGN[c] || '$') + Math.abs(+v).toLocaleString('en-US', { minimumFractionDigits: Math.abs(v) % 1 && Math.abs(v) < 1000 ? 2 : 0, maximumFractionDigits: Math.abs(v) < 1000 ? 2 : 0 })
  return <span style={p.hideAmounts ? { filter: 'blur(6px)', userSelect: 'none' } : undefined}>{s}</span>
}

// ---------------- menu ----------------
export function Menu() {
  const ctx = useColl()
  const m = ctx.menu
  const [stack, setStack] = useState([])
  const ref = useRef(null)
  useEffect(() => { setStack([]) }, [m])
  useEffect(() => {
    if (!m) return
    const close = (e) => { if (ref.current && ref.current.contains(e.target)) return; ctx.setMenu(null) }
    const key = (e) => { if (e.key === 'Escape') ctx.setMenu(null) }
    setTimeout(() => { document.addEventListener('pointerdown', close); document.addEventListener('contextmenu', close) })
    document.addEventListener('keydown', key)
    window.addEventListener('scroll', () => ctx.setMenu(null), { once: true, capture: true })
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('contextmenu', close); document.removeEventListener('keydown', key) }
  }, [m]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { ref.current?.querySelector('button')?.focus() }, [m, stack])
  if (!m || typeof document === 'undefined') return null
  const list = stack.length ? stack[stack.length - 1] : m.items
  const W = 240, H = Math.min(440, list.length * 36 + 16)
  const x = Math.max(8, Math.min(m.x, window.innerWidth - W - 8)), y = Math.max(8, Math.min(m.y, window.innerHeight - H - 8))
  return createPortal(
    <div ref={ref} role="menu" onContextMenu={(e) => e.preventDefault()} style={{ position: 'fixed', left: x, top: y, width: W, boxSizing: 'border-box', maxHeight: 440, overflowY: 'auto', zIndex: 200, background: '#151A2C', border: '1px solid #2E3D6B', borderRadius: 10, padding: 6, boxShadow: '0 14px 40px #000a' }}>
      {stack.length > 0 && <button role="menuitem" onClick={() => setStack(s => s.slice(0, -1))} style={menuBtn}>‹ Back</button>}
      {list.map((it, i) => it.divider ? <div key={i} style={{ height: 1, background: '#232A3E', margin: '4px 0' }} /> : (
        <button key={i} role="menuitem" disabled={it.disabled} onClick={() => { if (it.sub) setStack(s => [...s, it.sub]); else { ctx.setMenu(null); it.onClick?.() } }}
          style={{ ...menuBtn, color: it.disabled ? '#5C6478' : it.danger ? '#f87171' : '#EDEDEF' }}>
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.label}</span>
          {it.sub ? <span style={{ color: '#8A93A8' }}>›</span> : it.hint ? <span style={{ color: '#8A93A8', fontSize: 11 }}>{it.hint}</span> : null}
        </button>
      ))}
    </div>, document.body)
}
const menuBtn = { ...buttonText, display: 'flex', gap: 8, alignItems: 'center', width: '100%', background: 'none', border: 'none', borderRadius: 7, padding: '8px 10px', fontSize: 13, textAlign: 'left', cursor: 'pointer', color: '#EDEDEF' }

// ---------------- selection (Ctrl/Shift-click, Shift+drag marquee) ----------------
export function useSelection(keys) {
  const [sel, setSel] = useState(() => new Set())
  const anchor = useRef(null)
  const [box, setBox] = useState(null)
  const mq = useRef(null), suppress = useRef(false)
  useEffect(() => { setSel(s => { const k = new Set(keys); const n = new Set([...s].filter(x => k.has(x))); return n.size === s.size ? s : n }) }, [keys.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('[aria-modal="true"]')) { setSel(new Set()); mq.current = null; setBox(null) } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  // returns true when the click was a selection gesture (so the caller doesn't open the card)
  const click = (e, key) => {
    if (suppress.current) { suppress.current = false; return true }
    if (e.metaKey || e.ctrlKey) { setSel(s => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n }); anchor.current = key; return true }
    if (e.shiftKey && anchor.current != null) {
      const a = keys.indexOf(anchor.current), b = keys.indexOf(key)
      if (a >= 0 && b >= 0) { const [lo, hi] = a < b ? [a, b] : [b, a]; setSel(s => new Set([...s, ...keys.slice(lo, hi + 1)])); return true }
    }
    if (e.shiftKey) { setSel(s => new Set([...s, key])); anchor.current = key; return true }
    if (sel.size) { setSel(new Set()); }
    anchor.current = key
    return false
  }
  // Shift + drag on the grid draws a rectangle; right-click or Esc cancels
  const containerProps = (ref) => ({
    onMouseDown: (e) => { if (e.shiftKey) e.preventDefault() },   // no native drag / text selection while drawing a box
    onPointerDown: (e) => {
      if (!e.shiftKey || e.button !== 0) return
      mq.current = { x: e.clientX, y: e.clientY, on: false, base: new Set(sel), root: e.currentTarget }
      const move = (ev) => {
        const m = mq.current; if (!m) return
        if (!m.on && Math.hypot(ev.clientX - m.x, ev.clientY - m.y) < 6) return
        m.on = true; ev.preventDefault()
        const r = { left: Math.min(m.x, ev.clientX), top: Math.min(m.y, ev.clientY), right: Math.max(m.x, ev.clientX), bottom: Math.max(m.y, ev.clientY) }
        setBox(r)
        const hit = new Set(m.base)
        for (const el of (m.root || ref.current)?.querySelectorAll('[data-sel-key]') || []) {
          const b = el.getBoundingClientRect()
          if (b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom) hit.add(el.getAttribute('data-sel-key'))
        }
        setSel(hit)
      }
      const up = () => {
        if (mq.current?.on) suppress.current = true
        setTimeout(() => { suppress.current = false }, 50)
        mq.current = null; setBox(null)
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      }
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
    },
    onContextMenu: (e) => { if (mq.current?.on) { e.preventDefault(); setSel(mq.current.base); mq.current = null; setBox(null) } },
    style: box ? { userSelect: 'none' } : undefined,
  })
  const marquee = box && typeof document !== 'undefined' ? createPortal(<div style={{ position: 'fixed', left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top, border: '1px solid ' + ACCENT_TEXT, background: '#3B6EF522', zIndex: 150, pointerEvents: 'none' }} />, document.body) : null
  return { sel, setSel, click, containerProps, marquee }
}

// ---------------- card tile ----------------
const SIZES = { S: 108, M: 158, L: 230 }
export function CardTile({ entry, size = 'M', selected, onOpen, onSelectClick, onMenu, draggable = true, dragIds, showName = true, style }) {
  const ctx = useColl()
  const it = entry.it
  const longPress = useRef(null)
  const w = SIZES[size] || size
  const landscape = it.photo_edit?.front?.landscape || it.export_crop?.front?.landscape
  const p = ctx.prefs
  const stick = it.status === 'sale' && it.ask_price != null
  return (
    <div data-sel-key={entry.key} role="button" tabIndex={0} aria-label={nameOf(it) + (subOf(it) ? ', ' + subOf(it) : '')} aria-pressed={selected || undefined}
      draggable={draggable}
      onDragStart={(e) => {
        const ids = dragIds && dragIds.length ? dragIds : [it.id]
        e.dataTransfer.setData('application/x-cardhq', JSON.stringify({ ids, copyIds: entry.copy ? [entry.copy.id] : [] }))
        e.dataTransfer.effectAllowed = 'move'
        ctx.setDragging({ ids })
      }}
      onDragEnd={() => ctx.setDragging(null)}
      onClick={(e) => { if (!onSelectClick?.(e)) onOpen?.() }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen?.() } }}
      onContextMenu={(e) => onMenu?.(e)}
      onTouchStart={(e) => { const t = e.touches[0]; longPress.current = setTimeout(() => onMenu?.({ clientX: t.clientX, clientY: t.clientY, preventDefault() {}, stopPropagation() {} }), 550) }}
      onTouchEnd={() => clearTimeout(longPress.current)} onTouchMove={() => clearTimeout(longPress.current)}
      className="hq-ctile"
      style={{ position: 'relative', width: '100%', maxWidth: w * (landscape ? 1.4 : 1), cursor: 'pointer', outline: selected ? '2px solid ' + ACCENT_TEXT : 'none', outlineOffset: 3, borderRadius: 8, ...style }}>
      <div style={{ position: 'relative', aspectRatio: landscape ? '3.5 / 2.5' : '2.5 / 3.5', borderRadius: 7, overflow: 'hidden', background: '#151A2C', border: '1px solid #232A3E' }}>
        {it.image_url ? <CardImage it={it} maxSide={w * 2.2} style={{ width: '100%', height: '100%' }} imgStyle={{ objectFit: 'cover' }} />
          : <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 8, textAlign: 'center', background: 'repeating-linear-gradient(135deg, #151A2C 0 10px, #171D31 10px 20px)' }}>
              <span style={{ color: '#D4D4D8', fontSize: size === 'S' ? 11 : 13, fontWeight: 700, lineHeight: 1.25 }}>{nameOf(it)}</span>
              {size !== 'S' && <span style={{ color: '#8A93A8', fontSize: 11, marginTop: 4, lineHeight: 1.3 }}>{[yearOf(it), setOnly(it)].filter(Boolean).join(' ')}</span>}
            </div>}
        {landscape && it.image_url && showName && p.horizontalName === 'middle' && <span style={{ position: 'absolute', left: 0, right: 0, top: '50%', transform: 'translateY(-50%)', textAlign: 'center', background: '#000a', color: '#fff', fontSize: 11, fontWeight: 700, padding: '3px 6px' }}>{nameOf(it)}</span>}
        <div style={{ position: 'absolute', top: 5, left: 5, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {it.is_new && <span style={badge('#3B6EF5')}>New</span>}
          {entry.copy && <span title="Display copy — the card itself lives elsewhere" style={badge('#334155')}>⚲ copy</span>}
          {it.check_crop && <span title="The automatic crop wasn’t sure — check it" style={badge('#b45309')}>Check crop</span>}
          {it.status === 'sold' && <span style={badge('#7f1d1d')}>{it.traded ? 'Traded' : 'Sold'}</span>}
        </div>
        {stick && p.showValues !== false && <span style={{ position: 'absolute', right: 5, bottom: 5, background: STICKERS[it.sticker] || STICKERS.green, color: '#fff', fontWeight: 800, fontSize: 11, padding: '3px 7px', borderRadius: 999, boxShadow: '0 2px 6px #0008', transform: 'rotate(-6deg)' }}><Money v={it.ask_price} cur={it.ask_currency || 'USD'} /></span>}
        {onMenu && <button aria-label="Card options" className="hq-ctile-more" onClick={(e) => { e.stopPropagation(); onMenu(e) }} style={{ position: 'absolute', top: 4, right: 4, width: 28, height: 28, borderRadius: 8, border: 'none', background: '#000b', color: '#fff', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>⋯</button>}
      </div>
      {showName && (size !== 'S' || !it.image_url) && it.image_url && (!landscape || p.horizontalName !== 'middle') && (
        <div style={{ padding: '5px 2px 0', minWidth: 0 }}>
          <span style={{ display: 'block', color: '#EDEDEF', fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameOf(it)}</span>
          <span style={{ display: 'block', color: '#8A93A8', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subOf(it) || ' '}</span>
        </div>
      )}
    </div>
  )
}
const badge = (bg) => ({ background: bg, color: '#fff', fontSize: 10, fontWeight: 800, letterSpacing: '0.04em', padding: '2px 6px', borderRadius: 5, textTransform: 'uppercase' })

// a grid of tiles with selection, menus and drag (All Cards, Folder, Storage box…)
export function CardGrid({ entries, size = 'M', list, onExamine, empty, cid }) {
  const ctx = useColl()
  const ref = useRef(null)
  const keys = useMemo(() => entries.map(e => e.key), [entries])
  const s = useSelection(keys)
  const [limit, setLimit] = useState(240)
  useEffect(() => { setLimit(240) }, [entries.length])
  const ids = (e) => s.sel.has(e.key) && s.sel.size > 1 ? entries.filter(x => s.sel.has(x.key)).map(x => x.it.id) : [e.it.id]
  const copyIds = (e) => s.sel.has(e.key) && s.sel.size > 1 ? entries.filter(x => s.sel.has(x.key) && x.copy).map(x => x.copy.id) : e.copy ? [e.copy.id] : []
  const openList = entries.map(e => e.it.id)
  if (!entries.length) return empty || null
  return (
    <div>
      {s.sel.size > 0 && <SelectionBar entries={entries.filter(e => s.sel.has(e.key))} onClear={() => s.setSel(new Set())} cid={cid} />}
      <div ref={ref} {...s.containerProps(ref)} style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${Math.round(SIZES[size] * 0.82)}px, 1fr))`, gap: size === 'S' ? 8 : 14, alignItems: 'start', ...s.containerProps(ref).style }}>
        {entries.slice(0, limit).map((e, i) => (
          <CardTile key={e.key} entry={e} size={size} selected={s.sel.has(e.key)} dragIds={ids(e)}
            onSelectClick={(ev) => s.click(ev, e.key)}
            onOpen={() => ctx.openDetail(e.it.id, list || openList)}
            onMenu={(ev) => ctx.openMenu(ev, ctx.cardMenu(e, ids(e), { list: list || openList, copyIds: copyIds(e), examine: onExamine ? () => onExamine(i) : () => ctx.setExamine({ list: entries, i }) }))} />
        ))}
      </div>
      {entries.length > limit && <button style={{ ...btnGhost, display: 'block', margin: '16px auto 0' }} onClick={() => setLimit(l => l + 240)}>Show more ({(entries.length - limit).toLocaleString()} left)</button>}
      {s.marquee}
      <p style={{ ...muted, fontSize: 12, margin: '12px 0 0' }}>Ctrl/⌘-click or Shift-click to select several · Shift + drag to draw a box · drag cards onto a container · right-click for options</p>
    </div>
  )
}

function SelectionBar({ entries, onClear, cid }) {
  const ctx = useColl()
  const ids = entries.map(e => e.it.id)
  const copies = entries.filter(e => e.copy).map(e => e.copy.id)
  const sold = entries.every(e => e.it.status === 'sold')
  return (
    <div role="toolbar" aria-label="Selected cards" style={{ ...card, background: '#151A2C', borderColor: '#2E3D6B', boxShadow: '0 12px 40px #000c', padding: '10px 14px', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 16, zIndex: 70, width: 'max-content', maxWidth: 'calc(100vw - 24px)', boxSizing: 'border-box' }}>
      <span style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{entries.length} selected</span>
      {!sold && <button style={btnSmall} onClick={() => ctx.setPicking({ mode: 'move', ids })}>Move to…</button>}
      {!sold && ctx.containers.length > 0 && <button style={btnSmall} onClick={() => ctx.setPicking({ mode: 'display', ids })}>Display in…</button>}
      {copies.length > 0 && <button style={btnSmall} onClick={() => { ctx.removeCopy(copies); onClear() }}>Remove {plural(copies.length, 'display copy')}</button>}
      {sold ? <button style={btnSmall} onClick={() => { ctx.returnToCollection(ids); onClear() }}>Return to collection</button> : <button style={btnSmall} onClick={() => ctx.setSelling(ids)}>Mark as sold…</button>}
      {ctx.clip && <button style={btnSmall} onClick={() => ctx.pasteAdj(ids, 'both')}>Paste photo adjustments</button>}
      {entries.some(e => e.it.is_new) && <button style={btnSmall} onClick={() => ctx.markReviewed(ids)}>Mark reviewed</button>}
      <button style={btnSmall} onClick={() => ctx.exportCsv(entries.map(e => e.it), 'selected-cards')}>Export CSV</button>
      <button style={{ ...btnSmall, color: '#f87171' }} onClick={async () => { if (await ctx.deleteCards(ids)) onClear() }}>Remove</button>
      <button style={btnSmall} onClick={onClear}>Clear</button>
    </div>
  )
}

// ---------------- All Cards ----------------
export function AllCards({ query, setQuery, preset, clearPreset, searchRef }) {
  const ctx = useColl()
  const p = ctx.prefs
  const [tab, setTab] = useState('all')
  const [sort, setSort] = useState(p.sort || 'added')
  const [dir, setDir] = useState(p.sortDir || 'desc')
  useEffect(() => { if (p.sort) setSort(p.sort); if (p.sortDir) setDir(p.sortDir) }, [p.sort, p.sortDir])
  const size = p.cardSize || 'M'
  const all = ctx.items
  const counts = { all: all.filter(it => it.status !== 'sold').length, unsorted: all.filter(it => it.status !== 'sold' && it.collection_id == null).length, sold: all.filter(it => it.status === 'sold').length }
  const newCount = all.filter(it => it.is_new).length
  const extra = (it) => ctx.cName(it.collection_id)
  const shown = useMemo(() => {
    let l = all.filter(it => tab === 'sold' ? it.status === 'sold' : it.status !== 'sold' && (tab === 'all' || it.collection_id == null))
    if (preset?.tag) l = l.filter(it => (it.tags || []).some(t => t.toLowerCase() === preset.tag.toLowerCase()))
    if (preset?.noValue) l = l.filter(it => it.value == null)
    if (preset?.noPaid) l = l.filter(it => it.price_paid == null)
    if (preset?.isNew) l = l.filter(it => it.is_new)
    if (preset?.unmatched) l = l.filter(it => it.set_slug === UNMATCHED)
    if (preset?.player) l = l.filter(it => it.player === preset.player)
    if (preset?.status) l = l.filter(it => it.status === preset.status)
    if (preset?.collection) l = l.filter(it => preset.collection === 'none' ? it.collection_id == null : String(it.collection_id) === preset.collection)
    l = searchItems(l, query, extra)
    return sortItems(l, sort, dir)
  }, [all, tab, query, sort, dir, preset]) // eslint-disable-line react-hooks/exhaustive-deps
  const entries = useMemo(() => shown.map(it => ({ key: 'i' + it.id, it })), [shown])
  const presetLabel = preset && (preset.tag ? 'Tag: ' + preset.tag : preset.noValue ? 'No value' : preset.noPaid ? 'No price paid' : preset.isNew ? 'New cards' : preset.unmatched ? 'Not matched to a checklist' : preset.player ? preset.player : preset.status ? 'Status: ' + preset.status : preset.collection ? ctx.cName(preset.collection === 'none' ? null : +preset.collection) : '')
  return (
    <div>
      <div role="tablist" aria-label="Cards" style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {[['all', 'All'], ['unsorted', 'Unsorted'], ['sold', 'Sold']].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} style={{ ...btnSmall, padding: '6px 12px', fontSize: 13, background: tab === k ? ACCENT : 'transparent', color: tab === k ? '#fff' : '#A1A1AA', borderColor: tab === k ? ACCENT : '#232A3E' }}>
            {l} <span style={{ opacity: 0.75 }}>{counts[k].toLocaleString()}</span>
          </button>
        ))}
      </div>
      {newCount > 0 && !preset?.isNew && (
        <Notice>{plural(newCount, 'new card')} to review. <button style={{ ...btnSmall, marginLeft: 6 }} onClick={() => setQuery('', { isNew: true })}>Review</button></Notice>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <input ref={searchRef} aria-label="Filter your cards" placeholder='Filter — try "auto /25"' value={query} onChange={(e) => setQuery(e.target.value)} style={{ ...input, width: 'min(340px, 100%)', padding: '8px 12px' }} />
        <Select label="Sort" ariaLabel="Sort by" value={sort} onChange={setSort} width={220} options={SORTS} />
        <button aria-label={dir === 'asc' ? 'Ascending — flip' : 'Descending — flip'} title="Flip direction" style={{ ...btnSmall, padding: '8px 10px', fontSize: 14 }} onClick={() => setDir(d => d === 'asc' ? 'desc' : 'asc')}>{dir === 'asc' ? '↑' : '↓'}</button>
        {(sort !== (p.sort || 'added') || dir !== (p.sortDir || 'desc')) && <button style={btnSmall} onClick={() => { ctx.setPrefs({ sort, sortDir: dir }); ctx.say('Saved as your default sort.') }}>Save as default</button>}
        <span style={{ flex: 1 }} />
        <div role="group" aria-label="Card size" style={{ display: 'inline-flex', border: '1px solid #232A3E', borderRadius: 8, overflow: 'hidden' }}>
          {['S', 'M', 'L'].map(k => <button key={k} aria-pressed={size === k} onClick={() => ctx.setPrefs({ cardSize: k })} style={{ ...buttonText, background: size === k ? ACCENT : 'transparent', color: size === k ? '#fff' : '#A1A1AA', border: 'none', padding: '6px 11px', cursor: 'pointer', fontSize: 12 }}>{k}</button>)}
        </div>
      </div>
      {presetLabel && <p style={{ margin: '0 0 10px' }}><span style={{ ...btnSmall, display: 'inline-flex', gap: 8, alignItems: 'center', color: ACCENT_TEXT, borderColor: '#2E3D6B' }}>{presetLabel}<button aria-label="Clear filter" onClick={clearPreset} style={{ background: 'none', border: 'none', color: '#8A93A8', cursor: 'pointer', padding: 0, fontSize: 14 }}>×</button></span></p>}
      <p style={{ ...muted, margin: '0 0 10px' }}>{plural(shown.length, 'card')}{shown.length ? <> · <Money v={shown.reduce((s, it) => s + (it.value != null ? +it.value * (it.qty || 1) : 0), 0)} /></> : null}</p>
      <CardGrid entries={entries} size={size} empty={<div style={{ ...card, padding: 24, color: '#A1A1AA', fontSize: 14 }}>{all.length ? 'Nothing matches. Clear the filter or try fewer words.' : 'No cards yet. Upload photos, import from TCDB or a spreadsheet, or check cards off on any set page.'}</div>} />
    </div>
  )
}

// ---------------- Move to / Display in picker ----------------
export function PickContainer() {
  const ctx = useColl()
  const pk = ctx.picking
  if (!pk) return null
  const opts = [...(pk.mode === 'move' ? [{ id: null, name: 'Unsorted', kind: 'pile' }] : []), ...ctx.containers]
  return (
    <Modal open onClose={() => ctx.setPicking(null)} labelText={pk.mode === 'move' ? 'Move to' : 'Display in'} width={420}>
      <h3 style={{ ...title(20), margin: '0 40px 6px 0', color: '#fff' }}>{pk.mode === 'move' ? 'Move to…' : 'Display in…'}</h3>
      <p style={{ ...muted, margin: '0 0 12px' }}>{pk.mode === 'move' ? plural(pk.ids.length, 'card') + ' — a card lives in one place.' : 'A display copy shows the card there too, without moving it. Edit either and the card changes.'}</p>
      <div style={{ display: 'grid', gap: 6, maxHeight: '55vh', overflowY: 'auto' }}>
        {opts.map(c => <button key={String(c.id)} onClick={() => { ctx.setPicking(null); pk.mode === 'move' ? ctx.moveTo(pk.ids, c.id) : ctx.displayIn(pk.ids, c.id) }} style={{ ...btnGhost, textAlign: 'left', color: '#EDEDEF' }}>{c.name} <span style={muted}>· {KINDS[c.kind]?.name || 'Folder'}</span></button>)}
        {!opts.length && <p style={muted}>Make a container in the Room first.</p>}
      </div>
    </Modal>
  )
}

// ---------------- Mark as sold ----------------
export function SoldDialog() {
  const ctx = useColl()
  const ids = ctx.selling
  const [f, setF] = useState({ price: '', date: new Date().toISOString().slice(0, 10), traded: false, tradeValue: '' })
  useEffect(() => { setF({ price: '', date: new Date().toISOString().slice(0, 10), traded: false, tradeValue: '' }) }, [ids])
  if (!ids) return null
  const n = (v) => { const x = parseFloat(String(v).replace(/[^0-9.]/g, '')); return isNaN(x) ? null : Math.round(x * 100) / 100 }
  return (
    <Modal open onClose={() => ctx.setSelling(null)} labelText="Mark as sold" width={440}>
      <h3 style={{ ...title(20), margin: '0 40px 12px 0', color: '#fff' }}>Mark {ids.length > 1 ? ids.length + ' cards' : 'card'} as sold</h3>
      <Toggle checked={f.traded} onChange={(v) => setF(x => ({ ...x, traded: v }))} hint="Traded away instead of sold for money.">Traded</Toggle>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
        {f.traded
          ? <div><label style={label} htmlFor="sd-tv">Trade value{ids.length > 1 ? ' (each)' : ''}</label><input id="sd-tv" style={input} inputMode="decimal" value={f.tradeValue} onChange={(e) => setF(x => ({ ...x, tradeValue: e.target.value }))} /></div>
          : <div><label style={label} htmlFor="sd-p">Amount received after fees{ids.length > 1 ? ' (each)' : ''}</label><input id="sd-p" style={input} inputMode="decimal" value={f.price} onChange={(e) => setF(x => ({ ...x, price: e.target.value }))} autoFocus /></div>}
        <div><label style={label} htmlFor="sd-d">Date</label><input id="sd-d" type="date" style={input} value={f.date} onChange={(e) => setF(x => ({ ...x, date: e.target.value }))} /></div>
      </div>
      <p style={{ ...muted, fontSize: 12, margin: '12px 0 0' }}>The card leaves its container and showcase and moves to All Cards → Sold. Stats adds the profit. “Return to collection” puts it back.</p>
      <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
        <button style={btnAccent} onClick={() => { ctx.markSold(ids, { price: n(f.price), date: f.date || null, traded: f.traded, tradeValue: n(f.tradeValue) }); ctx.setSelling(null) }}>{f.traded ? 'Mark traded' : 'Mark sold'}</button>
        <button style={btnGhost} onClick={() => ctx.setSelling(null)}>Cancel</button>
      </div>
    </Modal>
  )
}

// ---------------- card detail panel ----------------
export function DetailPanel() {
  const ctx = useColl()
  const d = ctx.detail
  const it = d && ctx.byId.get(d.id)
  const [side, setSide] = useState('front')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState([0, 0])
  const [busy, setBusy] = useState('')
  const backRef = useRef(null), panRef = useRef(null), boxRef = useRef(null)
  const [canAi, setCanAi] = useState(false)
  useEffect(() => { autofillEnabled().then(setCanAi) }, [])
  useEffect(() => { setSide('front'); setZoom(1); setPan([0, 0]) }, [d?.id])
  const idx = d ? d.list.indexOf(d.id) : -1
  const step = (k) => { if (!d) return; const j = idx + k; if (j >= 0 && j < d.list.length) ctx.setDetail({ ...d, id: d.list[j] }) }
  useEffect(() => {
    if (!it) return
    const onKey = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || document.querySelectorAll('[aria-modal="true"]').length > 1 || ctx.editing || ctx.photoEdit) return
      if (e.key === 'Escape') ctx.setDetail(null)
      else if (e.key === 'e' || e.key === 'E') { e.preventDefault(); ctx.setEditing(it.id) }
      else if (e.key === 'c' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); ctx.setPhotoEdit({ id: it.id, side, mode: 'crop' }) }
      else if ((e.key === 'C' || e.key === 'c') && e.shiftKey && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ctx.copyAdj(it) }
      else if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowLeft') step(-1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }) // eslint-disable-line react-hooks/exhaustive-deps
  if (!it) return null
  const url = sideUrl(it, side)
  const rot = (k) => { const pe = { ...(it.photo_edit || {}) }; const e = { ...(pe[side] || {}) }; e.rot = (((e.rot || 0) + k) % 360 + 360) % 360; pe[side] = e; ctx.patchItem(it.id, { photo_edit: pe }) }
  const sug = it.ai_suggest
  const isSale = it.status === 'sale'
  const container = ctx.containers.find(c => c.id === it.collection_id)
  const copiesIn = (ctx.store.copies || []).filter(c => c.item_id === it.id).map(c => ctx.cName(c.collection_id))
  const runAi = async () => {
    setBusy('Reading the card…')
    const r = await autofillItem(it, { indexSets: ctx.indexSets, prefs: ctx.prefs.autofillPrefs })
    setBusy('')
    if (r.error) { ctx.say(r.error, 'error'); return }
    ctx.patchItem(it.id, { ai_suggest: r })
  }
  const accept = () => ctx.patchItem(it.id, { ...applySuggestion(it, sug), ai_suggest: null, is_new: false })
  return (
    <div role="dialog" aria-modal="true" aria-label={'Card: ' + nameOf(it)} style={{ position: 'fixed', inset: 0, zIndex: 80, display: 'flex', justifyContent: 'flex-end' }}>
      <div onClick={() => ctx.setDetail(null)} style={{ position: 'absolute', inset: 0, background: '#0008' }} />
      <div style={{ position: 'relative', width: 'min(560px, 100vw)', height: '100%', overflowY: 'auto', background: '#0F1320', borderLeft: '1px solid #232A3E', padding: '16px 18px 90px', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
          <button aria-label="Previous card" disabled={idx <= 0} onClick={() => step(-1)} style={btnSmall}>‹</button>
          <button aria-label="Next card" disabled={idx < 0 || idx >= d.list.length - 1} onClick={() => step(1)} style={btnSmall}>›</button>
          {d.list.length > 1 && <span style={{ ...muted, fontSize: 12 }}>{idx + 1} of {d.list.length}</span>}
          <span style={{ flex: 1 }} />
          <button aria-label="Card options" style={btnSmall} onClick={(e) => ctx.openMenu(e, ctx.cardMenu({ it }, [it.id], { list: d.list }))}>⋯</button>
          <button aria-label="Close" onClick={() => ctx.setDetail(null)} style={{ ...btnSmall, fontSize: 16, padding: '3px 10px' }}>×</button>
        </div>
        {it.is_new && <Notice>New card — check the details, then <button style={{ ...btnSmall, marginLeft: 4 }} onClick={() => ctx.markReviewed([it.id])}>Mark reviewed</button></Notice>}
        {/* photo */}
        <div ref={boxRef} onWheel={(e) => { if (!url) return; e.preventDefault?.(); setZoom(z => Math.max(1, Math.min(4, z * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))) }}
          onPointerDown={(e) => { if (zoom <= 1) return; panRef.current = { x: e.clientX, y: e.clientY, p: pan }; e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={(e) => { const r = panRef.current; if (r) setPan([r.p[0] + e.clientX - r.x, r.p[1] + e.clientY - r.y]) }}
          onPointerUp={() => { panRef.current = null }}
          style={{ position: 'relative', height: 'min(56vh, 520px)', background: 'radial-gradient(ellipse at center, #1c2238, #0B0E17)', borderRadius: 12, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: zoom > 1 ? 'grab' : 'default', touchAction: zoom > 1 ? 'none' : 'auto' }}>
          {url ? <div style={{ transform: `translate(${pan[0]}px, ${pan[1]}px) scale(${zoom})`, transition: panRef.current ? 'none' : 'transform .15s', height: '92%', display: 'flex', alignItems: 'center' }}>
            <CardImage it={it} side={side} maxSide={1400} style={{ height: '100%', maxWidth: 'calc(min(560px, 100vw) - 60px)' }} imgStyle={{ objectFit: 'contain', boxShadow: '0 10px 30px #000a' }} contain />
          </div> : <div style={{ textAlign: 'center', padding: 20 }}>
            <p style={{ color: '#A1A1AA', margin: '0 0 10px' }}>{side === 'back' ? 'No back photo yet.' : 'No photo yet.'}</p>
            <button style={btnGhost} onClick={() => backRef.current?.click()}>{side === 'back' ? 'Add back photo' : 'Add photo'}</button>
          </div>}
          {url && <div style={{ position: 'absolute', bottom: 8, left: 8, display: 'flex', gap: 4, alignItems: 'center', background: '#000a', borderRadius: 8, padding: 3 }}>
            <button aria-label="Zoom out" style={zbtn} onClick={() => setZoom(z => Math.max(1, z / 1.25))}>−</button>
            <span style={{ color: '#fff', fontSize: 11, minWidth: 38, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
            <button aria-label="Zoom in" style={zbtn} onClick={() => setZoom(z => Math.min(4, z * 1.25))}>+</button>
            {zoom !== 1 && <button style={{ ...zbtn, width: 'auto', padding: '0 8px', fontSize: 11 }} onClick={() => { setZoom(1); setPan([0, 0]) }}>Reset</button>}
          </div>}
          {(it.back_url || side === 'back') && <div style={{ position: 'absolute', bottom: 8, right: 8, display: 'flex', background: '#000a', borderRadius: 8, padding: 3 }}>
            {['front', 'back'].map((s, i) => <button key={s} aria-pressed={side === s} aria-label={s === 'front' ? 'Front' : 'Back'} onClick={() => { setSide(s); setZoom(1); setPan([0, 0]) }} style={{ ...zbtn, background: side === s ? ACCENT : 'transparent' }}>{i + 1}</button>)}
          </div>}
        </div>
        <input ref={backRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={async (e) => {
          const file = e.target.files?.[0]; e.target.value = ''; if (!file) return
          setBusy('Uploading…'); const { url: u, error } = await uploadCardImage(ctx.uid, await (await import('../lib/photo-render')).shrinkFile(file)); setBusy('')
          if (error) ctx.say('Couldn’t upload — ' + error.message, 'error'); else ctx.patchItem(it.id, side === 'back' ? { back_url: u } : { image_url: u })
        }} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0 4px' }}>
          {!it.back_url && it.image_url && <button style={btnSmall} onClick={() => { setSide('back'); backRef.current?.click() }}>Add back photo</button>}
          {url && <button style={btnSmall} aria-label="Rotate left" onClick={() => rot(-90)}>⟲</button>}
          {url && <button style={btnSmall} aria-label="Rotate right" onClick={() => rot(90)}>⟳</button>}
          {url && <button style={btnSmall} onClick={() => ctx.setPhotoEdit({ id: it.id, side, mode: 'edit' })}>Edit photo</button>}
          {url && <button style={btnSmall} title="C" onClick={() => ctx.setPhotoEdit({ id: it.id, side, mode: 'crop' })}>Export crop</button>}
          {url && <button style={btnSmall} onClick={async () => { const b = await exportCropBlob(url, sideEdit(it, side), sideCrop(it, side)).catch(() => null); if (!b) { ctx.say('Couldn’t make the file — that photo can’t be read here.', 'error'); return } const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = (nameOf(it) + ' ' + side).replace(/[^\w\- ]+/g, '') + '.jpg'; a.click() }}>Download</button>}
          {it.image_url && canAi && <button style={btnSmall} disabled={!!busy} onClick={runAi}>✦ AI Autofill</button>}
        </div>
        {it.check_crop && <p style={{ ...muted, color: '#facc15', margin: '6px 0' }}>The automatic crop wasn’t sure about this one. <button style={btnSmall} onClick={() => ctx.setPhotoEdit({ id: it.id, side: 'front', mode: 'crop' })}>Check crop</button> <button style={btnSmall} onClick={() => ctx.patchItem(it.id, { check_crop: false })}>It’s fine</button></p>}
        {busy && <p role="status" style={{ ...muted, margin: '6px 0' }}>{busy}</p>}

        <h2 style={{ ...title(22), color: '#fff', margin: '14px 0 2px' }}>{nameOf(it)}</h2>
        <p style={{ ...muted, margin: '0 0 10px' }}>{subOf(it) || 'No details yet — Edit details (E) or AI Autofill.'}</p>
        {(it.attrs || []).length > 0 && <p style={{ margin: '0 0 10px', display: 'flex', gap: 5, flexWrap: 'wrap' }}>{it.attrs.map(a => <span key={a} style={{ ...badge('#1e293b'), color: ACCENT_TEXT }}>{a}</span>)}</p>}

        {sug && <Suggested it={it} sug={sug} onAccept={accept} onEdit={() => ctx.setEditing(it.id)} onReject={() => ctx.patchItem(it.id, { ai_suggest: null })} />}

        <div style={{ ...card, padding: '12px 14px', margin: '12px 0', display: 'grid', gap: 10 }}>
          {it.status !== 'sold' && <Toggle checked={isSale} onChange={(v) => ctx.patchItem(it.id, { status: v ? 'sale' : 'have' })}>For sale</Toggle>}
          {isSale && <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input aria-label="Asking price" inputMode="decimal" placeholder="Asking price" defaultValue={it.ask_price ?? ''} key={'ap' + it.id} onBlur={(e) => { const v = parseFloat(e.target.value.replace(/[^0-9.]/g, '')); ctx.patchItem(it.id, { ask_price: isNaN(v) ? null : v }) }} style={{ ...input, width: 130, padding: '7px 10px' }} />
            <div role="group" aria-label="Currency" style={{ display: 'inline-flex', border: '1px solid #232A3E', borderRadius: 8, overflow: 'hidden' }}>
              {['USD', 'CAD'].map(c => <button key={c} aria-pressed={(it.ask_currency || 'USD') === c} onClick={() => ctx.patchItem(it.id, { ask_currency: c })} style={{ ...buttonText, background: (it.ask_currency || 'USD') === c ? ACCENT : 'transparent', color: '#fff', border: 'none', padding: '6px 10px', cursor: 'pointer', fontSize: 12 }}>{CURRENCY_SIGN[c]}</button>)}
            </div>
            <span style={{ ...muted, fontSize: 12 }}>Sticker</span>
            {Object.entries(STICKERS).map(([k, c]) => <button key={k} aria-label={k + ' sticker'} aria-pressed={(it.sticker || 'green') === k} onClick={() => ctx.patchItem(it.id, { sticker: k })} style={{ width: 22, height: 22, borderRadius: 999, background: c, border: (it.sticker || 'green') === k ? '2px solid #fff' : '2px solid transparent', cursor: 'pointer' }} />)}
          </div>}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <span style={{ color: '#EDEDEF', fontSize: 14, fontWeight: 600, flex: 1 }}>Copies</span>
            <button aria-label="One fewer copy" style={btnSmall} disabled={(it.qty || 1) <= 1} onClick={() => ctx.patchItem(it.id, { qty: Math.max(1, (it.qty || 1) - 1) })}>−</button>
            <span style={{ color: '#fff', minWidth: 20, textAlign: 'center' }}>{it.qty || 1}</span>
            <button aria-label="One more copy" style={btnSmall} onClick={() => ctx.patchItem(it.id, { qty: Math.min(9999, (it.qty || 1) + 1) })}>+</button>
          </div>
          <Toggle checked={it.hide_showcase} onChange={(v) => ctx.patchItem(it.id, { hide_showcase: v })} hint="Keeps it out of showcases and posts.">Hide from showcase</Toggle>
        </div>

        <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 14px', margin: '0 0 12px', fontSize: 13 }}>
          {[
            ['Location', it.status === 'sold' ? 'Sold' : <>{container?.name || 'Unsorted'} <button style={{ ...btnSmall, padding: '1px 8px', marginLeft: 4 }} onClick={() => ctx.setPicking({ mode: 'move', ids: [it.id] })}>Move</button></>],
            copiesIn.length ? ['On display in', copiesIn.join(', ')] : null,
            ['Added', new Date(it.collected_at || it.created_at || Date.now()).toLocaleDateString()],
            ['Checklist', it.set_slug === UNMATCHED ? 'Not linked — Edit details to link it' : it.set_name],
            it.price_paid != null ? ['Paid', <Money key="p" v={it.price_paid} cur={it.currency} />] : null,
            it.value != null ? ['Value', <Money key="v" v={it.value} cur={it.currency} />] : null,
            it.acquired_on ? ['Purchased', it.acquired_on] : null,
            it.cert_no ? ['Cert #', it.cert_no] : null,
            (it.tags || []).length ? ['Tags', it.tags.join(', ')] : null,
            it.notes ? ['Notes', it.notes] : null,
            it.status === 'sold' ? [it.traded ? 'Traded' : 'Sold', <>{it.traded ? <Money v={it.trade_value} /> : <Money v={it.sold_price} />}{it.sold_at ? ' · ' + it.sold_at : ''} <button style={{ ...btnSmall, padding: '1px 8px', marginLeft: 4 }} onClick={() => ctx.returnToCollection([it.id])}>Return to collection</button></>] : null,
          ].filter(Boolean).map(([k, v]) => <Fragment key={k}><dt style={{ color: '#8A93A8' }}>{k}</dt><dd style={{ margin: 0, color: '#D4D4D8', whiteSpace: 'pre-wrap' }}>{v}</dd></Fragment>)}
        </dl>
        <CompsLinks it={it} />
        <div style={{ position: 'fixed', bottom: 0, right: 0, width: 'min(560px, 100vw)', boxSizing: 'border-box', padding: '12px 18px', background: '#0F1320', borderTop: '1px solid #232A3E', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button style={btnAccent} onClick={() => ctx.setEditing(it.id)}>Edit details <span style={{ opacity: 0.6, fontSize: 11 }}>E</span></button>
          {it.status !== 'sold' && <button style={btnGhost} onClick={() => ctx.setPicking({ mode: 'move', ids: [it.id] })}>Move to…</button>}
          <span style={{ flex: 1 }} />
          <button style={{ ...btnGhost, color: '#f87171' }} onClick={() => ctx.deleteCards([it.id])}>Remove card</button>
        </div>
      </div>
    </div>
  )
}
const zbtn = { width: 28, height: 26, border: 'none', borderRadius: 6, background: 'transparent', color: '#fff', cursor: 'pointer', fontSize: 14 }

const SUG_FIELDS = [['player', 'Player'], ['year', 'Year'], ['set_name', 'Set'], ['section', 'Subset'], ['parallel', 'Parallel'], ['card_n', 'Card #'], ['team', 'Team'], ['sport', 'Sport / game'], ['manufacturer', 'Manufacturer'], ['serial_no', 'Serial #'], ['grader', 'Grader'], ['grade', 'Grade'], ['cert_no', 'Cert #'], ['variant', 'Variant'], ['rarity', 'Rarity'], ['language', 'Language']]
export function applySuggestion(it, sug) {
  const f = sug?.fields || {}, out = {}
  for (const [k] of SUG_FIELDS) if (f[k] != null && f[k] !== '') out[k] = String(f[k])
  if (f.print_run) out.print_run = +f.print_run || null
  if (Array.isArray(f.attrs) && f.attrs.length) out.attrs = [...new Set([...(it.attrs || []), ...f.attrs.filter(a => ATTRS.includes(a))])]
  if (f.autographed || (out.attrs || []).includes('Autograph')) out.autographed = true
  if (sug?.link) Object.assign(out, { set_slug: sug.link.set_slug, set_name: sug.link.set_name, section: sug.link.section, card_n: collectionCardN({ n: sug.link.card_n, p: sug.link.player }), player: sug.link.player, team: sug.link.team || out.team || it.team || null })
  else if (out.card_n || out.player) out.card_n = out.card_n || (it.card_n && !String(it.card_n).startsWith('—') ? it.card_n : '—' + (out.player || it.player || ''))
  if (out.grader && !GRADING.includes(out.grader)) out.grader = 'Other'
  return out
}
function Suggested({ it, sug, onAccept, onEdit, onReject }) {
  const f = sug.fields || {}
  const rows = SUG_FIELDS.filter(([k]) => f[k]).map(([k, l]) => [l, String(f[k])])
  if (Array.isArray(f.attrs) && f.attrs.length) rows.push(['Features', f.attrs.join(', ')])
  return (
    <div style={{ ...card, borderColor: '#2E3D6B', padding: '12px 14px', margin: '10px 0' }}>
      <p style={{ ...eyebrow, color: ACCENT_TEXT, margin: '0 0 8px' }}>Suggested details {sug.link ? '· matched to a Card HQ checklist' : ''}{sug.conf === 'low' ? ' · not sure' : ''}</p>
      <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px', margin: '0 0 10px', fontSize: 13 }}>
        {rows.map(([k, v]) => <Fragment key={k}><dt style={{ color: '#8A93A8' }}>{k}</dt><dd style={{ margin: 0, color: '#EDEDEF' }}>{v}</dd></Fragment>)}
      </dl>
      <div style={{ display: 'flex', gap: 8 }}>
        <button style={{ ...btnAccent, padding: '7px 14px', fontSize: 13 }} onClick={onAccept}>Accept</button>
        <button style={btnSmall} onClick={onEdit}>Edit</button>
        <button style={btnSmall} onClick={onReject}>Reject</button>
      </div>
    </div>
  )
}

// comps searched the way sellers list cards: year set player parallel #num /run grader grade
export function compsQuery(it) {
  const sec = !isBase(it.section) ? it.section : ''
  return [yearOf(it), setOnly(it).replace(/\s+(Baseball|Football|Basketball|Hockey|Soccer)$/i, ''), it.player, sec, it.parallel, numberText(it), printRunOf(it) ? '/' + printRunOf(it) : '', (it.attrs || []).includes('RC') ? 'RC' : '', it.grader && it.grader !== 'Raw' && it.grader !== 'Other' ? it.grader + ' ' + (it.grade || '') : '']
    .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
}
export function CompsLinks({ it }) {
  const q = compsQuery(it)
  if (!it.player && !it.set_name) return null
  const links = [
    ['eBay sold', 'https://www.ebay.com/sch/i.html?_nkw=' + encodeURIComponent(q) + '&LH_Sold=1&LH_Complete=1'],
    ['Card Ladder', 'https://app.cardladder.com/sales-history?q=' + encodeURIComponent(q)],
    ['130point', 'https://130point.com/sales/?search=' + encodeURIComponent(q)],
  ]
  if (it.set_slug !== UNMATCHED) links.push(['GrailFindr', grailfindrFindUrl({ setName: it.set_name, player: it.player, n: it.card_n, section: it.section })])
  return (
    <div style={{ margin: '4px 0 0' }}>
      <span style={{ ...muted, fontSize: 12 }}>Check comps: </span>
      {links.map(([l, h]) => <a key={l} href={h} target="_blank" rel="noreferrer" style={{ color: ACCENT_TEXT, fontSize: 13, fontWeight: 600, marginRight: 12, textDecoration: 'none' }}>{l} ↗</a>)}
    </div>
  )
}

// ---------------- edit details form ----------------
let topPlayersP = null
const topPlayers = () => topPlayersP || (topPlayersP = fetch('/data/players/top.json').then(r => r.ok ? r.json() : null).then(j => (j?.players || []).map(p => Array.isArray(p) ? p[0] : p?.name).filter(Boolean)).catch(() => { topPlayersP = null; return [] }))
export function EditForm() {
  const ctx = useColl()
  const it = ctx.editing != null && ctx.byId.get(ctx.editing)
  if (!it) return null
  return <EditFormInner key={it.id} it={it} />
}
function EditFormInner({ it }) {
  const ctx = useColl()
  const [f, setF] = useState(() => ({
    sport: it.sport || ctx.indexBySlug?.get(it.set_slug)?.sport || '', player: it.player || '', year: yearOf(it), card_n: String(it.card_n || '').startsWith('—') ? '' : it.card_n || '',
    set_name: it.set_name || '', section: isBase(it.section) ? '' : it.section || '', parallel: it.parallel || '', team: it.team || '', manufacturer: it.manufacturer || '',
    variant: it.variant || '', rarity: it.rarity || '', language: it.language || '', attrs: it.attrs || (it.autographed ? ['Autograph'] : []),
    serial_no: (it.serial_no || '').replace(/\/.*/, ''), print_run: printRunOf(it) || '', grader: it.grader || 'Raw', grade: it.grade || '', cert_no: it.cert_no || '', auto_grade: it.auto_grade || '',
    price_paid: it.price_paid ?? '', acquired_on: it.acquired_on || '', value: it.value ?? '', currency: it.currency || ctx.prefs.currency || 'USD',
    tags: it.tags || [], notes: it.notes || '', link: it.set_slug !== UNMATCHED ? { set_slug: it.set_slug, set_name: it.set_name, section: it.section, card_n: it.card_n, player: it.player } : null,
  }))
  const [tag, setTag] = useState('')
  const [ai, setAi] = useState(null)       // suggestions for filled boxes
  const [busy, setBusy] = useState('')
  const [cand, setCand] = useState(null)   // checklist match candidate
  const [canAi, setCanAi] = useState(false)
  const [players, setPlayers] = useState([])
  useEffect(() => { autofillEnabled().then(setCanAi); topPlayers().then(setPlayers) }, [])
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e && e.target ? e.target.value : e }))
  const game = GAMES.has(f.sport)
  const myPlayers = useMemo(() => [...new Set(ctx.items.map(i => i.player).filter(Boolean))], [ctx.items])
  const myTeams = useMemo(() => [...new Set(ctx.items.map(i => i.team).filter(Boolean))], [ctx.items])
  const num = (v) => { const x = parseFloat(String(v).replace(/[^0-9.]/g, '')); return String(v).trim() === '' || isNaN(x) ? null : Math.round(x * 100) / 100 }
  const save = async () => {
    const pr = parseInt(f.print_run, 10) || null
    const fields = {
      sport: f.sport || null, player: f.player.trim().slice(0, 300), year: f.year || null, set_name: f.set_name.trim().slice(0, 300) || null, section: f.section.trim().slice(0, 300) || null,
      parallel: f.parallel || null, team: f.team || null, manufacturer: f.manufacturer || null, variant: f.variant || null, rarity: f.rarity || null, language: f.language || null,
      attrs: f.attrs, autographed: f.attrs.includes('Autograph'), print_run: pr, serial_no: f.serial_no ? (String(f.serial_no).trim() + (pr ? '/' + pr : '')).slice(0, 20) : null,
      grader: f.grader && f.grader !== 'Raw' ? f.grader : null, grade: f.grader !== 'Raw' ? f.grade || null : null, cert_no: f.grader !== 'Raw' ? (f.cert_no || '').trim().slice(0, 40) || null : null,
      auto_grade: f.grader !== 'Raw' ? f.auto_grade || null : null, price_paid: num(f.price_paid), acquired_on: f.acquired_on || null, value: num(f.value), currency: f.currency,
      tags: f.tags.slice(0, 20), notes: f.notes.trim().slice(0, 2000) || null, ai_suggest: null,
    }
    if (fields.value !== (it.value == null ? null : +it.value)) fields.value_at = new Date().toISOString()
    // a linked copy keeps the checklist's own naming (that's what its check mark is keyed on);
    // changing the set, subset, number or player away from the checklist card unlinks it
    const L = f.link, lnum = L && L.card_n && !String(L.card_n).startsWith('—') ? String(L.card_n) : ''
    const same = L && fields.set_name === L.set_name && (fields.section || '') === (isBase(L.section) ? '' : L.section || '') && fields.player === L.player && String(f.card_n || '') === lnum
    if (L && same) Object.assign(fields, { set_slug: L.set_slug, set_name: L.set_name, section: L.section, player: L.player, card_n: collectionCardN({ n: lnum, p: L.player }) })
    else Object.assign(fields, { set_slug: UNMATCHED, card_n: (f.card_n || '—' + fields.player).slice(0, 200) })
    setBusy('Saving…')
    const r = await ctx.patchItem(it.id, fields)
    setBusy('')
    if (r) ctx.setEditing(null)
  }
  const runAi = async () => {
    setBusy('Reading the card…')
    const r = await autofillItem(it, { indexSets: ctx.indexSets, prefs: ctx.prefs.autofillPrefs })
    setBusy('')
    if (r.error) { ctx.say(r.error, 'error'); return }
    const got = r.fields || {}, offers = {}
    setF(x => {
      const n = { ...x }
      for (const [k] of SUG_FIELDS) {
        const v = got[k]; if (v == null || v === '') continue
        const cur = k === 'grader' ? (x.grader === 'Raw' ? '' : x.grader) : x[k]
        if (!cur) n[k] = String(v); else if (String(cur).toLowerCase() !== String(v).toLowerCase()) offers[k] = String(v)
      }
      if (got.print_run && !x.print_run) n.print_run = String(got.print_run)
      if (Array.isArray(got.attrs)) n.attrs = [...new Set([...x.attrs, ...got.attrs.filter(a => ATTRS.includes(a))])]
      if (r.link) n.link = r.link
      return n
    })
    setAi(offers)
  }
  const findLink = async () => {
    setBusy('Looking in Card HQ’s checklists…'); setCand(null)
    const [m] = await matchRows([{ setName: [f.year && !f.set_name.startsWith(f.year) ? f.year : '', f.set_name].filter(Boolean).join(' '), sport: f.sport, section: [f.section, f.parallel].filter(Boolean).join(' '), cardN: f.card_n, player: f.player }],
      { index: buildSetIndex(ctx.indexSets || []), loadSet: (s) => loadSet(s).catch(() => null) })
    setBusy('')
    setCand(m && m.conf !== 'none' ? m : { none: true })
  }
  const offer = (k) => ai && ai[k] ? <button type="button" onClick={() => { setF(x => ({ ...x, [k]: ai[k] })); setAi(a => ({ ...a, [k]: null })) }} style={{ background: 'none', border: 'none', color: ACCENT_TEXT, fontSize: 12, cursor: 'pointer', padding: '3px 0 0', textAlign: 'left' }}>✦ Use “{ai[k]}”</button> : null
  const field = (k, l, props = {}) => (
    <div style={{ minWidth: 0 }}><label style={label} htmlFor={'ef-' + k}>{l}</label><input id={'ef-' + k} style={input} value={f[k]} onChange={set(k)} {...props} />{offer(k)}</div>
  )
  return (
    <Modal open onClose={() => ctx.setEditing(null)} labelText="Edit details" width={760}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '0 40px 14px 0', flexWrap: 'wrap' }}>
        <h3 style={{ ...title(22), margin: 0, color: '#fff', flex: 1 }}>Edit details</h3>
        {canAi && it.image_url && <button style={btnGhost} disabled={!!busy} onClick={runAi} title="Re-reads the photo: fills empty boxes and offers a change for filled ones">✦ AI Autofill</button>}
      </div>
      <datalist id="ef-players">{[...myPlayers, ...players.slice(0, 5000)].map((p, i) => <option key={i} value={p} />)}</datalist>
      <datalist id="ef-teams">{myTeams.map(t => <option key={t} value={t} />)}</datalist>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(min(200px, 100%), 1fr))' }}>
        <div><span style={label}>Sport / game</span><Select ariaLabel="Sport or game" value={f.sport} onChange={set('sport')} width={260} style={{ width: '100%' }} options={[['', '—'], ...SPORTS.map(s => [s, s])]} />{offer('sport')}</div>
        {field('player', game ? 'Name' : 'Player / character', { list: 'ef-players', autoComplete: 'off' })}
        {field('year', 'Year', { placeholder: '2024-25' })}
        {field('card_n', 'Card no.', { placeholder: '201' })}
        {field('set_name', 'Set', { placeholder: 'Upper Deck Series 1' })}
        {!game && field('section', 'Subset / insert', { placeholder: 'Young Guns' })}
        {field('parallel', game ? 'Variant / finish' : 'Parallel', { placeholder: game ? 'Reverse Holo' : 'Gold /50' })}
        {game ? <>{field('rarity', 'Rarity')}{field('language', 'Language', { placeholder: 'English' })}{field('variant', 'Variant')}</>
          : <>{field('team', 'Team', { list: 'ef-teams', autoComplete: 'off' })}{field('manufacturer', 'Manufacturer', { placeholder: 'Upper Deck' })}</>}
      </div>
      {!game && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 14 }} role="group" aria-label="Attributes">
        {ATTRS.map(a => { const on = f.attrs.includes(a); return <button key={a} type="button" aria-pressed={on} onClick={() => setF(x => ({ ...x, attrs: on ? x.attrs.filter(y => y !== a) : [...x.attrs, a] }))} style={{ ...btnSmall, background: on ? ACCENT : 'transparent', color: on ? '#fff' : '#A1A1AA', borderColor: on ? ACCENT : '#232A3E' }}>{a}</button> })}
      </div>}
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(min(150px, 100%), 1fr))', marginTop: 14 }}>
        {field('serial_no', 'Serial no.', { placeholder: '12', inputMode: 'numeric' })}
        {field('print_run', 'Print run', { placeholder: '50', inputMode: 'numeric' })}
        <div style={{ alignSelf: 'end', paddingBottom: 10, ...muted }}>{f.serial_no || f.print_run ? 'Shows as ' + (f.serial_no || '?') + '/' + (f.print_run || '?') : ''}</div>
      </div>
      <p style={{ ...eyebrow, color: '#8A93A8', margin: '16px 0 8px' }}>Grading</p>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(min(150px, 100%), 1fr))' }}>
        <div><span style={label}>Company</span><Select ariaLabel="Grading company" value={f.grader} onChange={set('grader')} width={200} style={{ width: '100%' }} options={GRADING.map(g => [g, g])} /></div>
        {f.grader !== 'Raw' && <><div><span style={label}>Grade</span><Select ariaLabel="Grade" value={f.grade} onChange={set('grade')} width={200} style={{ width: '100%' }} options={[['', '—'], ...GRADES.map(g => [g, g])]} />{offer('grade')}</div>
          {field('cert_no', 'Cert no.')}
          <div><span style={label}>Auto grade</span><Select ariaLabel="Autograph grade" value={f.auto_grade} onChange={set('auto_grade')} width={200} style={{ width: '100%' }} options={[['', '—'], ...GRADES.filter(g => g !== 'Auth').map(g => [g, g])]} /></div></>}
      </div>
      <p style={{ ...eyebrow, color: '#8A93A8', margin: '16px 0 8px' }}>Money</p>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(min(150px, 100%), 1fr))' }}>
        {field('price_paid', 'Paid', { inputMode: 'decimal' })}
        {field('acquired_on', 'Purchase date', { type: 'date' })}
        {field('value', 'Estimated value', { inputMode: 'decimal' })}
        <div><span style={label}>Currency</span><Select ariaLabel="Currency" value={f.currency} onChange={set('currency')} width={200} style={{ width: '100%' }} options={CURRENCIES.map(c => [c, c + ' (' + CURRENCY_SIGN[c] + ')'])} /></div>
      </div>
      <CompsLinks it={{ ...it, ...f, grader: f.grader === 'Raw' ? null : f.grader, card_n: f.card_n || '—', print_run: parseInt(f.print_run, 10) || null }} />
      <p style={{ ...eyebrow, color: '#8A93A8', margin: '16px 0 8px' }}>Tags & notes</p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {f.tags.map(t => <span key={t} style={{ ...btnSmall, display: 'inline-flex', gap: 6 }}>{t}<button aria-label={'Remove tag ' + t} onClick={() => setF(x => ({ ...x, tags: x.tags.filter(y => y !== t) }))} style={{ background: 'none', border: 'none', color: '#8A93A8', cursor: 'pointer', padding: 0 }}>×</button></span>)}
        <input aria-label="Add tag" placeholder="Add tag…" value={tag} onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ',') && tag.trim()) { e.preventDefault(); setF(x => ({ ...x, tags: [...new Set([...x.tags, tag.trim().slice(0, 40)])] })); setTag('') } }} style={{ ...input, width: 160, padding: '6px 10px' }} />
      </div>
      <textarea aria-label="Notes" placeholder="Where you pulled it, who you traded…" style={{ ...input, minHeight: 70, resize: 'vertical', marginTop: 10 }} maxLength={2000} value={f.notes} onChange={set('notes')} />
      <div style={{ ...card, padding: '12px 14px', marginTop: 14 }}>
        <p style={{ ...eyebrow, color: '#8A93A8', margin: '0 0 6px' }}>Card HQ checklist</p>
        {f.link ? <p style={{ margin: 0, color: '#D4D4D8', fontSize: 13 }}>Linked to <b>{f.link.set_name}</b>{!isBase(f.link.section) ? ' · ' + f.link.section : ''} · {f.link.card_n && !String(f.link.card_n).startsWith('—') ? '#' + f.link.card_n + ' ' : ''}{f.link.player} — it counts toward set completion. Changing the set, subset, number or player unlinks it. <button style={btnSmall} onClick={() => setF(x => ({ ...x, link: null }))}>Unlink</button></p>
          : <p style={{ margin: 0, color: '#A1A1AA', fontSize: 13 }}>Not linked. <button style={btnSmall} disabled={!!busy || !(f.set_name || f.player)} onClick={findLink}>Find it in our checklists</button></p>}
        {cand && (cand.none ? <p style={{ ...muted, margin: '8px 0 0' }}>No checklist card matches yet — check the set name, number and player.</p>
          : <p style={{ margin: '8px 0 0', fontSize: 13, color: '#EDEDEF' }}>{cand.conf === 'exact' ? 'Match' : 'Close match'}: {cand.setName}{!isBase(cand.section) ? ' · ' + cand.section : ''} · {cand.card_n ? '#' + cand.card_n + ' ' : ''}{cand.player}{' '}
            <button style={btnSmall} onClick={() => { setF(x => ({ ...x, link: { set_slug: cand.slug, set_name: cand.setName, section: cand.section, card_n: cand.card_n, player: cand.player }, set_name: cand.setName, section: isBase(cand.section) ? '' : cand.section, player: cand.player, card_n: cand.card_n || '', team: x.team || cand.team || '' })); setCand(null) }}>Link</button></p>)}
      </div>
      {busy && <p role="status" style={{ ...muted, margin: '10px 0 0' }}>{busy}</p>}
      <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
        <button style={btnAccent} disabled={!!busy} onClick={save}>Save</button>
        <button style={btnGhost} onClick={() => ctx.setEditing(null)}>Cancel</button>
      </div>
    </Modal>
  )
}
// when a linked card is saved, the link's section is kept (it's the checklist's naming)
export function PhotoEditHost() {
  const ctx = useColl()
  const pe = ctx.photoEdit
  const it = pe && ctx.byId.get(pe.id)
  if (!it) return null
  const close = () => ctx.setPhotoEdit(null)
  return pe.mode === 'crop'
    ? <CropEditor it={it} side={pe.side} onClose={close} onSave={(crop) => { ctx.patchItem(it.id, { export_crop: { ...(it.export_crop || {}), [pe.side]: crop }, ...(pe.side === 'front' ? { check_crop: false } : {}) }); close() }} />
    : <PhotoEditor it={it} side={pe.side} onClose={close} onSave={(edit) => { ctx.patchItem(it.id, { photo_edit: { ...(it.photo_edit || {}), [pe.side]: edit } }); close() }} onCopy={(adj) => { ctx.setClip({ front: adj, back: adj }); ctx.say('Adjustments copied.') }} />
}

// a drop strip of containers while cards are being dragged
export function DropDock() {
  const ctx = useColl()
  const [over, setOver] = useState(null)
  if (!ctx.dragging) return null
  const targets = [{ id: null, name: 'Unsorted' }, ...ctx.containers]
  return createPortal(
    <div style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 10, zIndex: 120, padding: 8, maxWidth: 'calc(100vw - 20px)', boxSizing: 'border-box', background: '#0B0E17e6', border: '1px solid #2E3D6B', borderRadius: 12, display: 'flex', gap: 6, overflowX: 'auto', boxShadow: '0 10px 30px #000a' }}>
      <span style={{ ...muted, alignSelf: 'center', whiteSpace: 'nowrap', padding: '0 4px' }}>Move to:</span>
      {targets.map(c => (
        <div key={String(c.id)} onDragOver={(e) => { e.preventDefault(); setOver(c.id) }} onDragLeave={() => setOver(o => o === c.id ? undefined : o)}
          onDrop={(e) => { e.preventDefault(); setOver(null); const d = readDrag(e); ctx.setDragging(null); if (d) ctx.moveTo(d.ids, c.id) }}
          style={{ ...btnSmall, padding: '7px 12px', whiteSpace: 'nowrap', color: '#EDEDEF', background: over === c.id ? ACCENT : '#121626', borderColor: over === c.id ? ACCENT : '#232A3E' }}>{c.name}</div>
      ))}
    </div>, document.body)
}
export const readDrag = (e) => { try { return JSON.parse(e.dataTransfer.getData('application/x-cardhq') || 'null') } catch { return null } }
