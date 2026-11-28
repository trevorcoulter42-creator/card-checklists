'use client'
// Shared pieces for My Collection (styles, small components, the data hook). Used by
// components/collection.js and the collection-*.js screens.
import { useEffect, useMemo, useRef, useState } from 'react'
import { loadRedirects } from '../lib/catalog'
import { STATUS_LABEL, STATUS_COLOR, UNMATCHED, cardKey, listItems, listCollections, listWants, listCopies, loadPrefs, savePrefs } from '../lib/collection'
import { useDialogFocus } from './dialog-focus'
import { ACCENT, ACCENT_TEXT, title, buttonText, eyebrow } from '../lib/theme'

export const card = { background: 'linear-gradient(155deg, #121626, #0F1320)', border: '1px solid #232A3E', borderRadius: 14 }
export const btnAccent = { ...buttonText, background: ACCENT, color: '#fff', border: 'none', borderRadius: 10, padding: '10px 18px', cursor: 'pointer', fontSize: 14 }
export const btnGhost = { ...buttonText, background: 'transparent', color: '#A1A1AA', border: '1px solid #232A3E', borderRadius: 10, padding: '9px 16px', cursor: 'pointer', fontSize: 13 }
export const btnSmall = { ...btnGhost, padding: '5px 10px', fontSize: 12, borderRadius: 8 }
export const input = { background: '#0F1320', border: '1px solid #232A3E', borderRadius: 10, color: '#EDEDEF', padding: '10px 12px', fontSize: 14, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' }
export const label = { display: 'block', color: '#A1A1AA', fontSize: 12, fontWeight: 600, margin: '0 0 5px' }
export const muted = { color: '#8A93A8', fontSize: 13 }
export const th = { padding: '9px 10px', fontWeight: 700, textAlign: 'left', fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#8A93A8', whiteSpace: 'nowrap' }
export const td = { padding: '8px 10px', verticalAlign: 'middle' }
export const fmtMoney = (n) => n == null || isNaN(n) ? '—' : '$' + (+n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })
export const IRREGULAR = { entry: 'entries', copy: 'copies', match: 'matches' }
export const plural = (n, w) => n.toLocaleString() + ' ' + (n === 1 ? w : IRREGULAR[w] || w + 's')
export const TCDB_ORIGINS = ['https://www.tcdb.com', 'https://tcdb.com']
// "owned" = in hand (not wanted, not on its way in, not shipped out)
export const OWNED_STATUSES = new Set(['have', 'trade', 'sale', 'in_transaction'])
// a copy with anything beyond "I have it" (removing it would lose information)
export const hasDetails = (it) => it.qty > 1 || it.status !== 'have' || !!(it.grader || it.condition || it.serial_no || it.cert_no || it.notes || it.image_url || it.collection_id || it.acquired_on || it.source || (it.tags || []).length) || it.price_paid != null || it.value != null

// ---------------- data hook (shared by My Collection, set pages and player pages) ----------------
export function useMyCollection(account) {
  const uid = account.session?.user?.id
  const [items, setItems] = useState(null)
  const [collections, setCollections] = useState([])
  const [wants, setWants] = useState(null)
  // every load is tied to the account it started for: a late reply after sign-out or an account
  // switch is dropped (account), and only the newest items load lands (seq)
  const seq = useRef(0), account_ = useRef(uid)
  account_.current = uid
  const forMe = (fn) => async () => { const who = uid; const r = await fn(who); return who === account_.current ? r : Object.assign([], { failed: true }) }
  const reloadItems = async () => { const my = ++seq.current; const r = await forMe(listItems)(); if (my === seq.current && !r.failed) setItems(r); return r }
  const reloadCollections = async () => { const r = await forMe(listCollections)(); if (!r.failed) setCollections(r) }
  const reloadWants = async () => { const r = await forMe(listWants)(); if (!r.failed) setWants(r) }
  const [copies, setCopies] = useState([])
  const reloadCopies = async () => { const r = await forMe(listCopies)(); if (!r.failed) setCopies(r) }
  // collection preferences: saved to the account (and this browser), a second after the last change
  const [prefs, setPrefsState] = useState({})
  const saveT = useRef(null), prefsRef = useRef({})
  const setPrefs = (patch) => {
    const next = { ...prefsRef.current, ...(typeof patch === 'function' ? patch(prefsRef.current) : patch) }
    prefsRef.current = next; setPrefsState(next)
    clearTimeout(saveT.current)
    const who = uid
    saveT.current = setTimeout(() => { if (who === account_.current) savePrefs(who, next) }, 800)
  }
  useEffect(() => {
    seq.current++
    setItems(null); setCollections([]); setWants(null); setCopies([]); prefsRef.current = {}; setPrefsState({})
    if (!uid) return
    reloadItems(); reloadCollections(); reloadWants(); reloadCopies()
    loadPrefs(uid).then(p => { if (uid === account_.current) { prefsRef.current = { ...p, ...prefsRef.current }; setPrefsState(prefsRef.current) } })
  }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  // sets renamed or merged since a card was saved still count under today's slug
  const [redirects, setRedirects] = useState(null)
  useEffect(() => { if (uid && !redirects) loadRedirects().then(setRedirects) }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  // card key -> copies owned (set pages, player pages, checklists)
  const owned = useMemo(() => {
    const m = new Map()
    const now = (slug) => { let s = slug; for (let i = 0; i < 5 && redirects && redirects[s]; i++) s = redirects[s]; return s }
    for (const it of items || []) if (it.set_slug !== UNMATCHED && OWNED_STATUSES.has(it.status)) { const k = cardKey(now(it.set_slug), it.section, it.card_n); m.set(k, (m.get(k) || 0) + (it.qty || 1)) }
    return m
  }, [items, redirects])
  return { uid, items, setItems, collections, setCollections, wants, owned, copies, setCopies, prefs, setPrefs, reloadItems, reloadCollections, reloadWants, reloadCopies }
}

// ---------------- small pieces ----------------
export function StatusChip({ status }) {
  const c = STATUS_COLOR[status] || '#8A93A8'
  return <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', color: c, border: '1px solid ' + c + '55', borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }}>{STATUS_LABEL[status] || status}</span>
}
export function Tile({ label: l, value, sub }) {
  return (
    <div style={{ ...card, padding: '14px 16px', minWidth: 0 }}>
      <p style={{ ...eyebrow, color: '#8A93A8', margin: 0 }}>{l}</p>
      <p style={{ ...title(24), margin: '6px 0 0', color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</p>
      {sub && <p style={{ ...muted, fontSize: 12, margin: '2px 0 0' }}>{sub}</p>}
    </div>
  )
}
export function Bars({ heading, rows, fmt = (k) => k, onPick }) {
  if (!rows.length) return null
  const max = Math.max(...rows.map(r => r[1]))
  return (
    <div style={{ ...card, padding: '16px 18px', minWidth: 0 }}>
      <p style={{ ...eyebrow, color: '#8A93A8', margin: '0 0 10px' }}>{heading}</p>
      <div style={{ display: 'grid', gap: 7 }}>
        {rows.map(([k, n]) => (
          <button key={k} onClick={onPick ? () => onPick(k) : undefined} disabled={!onPick} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 56px', gap: 10, alignItems: 'center', background: 'none', border: 'none', padding: 0, cursor: onPick ? 'pointer' : 'default', textAlign: 'left', fontFamily: 'inherit' }}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', color: '#D4D4D8', fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fmt(k)}</span>
              <span style={{ display: 'block', height: 5, borderRadius: 3, background: '#1A1F31', marginTop: 3 }}><span style={{ display: 'block', height: '100%', borderRadius: 3, width: Math.max(3, 100 * n / max) + '%', background: ACCENT }} /></span>
            </span>
            <span style={{ color: '#A1A1AA', fontSize: 13, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{n.toLocaleString()}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
export function Progress({ have, total }) {
  const pct = total ? Math.min(100, (100 * have) / total) : 0
  return <div style={{ height: 6, background: '#1A1F31', borderRadius: 4, overflow: 'hidden' }}><div style={{ height: '100%', width: pct + '%', background: pct >= 100 ? '#4ade80' : ACCENT }} /></div>
}
export function Notice({ children, onClose, tone }) {
  if (!children) return null
  return (
    <div role="status" style={{ ...card, borderColor: tone === 'error' ? '#7f1d1d' : ACCENT, padding: '12px 16px', marginBottom: 16, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <span style={{ flex: 1, color: tone === 'error' ? '#fca5a5' : ACCENT_TEXT, fontWeight: 600, fontSize: 14 }}>{children}</span>
      {onClose && <button aria-label="Dismiss" onClick={onClose} style={{ background: 'none', border: 'none', color: '#8A93A8', cursor: 'pointer', fontSize: 16 }}>×</button>}
    </div>
  )
}
export function Toggle({ checked, onChange, children, hint }) {
  return (
    <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} style={{ accentColor: ACCENT, width: 18, height: 18, marginTop: 1, flexShrink: 0 }} />
      <span><span style={{ color: '#EDEDEF', fontSize: 14, fontWeight: 600 }}>{children}</span>{hint && <span style={{ display: 'block', ...muted, fontSize: 12, marginTop: 2 }}>{hint}</span>}</span>
    </label>
  )
}
export function Modal({ open, onClose, labelText, children, width = 560 }) {
  const ref = useRef(null)
  useDialogFocus(ref, open)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); if (prev && prev.focus) prev.focus() }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: '#000a', zIndex: 90, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', overflowY: 'auto', padding: '5vh 12px' }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={labelText} onClick={(e) => e.stopPropagation()} style={{ ...card, width: 'min(' + width + 'px, 100%)', padding: 22, position: 'relative', boxSizing: 'border-box' }}>
        <button aria-label="Close" onClick={onClose} style={{ position: 'absolute', top: 10, right: 10, width: 36, height: 36, background: 'none', border: 'none', color: '#8A93A8', fontSize: 20, cursor: 'pointer', borderRadius: 8 }}>×</button>
        {children}
      </div>
    </div>
  )
}
export const download = (name, text, type = 'text/csv;charset=utf-8') => {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
export const urlParam = (k) => { try { return new URLSearchParams(window.location.search).get(k) } catch { return null } }
export const setUrlParam = (k, v) => { try { const u = new URL(window.location.href); if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); window.history.replaceState(window.history.state, '', u) } catch {} }
