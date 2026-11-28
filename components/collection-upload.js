'use client'
// My Collection → Upload cards: drop hundreds of photos (or a folder) anywhere — the Upload screen, the
// room, a container — and they upload in the background. Fronts and backs pair up by file name
// (lib/photo-pairs.js), each card's outline is found for its export crop (lib/card-find.js; unsure crops
// get "Check crop"), and AI Autofill reads each card (ask first, or fill in automatically), matching it
// against Card HQ's checklists first. New cards land in Unsorted (or the container they were dropped on)
// marked New, and wait in the review queue below.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ACCENT, ACCENT_TEXT, title, eyebrow } from '../lib/theme'
import { card, btnAccent, btnGhost, btnSmall, muted, plural, Progress } from './collection-ui'
import { Select } from './dropdown'
import { useColl, CardTile, applySuggestion, nameOf, subOf, KINDS } from './collection-cards'
import { pairPhotos, photoRole } from '../lib/photo-pairs'
import { findCards } from '../lib/card-find'
import { shrinkFile, imageDataOf } from '../lib/photo-render'
import { insertItems, updateItem, UNMATCHED } from '../lib/collection'
import { uploadCardImage } from '../lib/supa'
import { autofillItem, autofillEnabled, AUTOFILL_DEFAULTS } from '../lib/autofill'

const IMG = /^image\/(jpeg|png|webp|gif|heic|heif)$|\.(jpe?g|png|webp|heic|heif)$/i
export const isPhoto = (f) => IMG.test(f.type || '') || IMG.test(f.name || '')

// the card's outline in a photo -> export crop (0..1) + whether we're unsure
export async function autoCrop(file) {
  try {
    const d = await imageDataOf(file, 900)
    d.bitmap.close?.()
    const [c] = findCards(d.img, { max: 1, maxSide: 600 })
    if (!c) return { crop: null, unsure: false }
    const area = c.w * c.h / (d.img.width * d.img.height)
    if (area > 0.9) return { crop: null, unsure: false }   // already cropped to the card (a scan, a cut photo)
    const card_ = c.corners.map(([x, y]) => [Math.round(x / d.img.width * 10000) / 10000, Math.round(y / d.img.height * 10000) / 10000])
    return { crop: { card: card_, label: null, landscape: c.w > c.h * 1.1 }, unsure: !c.sure || area < 0.08 }
  } catch { return { crop: null, unsure: false } }
}

