'use client'
// AI Autofill: reads a card photo (app/api/collection/autofill) and turns the reading into suggested
// details. Card HQ's own checklists come first: the reading is matched to a checklist card
// (lib/match.js) and the checklist's naming and link win over the model's wording.
import { supa } from './supa'
import { buildSetIndex, matchRows } from './match'
import { loadSet } from './catalog'

export const AUTOFILL_DEFAULTS = { autofill: 'ask', yearStyle: 'season', udSeries: 'series', pokemon: 'accent', dashes: 'keep' }

async function toJpegBase64(url, maxSide = 1600) {
  const r = await fetch(url, { mode: 'cors' })
  if (!r.ok) throw new Error('Couldn’t open the photo')
  const bmp = await createImageBitmap(await r.blob())
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
  const b = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.88))
  const buf = new Uint8Array(await b.arrayBuffer())
  let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(s)
}

let enabledP = null
export function autofillEnabled() {
  if (!enabledP) enabledP = fetch('/api/collection/autofill').then(r => r.ok ? r.json() : {}).then(j => !!j.enabled).catch(() => { enabledP = null; return false })
  return enabledP
}

// the collector's naming preferences (Settings → Autofill)
export function formatReading(f, p = AUTOFILL_DEFAULTS) {
  const o = { ...f }
  if (o.year && p.yearStyle === 'single') o.year = String(o.year).replace(/^(\d{4})-\d{2,4}$/, (m, a) => String(+a + 1))
  if (o.year && p.yearStyle === 'season' && /^(hockey|basketball)$/i.test(o.sport || '') && /^\d{4}$/.test(o.year)) o.year = (+o.year - 1) + '-' + String(o.year).slice(2)
  if (o.set_name && p.udSeries === 'plain') o.set_name = o.set_name.replace(/\s+Series\s+(1|2|One|Two)\b/i, '')
  if (o.set_name && p.udSeries === 'series') o.set_name = o.set_name.replace(/\bSeries\s+One\b/i, 'Series 1').replace(/\bSeries\s+Two\b/i, 'Series 2')
  for (const k of ['set_name', 'sport', 'player']) if (o[k]) o[k] = p.pokemon === 'plain' ? o[k].replace(/Pokémon/g, 'Pokemon') : o[k].replace(/\bPokemon\b/g, 'Pokémon')
  if (o.card_n && p.dashes === 'remove') o.card_n = o.card_n.replace(/^([A-Z]+)-(\d)/i, '$1$2')
  return o
}

// -> { fields, link, conf, error? }
export async function autofillItem(it, { indexSets, prefs } = {}) {
  if (!it.image_url) return { error: 'Add a photo first.' }
  const { data: { session } } = await supa.auth.getSession()
  if (!session) return { error: 'Sign in to use AI Autofill.' }
  let front, back
  try { front = await toJpegBase64(it.image_url); if (it.back_url) back = await toJpegBase64(it.back_url).catch(() => null) } catch (e) { return { error: e.message } }
  const r = await fetch('/api/collection/autofill', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session.access_token },
    body: JSON.stringify({ front, back, prefs: { ...AUTOFILL_DEFAULTS, ...(prefs || {}) } }),
  }).catch(() => null)
  const j = r ? await r.json().catch(() => ({})) : {}
  if (!r || !r.ok) return { error: j.error || 'The card reader didn’t answer — try again.' }
  const fields = formatReading(j.fields || {}, { ...AUTOFILL_DEFAULTS, ...(prefs || {}) })
  let link = null, conf = j.confidence || 'medium'
  if (indexSets?.length && (fields.set_name || fields.player)) {
    const setName = [fields.year, fields.set_name].filter(Boolean).join(' ')
    const [m] = await matchRows([{ setName, sport: fields.sport, section: fields.section || fields.parallel || '', cardN: fields.card_n || '', player: fields.player || '' }],
      { index: buildSetIndex(indexSets), loadSet: (s) => loadSet(s).catch(() => null) })
    if (m && m.conf !== 'none') {
      link = { set_slug: m.slug, set_name: m.setName, section: m.section, card_n: m.card_n, player: m.player, team: m.team || null, conf: m.conf }
      fields.set_name = m.setName; fields.player = m.player
      if (m.card_n) fields.card_n = m.card_n
      if (m.section && !/^base( set)?$/i.test(m.section)) fields.section = m.section
      if (m.team) fields.team = m.team
    }
  }
  return { fields, link, conf, at: new Date().toISOString() }
}
