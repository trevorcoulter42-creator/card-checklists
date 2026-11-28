// AI Autofill for My Collection: reads one card (front photo, optional back) and returns its details.
// The browser (lib/autofill.js) sends JPEGs it shrank to ≤1600 px, then matches the reading against
// Card HQ's own checklists, whose naming wins.
//
//   1. checks the Card HQ sign-in (Bearer token from the shared account)
//   2. returns the saved answer for this collector's photo(s) if it was read before (R2 cache, when set up)
//   3. takes one photo from the collector's monthly allowance (cardhq_ai_claim_photo, shared with the
//      Instagram import; scripts/sql/2026-10-29-instagram-import.sql)
//   4. asks the vision model, with a JSON schema for the answer
//
// Env vars: ANTHROPIC_API_KEY (required); CARDHQ_VISION_MODEL (optional, default claude-opus-5-5);
// R2_* as for the Instagram import (optional: caches answers so retries are free);
// AUTOFILL_ADMIN_ONLY=1 (optional: only admins can use it).
import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { AwsClient } from 'aws4fetch'
import Anthropic from '@anthropic-ai/sdk'

export const runtime = 'nodejs'
export const maxDuration = 60

const ACCOUNT_URL = 'https://kfudhwuyxtfkmwcolavs.supabase.co'
const ACCOUNT_PUBLISHABLE_KEY = 'sb_publishable_JrVbQ7zwFXd-LHAkZ-NZoA_55VWSyBa'
const MAX_BYTES = 1.8 * 1024 * 1024   // two photos' base64 must fit Vercel's 4.5 MB request limit
const PROMPT_VERSION = 'a1'           // bump when the prompt or schema changes, so old saved answers aren't reused

const env = (k) => process.env[k] || ''
const fail = (status, error) => NextResponse.json({ error }, { status })
const enabled = () => !!env('ANTHROPIC_API_KEY')
const r2On = () => !!(env('R2_ACCOUNT_ID') && env('R2_ACCESS_KEY_ID') && env('R2_SECRET_ACCESS_KEY') && env('R2_BUCKET'))
let r2, anthropic
const r2Client = () => r2 || (r2 = new AwsClient({ accessKeyId: env('R2_ACCESS_KEY_ID'), secretAccessKey: env('R2_SECRET_ACCESS_KEY'), service: 's3', region: 'auto' }))
const r2Url = (key) => `https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com/${env('R2_BUCKET')}/${key}`
const client = () => anthropic || (anthropic = new Anthropic({ apiKey: env('ANTHROPIC_API_KEY'), timeout: 50_000, maxRetries: 1 }))

const S = (description) => ({ type: 'string', description })
const FIELDS = {
  sport: S('Baseball, Basketball, Football, Hockey, Soccer, Racing, Wrestling, UFC, Golf, Tennis, Boxing, Multi-Sport, Non-Sport, Pokémon, Magic: The Gathering, Yu-Gi-Oh!, One Piece, Disney Lorcana, or Other card game. Empty if unsure.'),
  player: S('Player(s) or character as printed; several separated by " / ". For card games, the card name.'),
  year: S('Release year as printed or known: "2023", or a season "2018-19". Empty if unsure.'),
  manufacturer: S('Upper Deck, Topps, Panini, Leaf, Wizards of the Coast…'),
  set_name: S('Manufacturer + product without the year, the way checklists name it: "Upper Deck Series 1", "Panini Prizm", "Topps Chrome Update". Empty if unsure.'),
  section: S('Subset or insert, e.g. "Young Guns", "Rookie Auto Patch", "Future Watch". Empty for a base card.'),
  parallel: S('Parallel or finish, e.g. "Silver Prizm", "Gold Refractor", "Exclusives", "Reverse Holo". Empty if none.'),
  card_n: S('Card number exactly as printed (e.g. "201", "RA-CM"). Empty if not legible.'),
  team: S('Team on the card. Empty for card games or if unsure.'),
  serial_no: S('Serial numbering as printed, e.g. "23/99" or "1/1". Empty if none visible.'),
  grader: S('Grading company on a slab label: PSA, BGS, SGC, CGC, TAG, or Other. Empty if raw.'),
  grade: S('Grade on the label, e.g. "10", "9.5". Empty if raw.'),
  cert_no: S('Certification number on the slab label, digits only. Empty if not legible.'),
  auto_grade: S('Autograph grade on a dual-grade label. Empty otherwise.'),
  rarity: S('Card games only: rarity (Holo Rare, Secret Rare…). Empty otherwise.'),
  language: S('Card games only: card language if not English. Empty otherwise.'),
  attrs: { type: 'array', items: { type: 'string', enum: ['RC', 'Rookie Year', 'Autograph', 'Patch', 'Jersey', 'Tag', 'Shield', 'SP', 'SSP'] }, description: 'Features you can see or that are printed: RC logo, autograph, patch / jersey / tag / shield swatch, SP / SSP when printed or certain.' },
  confidence: { type: 'string', enum: ['high', 'medium', 'low'], description: 'high: set and player clearly identified; low: guessing.' },
}
const SCHEMA = { type: 'object', properties: FIELDS, required: Object.keys(FIELDS), additionalProperties: false }