// background uploader, shared by every screen (lives in the collection's context)
export function useUploader({ store, uid, say, indexSets }) {
  const [jobs, setJobs] = useState([])   // { key, name, state: 'waiting'|'uploading'|'reading'|'done'|'failed', error? }
  const queue = useRef([]), running = useRef(0), itemsRef = useRef(store.items)
  itemsRef.current = store.items
  const prefsRef = useRef(store.prefs); prefsRef.current = store.prefs
  const setJob = (key, patch) => setJobs(js => js.map(j => j.key === key ? { ...j, ...patch } : j))
  const pump = () => {
    while (running.current < 3 && queue.current.length) {
      const job = queue.current.shift()
      running.current++
      runJob(job).finally(() => { running.current--; pump() })
    }
  }
  const runJob = async ({ key, pair, cid, extra }) => {
    setJob(key, { state: 'uploading' })
    try {
      const put = async (f) => { if (!f) return { url: null }; const small = await shrinkFile(f); const r = await uploadCardImage(uid, small); if (r.error) throw new Error(r.error.message); return { url: r.url, crop: await autoCrop(small) } }
      // a back that arrives after its front: attach it to that card
      if (!pair.front && pair.back) {
        const base = photoRole(pair.back.name).key
        const front = (itemsRef.current || []).filter(it => it.source === 'upload' && String(it.source_item_id || '').startsWith(base + '@') && !it.back_url).sort((a, b) => b.id - a.id)[0]
        if (front) {
          const b = await put(pair.back)
          const fields = { back_url: b.url, ...(b.crop?.crop ? { export_crop: { ...(front.export_crop || {}), back: b.crop.crop } } : {}) }
          const { data, error } = await updateItem(front.id, fields)
          if (error) throw new Error(error.message)
          store.setItems(cur => (cur || []).map(x => x.id === front.id ? data : x))
          setJob(key, { state: 'done', note: 'back added to ' + nameOf(front) })
          return
        }
      }
      const [f, b] = await Promise.all([put(pair.front), put(pair.back)])
      const row = {
        set_slug: UNMATCHED, set_name: '', section: null, card_n: '—', player: '', collection_id: cid ?? null, status: 'have', qty: 1, is_new: true,
        image_url: f.url || b.url, back_url: f.url ? b.url : null, currency: prefsRef.current.currency || null,
        export_crop: f.crop?.crop || b.crop?.crop ? { ...(f.crop?.crop ? { front: f.crop.crop } : {}), ...(b.crop?.crop && f.url ? { back: b.crop.crop } : {}) } : null,
        check_crop: !!f.crop?.unsure, tags: (extra?.tagsFor?.(pair.key.toLowerCase()) || []).slice(0, 20), source: 'upload', source_item_id: (pair.key.replace(/#.*$/, '') + '@' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)).slice(0, 60),
      }
      const { data, error } = await insertItems(uid, [row])
      if (error || !data?.[0]) throw new Error(error?.message || 'not saved')
      let it = data[0]
      store.setItems(cur => [...(cur || []), it])
      const af = { ...AUTOFILL_DEFAULTS, ...(prefsRef.current.autofillPrefs || {}) }
      if (af.autofill === 'auto' && await autofillEnabled()) {
        setJob(key, { state: 'reading' })
        const r = await autofillItem(it, { indexSets, prefs: af })
        if (!r.error) {
          const fields = { ...applySuggestion(it, r), ai_suggest: null }
          const res = await updateItem(it.id, fields)
          if (res.data) { it = res.data; store.setItems(cur => (cur || []).map(x => x.id === it.id ? it : x)) }
        } else setJob(key, { note: 'AI: ' + r.error })
      }
      setJob(key, { state: 'done', itemId: it.id })
    } catch (e) { setJob(key, { state: 'failed', error: e.message || 'failed' }) }
  }
  const uploadFiles = (files, cid, extra) => {
    const photos = [...files].filter(isPhoto)
    if (!photos.length) { say('Those aren’t photos (JPG, PNG, WebP or HEIC).', 'error'); return }
    const pairs = pairPhotos(photos)
    const stamp = Date.now().toString(36)
    const add = pairs.map((p, i) => ({ key: stamp + '-' + i, pair: p, cid, extra, name: [p.front?.name, p.back?.name].filter(Boolean).join(' + ') }))
    setJobs(js => [...js.filter(j => j.state !== 'done' || js.length < 400), ...add.map(a => ({ key: a.key, name: a.name, state: 'waiting' }))])
    queue.current.push(...add)
    pump()
    say(`Uploading ${plural(pairs.length, 'card')}${pairs.some(p => p.front && p.back) ? ' (' + pairs.filter(p => p.front && p.back).length + ' with backs)' : ''} — you can keep using Card HQ while they go.`)
  }
  const active = jobs.filter(j => j.state === 'waiting' || j.state === 'uploading' || j.state === 'reading').length
  return { jobs, setJobs, uploadFiles, active }
}

// small status pill while uploads run (any screen)
export function UploadPill({ up, goTab }) {
  if (!up.active) return null
  const total = up.jobs.length, done = up.jobs.filter(j => j.state === 'done' || j.state === 'failed').length
  return (
    <button onClick={() => goTab('upload')} style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 65, ...card, background: '#151A2C', borderColor: '#2E3D6B', padding: '10px 14px', cursor: 'pointer', color: '#EDEDEF', fontSize: 13, fontWeight: 600, boxShadow: '0 10px 30px #000a', fontFamily: 'inherit', minWidth: 200, textAlign: 'left' }}>
      Uploading {done} of {total}…
      <span style={{ display: 'block', marginTop: 6 }}><Progress have={done} total={total} /></span>
    </button>
  )
}

