// eBay-style search over My Collection copies (All Cards filter, sidebar Search / Ctrl+K).
//   every word must match · -word excludes · "young guns" exact phrase · (Crosby, McDavid) either one
//   #201 card number · /25 print run (numbered to 25)
// Pure functions: scripts/test-card-search.mjs runs them in node.

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const numKey = (n) => fold(n).replace(/^#/, '').replace(/^0+(?=\d)/, '').replace(/[\s\-–—]/g, '')

// "12/50" -> 50; print_run wins
export function printRunOf(it) {
  if (it.print_run) return +it.print_run
  const m = /\/\s*(\d{1,6})\b/.exec(String(it.serial_no || ''))
  if (m) return +m[1]
  const s = /(?:\/|#'?d to |numbered to )(\d{1,6})\b/i.exec(String(it.section || '') + ' ' + String(it.parallel || ''))
  return s ? +s[1] : null
}

export function parseQuery(q) {
  const out = { words: [], not: [], phrases: [], any: [], nums: [], runs: [] }
  let s = String(q || '')
  s = s.replace(/-?"([^"]*)"?/g, (m, p) => { const t = fold(p).trim(); if (t) (m.startsWith('-') ? out.not : out.phrases).push(t); return ' ' })
  s = s.replace(/\(([^)]*)\)?/g, (m, p) => {
    const parts = (p.includes(',') ? p.split(',') : p.split(/\s+/)).map(x => fold(x).trim()).filter(Boolean)
    if (parts.length) out.any.push(parts)
    return ' '
  })
  for (const raw of s.split(/\s+/).filter(Boolean)) {
    if (/^#\S+$/.test(raw)) { out.nums.push(numKey(raw.slice(1))); continue }
    if (/^\/\d+$/.test(raw)) { out.runs.push(+raw.slice(1)); continue }
    if (/^-\S+$/.test(raw)) { out.not.push(fold(raw.slice(1))); continue }
    out.words.push(fold(raw))
  }
  return out
}
export const isEmptyQuery = (p) => !p.words.length && !p.not.length && !p.phrases.length && !p.any.length && !p.nums.length && !p.runs.length

// all the words a copy can be found by
export function haystack(it, extra = '') {
  const a = it.attrs || []
  const bits = [it.player, it.set_name, it.section, it.parallel, it.team, it.year, it.manufacturer, it.sport, it.variant, it.rarity, it.language,
    (it.tags || []).join(' '), it.notes, it.grader && it.grader + ' ' + (it.grade || ''), it.cert_no, it.serial_no, it.condition, a.join(' '), extra]
  if (it.autographed || a.includes('Autograph')) bits.push('auto autograph autographed signed')
  if (a.includes('RC')) bits.push('rc rookie')
  if (a.includes('Patch') || a.includes('Jersey')) bits.push('relic mem memorabilia')
  if (it.grader) bits.push('graded slab')
  if (it.status === 'sale') bits.push('for sale')
  if (it.status === 'trade') bits.push('for trade')
  if (it.status === 'sold') bits.push('sold')
  return fold(bits.filter(Boolean).join(' ')).replace(/\s+/g, ' ')
}
const hasWord = (h, w) => h.includes(w)

export function matches(it, p, hay) {
  const h = hay ?? haystack(it)
  for (const w of p.words) if (!hasWord(h, w)) return false
  for (const w of p.not) if (hasWord(h, w)) return false
  for (const ph of p.phrases) if (!h.includes(ph)) return false
  for (const g of p.any) if (!g.some(w => hasWord(h, w))) return false
  if (p.nums.length) {
    const n = String(it.card_n || '').startsWith('—') ? '' : numKey(it.card_n)
    if (!p.nums.every(x => n === x)) return false
  }
  if (p.runs.length) { const r = printRunOf(it); if (!p.runs.every(x => r === x)) return false }
  return true
}

export function searchItems(items, q, extraOf) {
  const p = parseQuery(q)
  if (isEmptyQuery(p)) return items
  return items.filter(it => matches(it, p, haystack(it, extraOf ? extraOf(it) : '')))
}