const SYSTEM = `You read one trading card from a collector's photos (front, and the back when given) so it can be filed in their collection on Card HQ, a checklist site.
- Report only what is printed on the card or slab label, or what you are sure of. Leave a field empty rather than guess; never invent a card, serial or cert number.
- Name sets the way checklists do: manufacturer + product ("Upper Deck SP Authentic", "Panini National Treasures"). Hockey and basketball seasons span two years ("2015-16").
- The back usually carries the card number, year and set; trust it over a guess from the front.
- If the photo shows several cards, describe the main (largest, most central) one.`

export async function GET() {
  return NextResponse.json({ enabled: enabled() }, { headers: { 'cache-control': 'no-store' } })
}

export async function POST(req) {
  if (!enabled()) return fail(503, 'AI Autofill isn’t switched on yet.')
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  if (!token) return fail(401, 'Sign in to use AI Autofill.')
  const db = createClient(ACCOUNT_URL, ACCOUNT_PUBLISHABLE_KEY, { global: { headers: { Authorization: 'Bearer ' + token } }, auth: { persistSession: false } })
  const { data: u, error: ue } = await db.auth.getUser(token)
  if (ue || !u?.user) return fail(401, 'Sign in again to keep going.')
  if (env('AUTOFILL_ADMIN_ONLY') === '1') { const { data: adm } = await db.rpc('cardhq_is_admin'); if (!adm) return fail(403, 'AI Autofill isn’t switched on yet.') }

  let body
  try { body = await req.json() } catch { return fail(400, 'Bad request.') }
  const pics = []
  for (const k of ['front', 'back']) {
    if (!body?.[k]) continue
    let b
    try { b = Buffer.from(String(body[k]), 'base64') } catch { return fail(400, 'Bad photo.') }
    if (b.length < 1000 || b.length > MAX_BYTES) return fail(413, 'That photo is too small or too large.')
    if (!(b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) return fail(415, 'Photos are sent as JPEG.')
    pics.push([k, b])
  }
  if (!pics.length) return fail(400, 'Add a photo first.')

  const uid = u.user.id
  const key = createHash('sha256').update(PROMPT_VERSION + '|autofill|' + uid + '|' + pics.map(([, b]) => createHash('sha256').update(b).digest('hex')).join('|')).digest('hex')
  if (r2On()) {
    const r = await r2Client().fetch(r2Url(`autofill/${key}.json`)).catch(() => null)
    const saved = r && r.ok ? await r.json().catch(() => null) : null
    if (saved?.fields) return NextResponse.json({ ...saved, cached: true })
  }
  const { data: claim, error: ce } = await db.rpc('cardhq_ai_claim_photo', { p_key: key })
  if (ce) return fail(500, 'Couldn’t check your photo allowance — try again.')
  if (!claim?.ok) return fail(429, `You’ve used this month’s ${claim?.limit ?? ''} photo checks. More open on the 1st.`.replace('  ', ' '))

  const content = []
  for (const [k, b] of pics) {
    content.push({ type: 'text', text: k === 'front' ? 'Front:' : 'Back:' })
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b.toString('base64') } })
  }
  content.push({ type: 'text', text: 'Read this card.' })
  let res
  try {
    res = await client().beta.messages.create({
      model: env('CARDHQ_VISION_MODEL') || 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: 'user', content }],
    })
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError || (e instanceof Anthropic.APIError && e.status >= 500)) return fail(503, 'The card reader is busy — try again in a minute.')
    if (e instanceof Anthropic.APIError) { console.error('autofill error', e.status, e.message); return fail(502, 'The card reader didn’t answer — try again.') }
    return fail(502, 'The card reader didn’t answer — try again.')
  }
  if (res.stop_reason === 'refusal') return fail(422, 'The card reader couldn’t read that photo.')
  const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('')
  let out
  try { out = JSON.parse(text) } catch { console.error('autofill unparsable', res.stop_reason); return fail(502, 'The card reader didn’t finish — try again.') }
  const fields = {}
  for (const k of Object.keys(FIELDS)) if (k !== 'confidence' && out[k] != null && out[k] !== '' && !(Array.isArray(out[k]) && !out[k].length)) fields[k] = Array.isArray(out[k]) ? out[k] : String(out[k]).trim().slice(0, 200)
  const m = /\/\s*(\d{1,6})\s*$/.exec(fields.serial_no || '')
  if (m) fields.print_run = +m[1]
  const result = { fields, confidence: ['high', 'medium', 'low'].includes(out.confidence) ? out.confidence : 'medium' }
  if (r2On()) await r2Client().fetch(r2Url(`autofill/${key}.json`), { method: 'PUT', body: JSON.stringify(result), headers: { 'content-type': 'application/json' } }).catch(() => {})
  return NextResponse.json(result)
}