export function Upload({ items }) {
  const ctx = useColl()
  const up = ctx.uploader
  const [cid, setCid] = useState('')
  const [over, setOver] = useState(false)
  const [ai, setAi] = useState(false)
  const [running, setRunning] = useState(null)   // { done, total }
  const fileRef = useRef(null), dirRef = useRef(null)
  useEffect(() => { autofillEnabled().then(setAi) }, [])
  useEffect(() => { if (dirRef.current) { dirRef.current.setAttribute('webkitdirectory', ''); dirRef.current.setAttribute('directory', '') } }, [])
  const af = { ...AUTOFILL_DEFAULTS, ...(ctx.prefs.autofillPrefs || {}) }
  const fresh = useMemo(() => items.filter(it => it.is_new).sort((a, b) => b.id - a.id), [items])
  const withSug = fresh.filter(it => it.ai_suggest)
  const needAi = fresh.filter(it => !it.ai_suggest && it.image_url && it.set_slug === UNMATCHED && !it.player)
  const go = (files) => up.uploadFiles(files, cid ? +cid : null)
  const readAll = async (list) => {
    setRunning({ done: 0, total: list.length })
    let i = 0, done = 0, failed = 0
    const worker = async () => {
      while (i < list.length) {
        const it = list[i++]
        const r = await autofillItem(it, { indexSets: ctx.indexSets, prefs: af })
        if (r.error) { failed++; if (/allowance|used this month|sign in|switched on/i.test(r.error)) { ctx.say(r.error, 'error'); i = list.length } }
        else await ctx.patchItem(it.id, { ai_suggest: r })
        done++; setRunning({ done, total: list.length })
      }
    }
    await Promise.all([worker(), worker()])
    setRunning(null)
    if (failed) ctx.say(plural(failed, 'card') + ' couldn’t be read — open them to try again.', 'error')
  }
  const acceptAll = async () => { for (const it of withSug) await ctx.patchItem(it.id, { ...applySuggestion(it, it.ai_suggest), ai_suggest: null, is_new: false }); ctx.say(plural(withSug.length, 'card') + ' accepted.') }
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); go(e.dataTransfer.files) }}
        style={{ ...card, borderStyle: 'dashed', borderWidth: 2, borderColor: over ? ACCENT_TEXT : '#2E3D6B', background: over ? '#3B6EF51a' : card.background, padding: '36px 20px', textAlign: 'center' }}>
        <h3 style={{ ...title(20), margin: 0, color: '#fff' }}>Drop card photos here</h3>
        <p style={{ color: '#A1A1AA', fontSize: 14, margin: '8px auto 16px', maxWidth: 560, lineHeight: 1.6 }}>Hundreds at once — they upload in the background. Backs pair with fronts by file name: <code style={{ color: ACCENT_TEXT }}>Scan 283 B.jpg</code>, <code style={{ color: ACCENT_TEXT }}>mcdavid_back.jpg</code>, <code style={{ color: ACCENT_TEXT }}>crosby-bb.png</code> (F / front marks a front; a back uploaded later still finds its front).</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', alignItems: 'center' }}>
          <button style={btnAccent} onClick={() => fileRef.current?.click()}>Choose photos</button>
          <button style={btnGhost} onClick={() => dirRef.current?.click()}>Choose a folder</button>
          <Select label="Into" ariaLabel="Put new cards in" value={cid} onChange={setCid} width={260} options={[['', 'Unsorted'], ...ctx.containers.map(c => [String(c.id), c.name + ' · ' + KINDS[c.kind || 'folder'].name])]} />
        </div>
        <p style={{ ...muted, fontSize: 12, margin: '14px 0 0' }}>You can also drop photos straight onto the room or into any binder, box or case. Each card’s outline is found for its crop — check the ones marked “Check crop”.</p>
        <input ref={fileRef} type="file" multiple accept="image/*" style={{ display: 'none' }} onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ''; if (fs.length) go(fs) }} />
        <input ref={dirRef} type="file" multiple style={{ display: 'none' }} onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ''; if (fs.length) go(fs) }} />
      </div>

      <div style={{ ...card, padding: '14px 18px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ flex: '1 1 260px' }}><span style={{ display: 'block', color: '#EDEDEF', fontWeight: 600, fontSize: 14 }}>AI Autofill on upload</span>
          <span style={{ ...muted, fontSize: 12 }}>{ai ? 'Reads player, year, set, parallel, serial, grade and cert, then matches Card HQ’s checklists first. Uses one of your monthly photo checks per card.' : 'Not switched on yet on this site.'}</span></span>
        {ai && <div role="group" aria-label="Autofill on upload" style={{ display: 'inline-flex', border: '1px solid #232A3E', borderRadius: 8, overflow: 'hidden' }}>
          {[['ask', 'Ask me first'], ['auto', 'Fill in automatically']].map(([k, l]) => <button key={k} aria-pressed={af.autofill === k} onClick={() => ctx.setPrefs({ autofillPrefs: { ...af, autofill: k } })} style={{ background: af.autofill === k ? ACCENT : 'transparent', color: af.autofill === k ? '#fff' : '#A1A1AA', border: 'none', padding: '7px 12px', cursor: 'pointer', fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>{l}</button>)}
        </div>}
      </div>

      {up.jobs.length > 0 && (
        <div style={{ ...card, padding: '14px 18px' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
            <p style={{ ...eyebrow, color: '#8A93A8', margin: 0, flex: 1 }}>Uploads · {up.jobs.filter(j => j.state === 'done').length} done{up.jobs.some(j => j.state === 'failed') ? ' · ' + up.jobs.filter(j => j.state === 'failed').length + ' failed' : ''}</p>
            {!up.active && <button style={btnSmall} onClick={() => up.setJobs([])}>Clear list</button>}
          </div>
          <Progress have={up.jobs.filter(j => j.state === 'done' || j.state === 'failed').length} total={up.jobs.length} />
          <div style={{ display: 'grid', gap: 3, marginTop: 10, maxHeight: 220, overflowY: 'auto' }}>
            {up.jobs.slice().reverse().slice(0, 300).map(j => <p key={j.key} style={{ margin: 0, fontSize: 12, color: j.state === 'failed' ? '#fca5a5' : '#A1A1AA', display: 'flex', gap: 8 }}>
              <span style={{ width: 80, flex: 'none', color: j.state === 'done' ? '#4ade80' : undefined }}>{{ waiting: 'waiting', uploading: 'uploading…', reading: 'reading…', done: 'done', failed: 'failed' }[j.state]}</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{j.name}{j.error ? ' — ' + j.error : ''}{j.note ? ' — ' + j.note : ''}</span></p>)}
          </div>
        </div>
      )}

      <div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
          <h3 style={{ ...title(18), margin: 0, color: '#fff', flex: 1 }}>Review queue · {plural(fresh.length, 'new card')}</h3>
          {ai && needAi.length > 0 && !running && <button style={btnGhost} onClick={() => readAll(needAi)}>✦ AI Autofill {plural(needAi.length, 'card')}</button>}
          {running && <span role="status" style={muted}>Reading {running.done} of {running.total}…</span>}
          {withSug.length > 1 && <button style={btnAccent} onClick={acceptAll}>Accept all {withSug.length} suggestions</button>}
          {fresh.length > 0 && <button style={btnSmall} onClick={() => ctx.markReviewed(fresh.map(it => it.id))}>Mark all reviewed</button>}
        </div>
        {!fresh.length ? <p style={muted}>Nothing to review. New uploads show up here with their suggested details.</p> : (
          <div style={{ display: 'grid', gap: 10 }}>
            {fresh.slice(0, 200).map(it => <ReviewRow key={it.id} it={it} list={fresh.map(x => x.id)} />)}
          </div>
        )}
      </div>
    </div>
  )
}

function ReviewRow({ it, list }) {
  const ctx = useColl()
  const s = it.ai_suggest
  const f = s?.fields || {}
  return (
    <div style={{ ...card, padding: 10, display: 'grid', gridTemplateColumns: '84px minmax(0, 1fr)', gap: 12, alignItems: 'start' }}>
      <CardTile entry={{ key: 'r' + it.id, it }} size={84} showName={false} draggable={false} onOpen={() => ctx.openDetail(it.id, list)} />
      <div style={{ minWidth: 0 }}>
        {s ? <>
          <p style={{ margin: 0, color: '#fff', fontWeight: 700, fontSize: 14 }}>{f.player || 'Unknown player'} <span style={{ ...muted, fontWeight: 400 }}>{s.link ? '· matched to a Card HQ checklist' : s.conf === 'low' ? '· not sure' : ''}</span></p>
          <p style={{ ...muted, margin: '2px 0 8px' }}>{[f.year && !String(f.set_name || '').startsWith(f.year) ? f.year : '', f.set_name, f.section, f.parallel, f.card_n && '#' + f.card_n, f.serial_no, f.grader && f.grader + ' ' + (f.grade || ''), (f.attrs || []).join(', ')].filter(Boolean).join(' · ') || 'Nothing readable'}</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button style={{ ...btnAccent, padding: '6px 12px', fontSize: 13 }} onClick={() => ctx.patchItem(it.id, { ...applySuggestion(it, s), ai_suggest: null, is_new: false })}>Accept</button>
            <button style={btnSmall} onClick={async () => { await ctx.patchItem(it.id, { ...applySuggestion(it, s) }); ctx.setEditing(it.id) }}>Edit</button>
            <button style={btnSmall} onClick={() => ctx.patchItem(it.id, { ai_suggest: null })}>Reject</button>
          </div>
        </> : <>
          <p style={{ margin: 0, color: '#fff', fontWeight: 700, fontSize: 14 }}>{nameOf(it)}</p>
          <p style={{ ...muted, margin: '2px 0 8px' }}>{subOf(it) || 'No details yet'}{it.check_crop ? ' · check the crop' : ''}</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button style={btnSmall} onClick={() => ctx.setEditing(it.id)}>Edit details</button>
            {it.check_crop && <button style={btnSmall} onClick={() => ctx.setPhotoEdit({ id: it.id, side: 'front', mode: 'crop' })}>Check crop</button>}
            <button style={btnSmall} onClick={() => ctx.markReviewed([it.id])}>Mark reviewed</button>
          </div>
        </>}
      </div>
    </div>
  )
}
