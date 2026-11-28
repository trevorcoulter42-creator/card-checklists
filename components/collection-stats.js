'use client'
// My Collection → Stats: scope (all cards or one container), value / sell value (after fees) /
// investment / profit tiles, nudges, breakdowns, sales and realized profit, value over time,
// top cards and biggest gains, recently added, set completion. ⋯ hides every amount for screenshots.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ACCENT, ACCENT_TEXT, title, eyebrow } from '../lib/theme'
import { card, btnAccent, btnSmall, muted, plural, Modal } from './collection-ui'
import { Select } from './dropdown'
import { useColl, Money, nameOf, subOf, containerEntries, KINDS } from './collection-cards'
import { CardImage } from './collection-photos'
import { FeeSettings } from './collection-settings'
import { sellValue, convert, FEE_DEFAULTS } from '../lib/sell-fees'
import { listHistory, saveSnapshot, UNMATCHED } from '../lib/collection'

const VALUE_C = '#5B8CFF', PAID_C = '#C98A2E'   // validated pair (dataviz validator, dark surface)

export function Stats({ items, indexBySlug, filterCards, goTab, openChecklist, extra }) {
  const ctx = useColl()
  const p = ctx.prefs
  const cur = p.currency || 'USD'
  const fees = { ...FEE_DEFAULTS, ...(p.fees || {}) }
  const [scope, setScope] = useState('all')
  const [feesOpen, setFeesOpen] = useState(false)
  const [hist, setHist] = useState([])
  const { setCompletion, Progress, Bars } = extra
  const conv = (v, it) => v == null ? null : convert(+v, it.currency || cur, cur)
  const inScope = (it) => scope === 'all' || (scope === 'u' ? it.collection_id == null : String(it.collection_id) === scope)
  const live = useMemo(() => items.filter(it => it.status !== 'sold' && inScope(it)), [items, scope]) // eslint-disable-line react-hooks/exhaustive-deps
  const sold = useMemo(() => items.filter(it => it.status === 'sold' && inScope(it)).sort((a, b) => String(b.sold_at || '').localeCompare(String(a.sold_at || ''))), [items, scope]) // eslint-disable-line react-hooks/exhaustive-deps
  const S = useMemo(() => {
    const s = { cards: 0, value: 0, valued: 0, sell: 0, paid: 0, paidN: 0, pl: 0, saleN: 0, ask: 0, noValue: 0, noPaid: 0 }
    for (const it of live) {
      const q = it.qty || 1, v = conv(it.value, it), pd = conv(it.price_paid, it)
      s.cards += q
      if (v != null) { s.value += v * q; s.valued += q; s.sell += sellValue(convert(v, cur, 'USD'), fees) * convert(1, 'USD', cur) * q } else s.noValue++
      if (pd != null) { s.paid += pd * q; s.paidN += q } else s.noPaid++
      if (v != null && pd != null) s.pl += (v - pd) * q
      if (it.status === 'sale') { s.saleN += q; if (it.ask_price != null) s.ask += convert(+it.ask_price, it.ask_currency || 'USD', cur) * q }
    }
    s.realized = 0; s.received = 0; s.soldCost = 0
    for (const it of sold) { const got = it.traded ? conv(it.trade_value, it) : conv(it.sold_price, it); const cost = conv(it.price_paid, it) || 0; s.received += got || 0; s.soldCost += cost; s.realized += (got || 0) - cost }
    return s
  }, [live, sold, cur, JSON.stringify(fees)]) // eslint-disable-line react-hooks/exhaustive-deps

  // one snapshot a day of the whole collection (for value over time)
  const snapped = useRef(false)
  useEffect(() => { listHistory(ctx.uid).then(setHist) }, [ctx.uid])
  useEffect(() => {
    if (snapped.current || scope !== 'all' || !items.length) return
    snapped.current = true
    const row = { value: Math.round(S.value * 100) / 100, paid: Math.round(S.paid * 100) / 100, cards: S.cards, realized: Math.round(S.realized * 100) / 100 }
    saveSnapshot(ctx.uid, row).then(({ error }) => { if (!error) setHist(h => [...h.filter(x => x.day !== new Date().toISOString().slice(0, 10)), { day: new Date().toISOString().slice(0, 10), ...row }]) })
  }, [S, scope, items.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const sportOf = (it) => it.sport || indexBySlug.get(it.set_slug)?.sport || 'Not set'
  const count = (f) => { const m = new Map(); for (const it of live) { const k = f(it); if (k) m.set(k, (m.get(k) || 0) + (it.qty || 1)) } return [...m.entries()].sort((a, b) => b[1] - a[1]) }
  const sports = count(sportOf).slice(0, 8), players = count(it => it.player).slice(0, 8), grading = count(it => it.grader ? it.grader : 'Raw')
  const top = live.filter(it => it.value != null).sort((a, b) => conv(b.value, b) - conv(a.value, a)).slice(0, 6)
  const gains = live.filter(it => it.value != null && it.price_paid != null).map(it => ({ it, g: conv(it.value, it) - conv(it.price_paid, it) })).filter(x => x.g > 0).sort((a, b) => b.g - a.g).slice(0, 6)
  const recent = live.slice().sort((a, b) => b.id - a.id).slice(0, 6)
  const completion = useMemo(() => setCompletion(live, indexBySlug).filter(s => s.total).sort((a, b) => b.pct - a.pct || b.have - a.have).slice(0, 6), [live, indexBySlug]) // eslint-disable-line react-hooks/exhaustive-deps
  const hidden = p.nudgesHidden || {}
  const scopeOpts = [['all', 'All cards'], ['u', 'Unsorted'], ...ctx.containers.map(c => [String(c.id), c.name + ' · ' + KINDS[c.kind || 'folder'].name])]
  const copiesHere = scope !== 'all' && scope !== 'u' ? (ctx.store.copies || []).filter(c => String(c.collection_id) === scope).length : 0

  if (!items.length) return (
    <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))' }}>
      {[['Already on TCDB?', 'Bring your whole collection over — every card, quantity, price, wantlist and trade list. Takes about a minute.', 'Import from TCDB', 'import'],
        ['Have photos?', 'Drop card photos in — fronts and backs pair up by file name, and AI Autofill reads each card.', 'Upload cards', 'upload'],
        ['Starting fresh?', 'Open any set, hit “Track in My Collection” and check cards off. Add grading, prices and photos as you go.', 'Browse sets', 'sets']].map(([h, t, b, g]) => (
        <div key={h} style={{ ...card, padding: 22 }}>
          <h3 style={{ ...title(18), margin: 0, color: '#fff' }}>{h}</h3>
          <p style={{ color: '#A1A1AA', fontSize: 14, lineHeight: 1.6, margin: '8px 0 16px' }}>{t}</p>
          <button style={btnAccent} onClick={() => goTab(g)}>{b}</button>
        </div>
      ))}
    </div>
  )
  const Tile = ({ l, children, sub, tone }) => (
    <div style={{ ...card, padding: '14px 16px', minWidth: 0 }}>
      <p style={{ ...eyebrow, color: '#8A93A8', margin: 0 }}>{l}</p>
      <p style={{ ...title(24), margin: '6px 0 0', color: tone || '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{children}</p>
      {sub && <p style={{ ...muted, fontSize: 12, margin: '2px 0 0' }}>{sub}</p>}
    </div>
  )
  const Nudge = ({ k, n, text, onGo }) => n > 0 && !hidden[k] ? (
    <span style={{ ...card, display: 'inline-flex', gap: 6, alignItems: 'center', padding: '6px 6px 6px 12px', borderRadius: 999 }}>
      <button onClick={onGo} style={{ background: 'none', border: 'none', color: ACCENT_TEXT, cursor: 'pointer', fontSize: 13, fontWeight: 600, padding: 0, fontFamily: 'inherit' }}>{plural(n, 'card')} {text} ›</button>
      <button aria-label="Dismiss" onClick={() => ctx.setPrefs({ nudgesHidden: { ...hidden, [k]: true } })} style={{ background: 'none', border: 'none', color: '#8A93A8', cursor: 'pointer', fontSize: 14 }}>×</button>
    </span>
  ) : null
  const CardRow = ({ it, right }) => (
    <button onClick={() => ctx.openDetail(it.id)} style={{ display: 'flex', gap: 10, alignItems: 'center', background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer', textAlign: 'left', width: '100%', fontFamily: 'inherit' }}>
      <span style={{ width: 30, height: 42, flex: 'none', borderRadius: 3, overflow: 'hidden', background: '#1A1F31' }}>{it.image_url && <CardImage it={it} maxSide={90} style={{ width: '100%', height: '100%' }} />}</span>
      <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', color: '#EDEDEF', fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameOf(it)}</span><span style={{ display: 'block', color: '#8A93A8', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subOf(it)}</span></span>
      <span style={{ color: '#D4D4D8', fontSize: 13, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{right}</span>
    </button>
  )
  const Panel = ({ h, children }) => <div style={{ ...card, padding: '16px 18px', minWidth: 0 }}><p style={{ ...eyebrow, color: '#8A93A8', margin: '0 0 10px' }}>{h}</p>{children}</div>
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Select label="Scope" ariaLabel="Stats for" value={scope} onChange={setScope} width={300} options={scopeOpts} />
        <span style={{ flex: 1 }} />
        <button aria-label="Stats options" style={btnSmall} onClick={(e) => ctx.openMenu(e, [
          { label: p.hideAmounts ? 'Show amounts' : 'Hide amounts', onClick: () => ctx.setPrefs({ hideAmounts: !p.hideAmounts }) },
          { label: 'Sell value settings…', onClick: () => setFeesOpen(true) },
          ...(Object.keys(hidden).length ? [{ label: 'Show dismissed tips again', onClick: () => ctx.setPrefs({ nudgesHidden: {} }) }] : []),
        ])}>⋯</button>
      </div>
      {items.some(it => it.set_slug === UNMATCHED && it.source) && <p style={{ ...muted, margin: 0 }}>{plural(items.filter(it => it.set_slug === UNMATCHED && it.source).length, 'imported card')} aren’t matched to a checklist yet. <button style={btnSmall} onClick={() => filterCards({ unmatched: true })}>See them</button></p>}
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <Tile l="Cards" sub={copiesHere ? '+ ' + plural(copiesHere, 'display copy') : plural(live.length, 'entry')}>{S.cards.toLocaleString()}</Tile>
        <Tile l="Current value" sub={S.valued ? plural(S.valued, 'card') + ' valued' : 'add values to cards'}><Money v={S.valued ? S.value : null} /></Tile>
        {fees.mode !== 'off' && <Tile l="Sell value" sub="after selling fees"><Money v={S.valued ? S.sell : null} /></Tile>}
        <Tile l="Investment" sub={S.paidN ? plural(S.paidN, 'card') + ' with a price' : 'add prices paid'}><Money v={S.paidN ? S.paid : null} /></Tile>
        <Tile l="Profit / loss" sub="value − paid, cards with both" tone={S.pl > 0 ? '#4ade80' : S.pl < 0 ? '#f87171' : '#fff'}><Money v={S.pl || null} sign /></Tile>
        <Tile l="For sale" sub={S.ask ? <>asking <Money v={S.ask} /></> : 'mark cards For sale'}>{S.saleN.toLocaleString()}</Tile>
      </div>
      {(S.noValue > 0 || S.noPaid > 0) && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Nudge k="noValue" n={S.noValue} text="with no value" onGo={() => filterCards({ noValue: true })} />
        <Nudge k="noPaid" n={S.noPaid} text="with no price paid" onGo={() => filterCards({ noPaid: true })} />
      </div>}
      <ValueChart hist={hist} cur={cur} />
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))' }}>
        <Bars heading="Sport / game" rows={sports} />
        <Bars heading="Players" rows={players} onPick={(pl) => filterCards({ player: pl })} />
        <Bars heading="Grading" rows={grading} />
      </div>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))' }}>
        <Panel h="Most valuable">{top.length ? top.map(it => <CardRow key={it.id} it={it} right={<Money v={conv(it.value, it)} />} />) : <p style={muted}>Add values to see your top cards.</p>}</Panel>
        <Panel h="Biggest gains">{gains.length ? gains.map(({ it, g }) => <CardRow key={it.id} it={it} right={<span style={{ color: '#4ade80' }}><Money v={g} sign /></span>} />) : <p style={muted}>Cards with a price paid and a higher value show here.</p>}</Panel>
        <Panel h="Recently added">{recent.map(it => <CardRow key={it.id} it={it} right={new Date(it.collected_at || Date.now()).toLocaleDateString()} />)}</Panel>
      </div>
      <Panel h={`Sales · ${plural(sold.length, 'card')}`}>
        {sold.length ? <>
          <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap', margin: '0 0 10px', fontSize: 13 }}>
            <span style={muted}>Received <b style={{ color: '#fff' }}><Money v={S.received} /></b></span>
            <span style={muted}>Cost <b style={{ color: '#fff' }}><Money v={S.soldCost} /></b></span>
            <span style={muted}>Realized profit <b style={{ color: S.realized >= 0 ? '#4ade80' : '#f87171' }}><Money v={S.realized} sign /></b></span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, color: '#D4D4D8', minWidth: 520 }}>
              <thead><tr>{['Card', 'Date', 'Received', 'Cost', 'Profit'].map((h, i) => <th key={h} style={{ textAlign: i > 1 ? 'right' : 'left', color: '#8A93A8', fontWeight: 600, padding: '6px 8px', borderBottom: '1px solid #232A3E' }}>{h}</th>)}</tr></thead>
              <tbody>{sold.slice(0, 50).map(it => { const got = it.traded ? conv(it.trade_value, it) : conv(it.sold_price, it), cost = conv(it.price_paid, it); return (
                <tr key={it.id} style={{ borderTop: '1px solid #1A1F31' }}>
                  <td style={{ padding: '6px 8px' }}><button onClick={() => ctx.openDetail(it.id)} style={{ background: 'none', border: 'none', color: '#EDEDEF', cursor: 'pointer', padding: 0, textAlign: 'left', fontFamily: 'inherit' }}>{nameOf(it)}{it.traded ? ' (traded)' : ''}</button></td>
                  <td style={{ padding: '6px 8px' }}>{it.sold_at || '—'}</td>
                  <td style={{ padding: '6px 8px', textAlign: 'right' }}><Money v={got} /></td>
                  <td style={{ padding: '6px 8px', textAlign: 'right' }}><Money v={cost} /></td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', color: got != null && cost != null ? (got - cost >= 0 ? '#4ade80' : '#f87171') : undefined }}>{got != null && cost != null ? <Money v={got - cost} sign /> : '—'}</td>
                </tr>) })}</tbody>
            </table>
          </div>
        </> : <p style={{ ...muted, margin: 0 }}>Right-click a card → Mark as sold… to track what you sold and your profit.</p>}
      </Panel>
      {completion.length > 0 && <Panel h="Closest to complete">
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))' }}>
          {completion.map(s => (
            <button key={s.slug} onClick={() => openChecklist(s.slug)} style={{ background: 'none', border: '1px solid #232A3E', borderRadius: 10, padding: '10px 12px', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
              <span style={{ display: 'block', color: '#EDEDEF', fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
              <span style={{ display: 'block', ...muted, fontSize: 12, margin: '2px 0 6px' }}>{s.baseTotal ? `base ${s.baseHave}/${s.baseTotal} · ` : ''}{s.have}/{s.total} · {Math.floor(s.pct)}%</span>
              <Progress have={s.baseTotal ? s.baseHave : s.have} total={s.baseTotal || s.total} />
            </button>
          ))}
        </div>
      </Panel>}
      {feesOpen && <Modal open onClose={() => setFeesOpen(false)} labelText="Sell value settings" width={600}><h3 style={{ ...title(20), margin: '0 40px 8px 0', color: '#fff' }}>Sell value</h3><FeeSettings /></Modal>}
    </div>
  )
}

// value and money put in over time (one line chart, one axis: both are money)
function ValueChart({ hist, cur }) {
  const ctx = useColl()
  const [hover, setHover] = useState(null)
  const [table, setTable] = useState(false)
  const rows = hist.filter(h => h.day).slice(-365)
  if (ctx.prefs.showValues === false) return null
  if (rows.length < 2) return (
    <div style={{ ...card, padding: '14px 18px' }}>
      <p style={{ ...eyebrow, color: '#8A93A8', margin: '0 0 4px' }}>Value and profit over time</p>
      <p style={{ ...muted, margin: 0 }}>Card HQ saves a snapshot each day you open Stats — the chart fills in from tomorrow.</p>
    </div>
  )
  const W = 720, H = 200, L = 56, R = 70, T = 14, B = 26
  const t0 = new Date(rows[0].day).getTime(), t1 = new Date(rows[rows.length - 1].day).getTime() || t0 + 1
  const max = Math.max(1, ...rows.map(r => Math.max(+r.value, +r.paid))) * 1.08
  const x = (d) => L + (W - L - R) * ((new Date(d).getTime() - t0) / Math.max(1, t1 - t0))
  const y = (v) => T + (H - T - B) * (1 - v / max)
  const line = (k) => rows.map((r, i) => (i ? 'L' : 'M') + x(r.day).toFixed(1) + ' ' + y(+r[k]).toFixed(1)).join(' ')
  const ticks = [0, 0.5, 1].map(f => max / 1.08 * f)
  const fmt = (v) => (v >= 1000 ? Math.round(v / 100) / 10 + 'k' : Math.round(v)).toString()
  const last = rows[rows.length - 1]
  const blur = ctx.prefs.hideAmounts ? { filter: 'blur(5px)' } : undefined
  return (
    <div style={{ ...card, padding: '14px 18px' }}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
        <p style={{ ...eyebrow, color: '#8A93A8', margin: 0, flex: 1 }}>Value and profit over time</p>
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 12, color: '#D4D4D8' }}><span style={{ width: 14, height: 2, background: VALUE_C }} />Value</span>
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 12, color: '#D4D4D8' }}><span style={{ width: 14, height: 0, borderTop: '2px dashed ' + PAID_C }} />Paid</span>
        <button style={btnSmall} onClick={() => setTable(t => !t)}>{table ? 'Chart' : 'Table'}</button>
      </div>
      {table ? (
        <div style={{ maxHeight: 240, overflowY: 'auto' }}><table style={{ width: '100%', fontSize: 13, color: '#D4D4D8', borderCollapse: 'collapse' }}><thead><tr>{['Day', 'Value', 'Paid', 'Profit'].map(h => <th key={h} style={{ textAlign: 'left', color: '#8A93A8', padding: 4 }}>{h}</th>)}</tr></thead>
          <tbody>{rows.slice().reverse().map(r => <tr key={r.day}><td style={{ padding: 4 }}>{r.day}</td><td style={{ padding: 4 }}><Money v={+r.value} /></td><td style={{ padding: 4 }}><Money v={+r.paid} /></td><td style={{ padding: 4 }}><Money v={+r.value - +r.paid} sign /></td></tr>)}</tbody></table></div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label={`Value ${Math.round(last.value)} and paid ${Math.round(last.paid)} ${cur} on ${last.day}`}
          onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const px = (e.clientX - r.left) / r.width * W; let best = 0; rows.forEach((row, i) => { if (Math.abs(x(row.day) - px) < Math.abs(x(rows[best].day) - px)) best = i }); setHover(best) }} onMouseLeave={() => setHover(null)}>
          {ticks.map(t => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#232A3E" strokeWidth="1" /><text x={L - 8} y={y(t) + 4} fill="#8A93A8" fontSize="11" textAnchor="end" style={blur}>{fmt(t)}</text></g>)}
          <text x={L} y={H - 6} fill="#8A93A8" fontSize="11">{rows[0].day}</text>
          <text x={W - R} y={H - 6} fill="#8A93A8" fontSize="11" textAnchor="end">{last.day}</text>
          <path d={line('paid')} fill="none" stroke={PAID_C} strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" />
          <path d={line('value')} fill="none" stroke={VALUE_C} strokeWidth="2" strokeLinejoin="round" />
          <text x={x(last.day) + 6} y={y(+last.value) + 4} fill="#D4D4D8" fontSize="11">Value</text>
          <text x={x(last.day) + 6} y={y(+last.paid) + 4} fill="#D4D4D8" fontSize="11">Paid</text>
          {hover != null && (() => { const r = rows[hover], hx = x(r.day); return <g>
            <line x1={hx} x2={hx} y1={T} y2={H - B} stroke="#8A93A8" strokeWidth="1" />
            <circle cx={hx} cy={y(+r.value)} r="4" fill={VALUE_C} stroke="#121626" strokeWidth="2" /><circle cx={hx} cy={y(+r.paid)} r="4" fill={PAID_C} stroke="#121626" strokeWidth="2" />
            <g transform={`translate(${Math.min(hx + 10, W - 170)}, ${T})`} style={blur}><rect width="160" height="58" rx="6" fill="#0B0E17" stroke="#2E3D6B" />
              <text x="10" y="18" fill="#EDEDEF" fontSize="11" fontWeight="700">{r.day}</text>
              <text x="10" y="34" fill="#D4D4D8" fontSize="11">Value {Math.round(+r.value).toLocaleString()}</text>
              <text x="10" y="49" fill="#D4D4D8" fontSize="11">Paid {Math.round(+r.paid).toLocaleString()} · {(+r.value - +r.paid >= 0 ? '+' : '') + Math.round(+r.value - +r.paid).toLocaleString()}</text></g>
          </g> })()}
        </svg>
      )}
    </div>
  )
}
