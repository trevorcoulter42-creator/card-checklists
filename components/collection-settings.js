'use client'
// My Collection → Settings: preferences, AI Autofill naming, sell-value fees, account (import, download
// my data), install as an app.
import { useEffect, useState } from 'react'
import { ACCENT, title, eyebrow, buttonText } from '../lib/theme'
import { card, btnAccent, btnGhost, btnSmall, input, label, muted, plural, Toggle, download } from './collection-ui'
import { Select } from './dropdown'
import { useColl } from './collection-cards'
import { CURRENCIES, CURRENCY_SIGN, FEE_DEFAULTS } from '../lib/sell-fees'
import { AUTOFILL_DEFAULTS } from '../lib/autofill'

const Seg = ({ value, onChange, options, ariaLabel }) => (
  <div role="group" aria-label={ariaLabel} style={{ display: 'inline-flex', border: '1px solid #232A3E', borderRadius: 8, overflow: 'hidden', flexWrap: 'wrap' }}>
    {options.map(([k, l]) => <button key={k} aria-pressed={value === k} onClick={() => onChange(k)} style={{ ...buttonText, background: value === k ? ACCENT : 'transparent', color: value === k ? '#fff' : '#A1A1AA', border: 'none', padding: '7px 12px', cursor: 'pointer', fontSize: 13 }}>{l}</button>)}
  </div>
)
const Row = ({ name, hint, children }) => (
  <div style={{ display: 'flex', gap: 14, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid #1A1F31' }}>
    <span style={{ minWidth: 200, flex: '1 1 220px' }}><span style={{ display: 'block', color: '#EDEDEF', fontSize: 14, fontWeight: 600 }}>{name}</span>{hint && <span style={{ display: 'block', ...muted, fontSize: 12, marginTop: 2 }}>{hint}</span>}</span>
    {children}
  </div>
)

export function FeeSettings() {
  const ctx = useColl()
  const fees = { ...FEE_DEFAULTS, ...(ctx.prefs.fees || {}) }
  const setFees = (p) => ctx.setPrefs({ fees: { ...fees, ...p } })
  return (
    <div>
      <Row name="Selling fees" hint="Sell value = what you’d get after fees.">
        <Select ariaLabel="Selling fees" value={fees.mode} onChange={(v) => setFees({ mode: v })} width={380} options={[['auction', 'eBay, and an auction house for expensive cards'], ['ebay', 'eBay only'], ['off', 'Don’t show Sell value']]} />
      </Row>
      {fees.mode === 'auction' && <Row name="Auction house" hint="Cards worth at least this go to an auction house.">
        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={muted}>from US$</span><input aria-label="Auction house threshold" inputMode="numeric" value={fees.threshold} onChange={(e) => setFees({ threshold: +e.target.value.replace(/\D/g, '') || 0 })} style={{ ...input, width: 110, padding: '7px 10px' }} />
          <span style={muted}>fee</span><input aria-label="Auction house fee percent" inputMode="decimal" value={fees.auctionPct} onChange={(e) => setFees({ auctionPct: Math.min(60, +e.target.value.replace(/[^0-9.]/g, '') || 0) })} style={{ ...input, width: 70, padding: '7px 10px' }} /><span style={muted}>%</span>
        </span>
      </Row>}
      {fees.mode !== 'off' && <p style={{ ...muted, fontSize: 12, margin: '4px 0 0' }}>Below that: eBay’s 13.25% up to $7,500, 2.35% above, plus $0.40 an order.</p>}
      <button style={{ ...btnSmall, marginTop: 8 }} onClick={() => ctx.setPrefs({ fees: { ...FEE_DEFAULTS } })}>Reset to default</button>
    </div>
  )
}

export function Settings({ items, goTab, profile, setProfile, extra }) {
  const ctx = useColl()
  const p = ctx.prefs
  const af = { ...AUTOFILL_DEFAULTS, ...(p.autofillPrefs || {}) }
  const setAf = (x) => ctx.setPrefs({ autofillPrefs: { ...af, ...x } })
  const [install, setInstall] = useState(null)
  useEffect(() => {
    const on = (e) => { e.preventDefault(); setInstall(e) }
    window.addEventListener('beforeinstallprompt', on)
    return () => window.removeEventListener('beforeinstallprompt', on)
  }, [])
  const standalone = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone)
  const ios = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)
  const photos = items.reduce((s, it) => s + (it.image_url ? 1 : 0) + (it.back_url ? 1 : 0), 0)
  const cards = items.reduce((s, it) => s + (it.qty || 1), 0)
  const { ShowOwnedToggle } = extra
  const downloadAll = () => {
    const data = { exported_at: new Date().toISOString(), cards: ctx.store.items, containers: ctx.store.collections, display_copies: ctx.store.copies, wantlist: ctx.store.wants, preferences: p }
    download('cardhq-my-data-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(data, null, 1), 'application/json')
  }
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ ...card, padding: '16px 20px' }}>
        <h3 style={{ ...title(18), margin: '0 0 6px', color: '#fff' }}>Preferences</h3>
        <Row name="Show values & prices" hint="Turn off to hide every price, value and sticker."><Seg ariaLabel="Show values" value={p.showValues === false ? 'off' : 'on'} onChange={(v) => ctx.setPrefs({ showValues: v === 'on' })} options={[['on', 'Show'], ['off', 'Hide']]} /></Row>
        <Row name="Default currency" hint="New cards and totals."><Select ariaLabel="Default currency" value={p.currency || 'USD'} onChange={(v) => ctx.setPrefs({ currency: v })} width={200} options={CURRENCIES.map(c => [c, c + ' (' + CURRENCY_SIGN[c] + ')'])} /></Row>
        <Row name="Horizontal display" hint="Where the card name sits on landscape cards."><Seg ariaLabel="Name on horizontal cards" value={p.horizontalName || 'bottom'} onChange={(v) => ctx.setPrefs({ horizontalName: v })} options={[['bottom', 'Bottom'], ['middle', 'Middle']]} /></Row>
        <Row name="First-run tips" hint="The short hints on each screen."><button style={btnSmall} onClick={() => { ctx.setPrefs({ tipsSeen: {} }); ctx.say('Tips will show again.') }}>Show again</button></Row>
        <Row name="Library"><span style={muted}>{plural(cards, 'card')} · {plural(photos, 'photo')}</span></Row>
      </div>
      <div style={{ ...card, padding: '16px 20px' }}>
        <h3 style={{ ...title(18), margin: '0 0 6px', color: '#fff' }}>AI Autofill</h3>
        <p style={{ ...muted, margin: '0 0 6px' }}>Reads player, year, set, parallel, serial, grade and cert from your photos, then matches the card to Card HQ’s checklists first.</p>
        <Row name="On upload"><Seg ariaLabel="Autofill on upload" value={af.autofill} onChange={(v) => setAf({ autofill: v })} options={[['ask', 'Ask me first'], ['auto', 'Fill in automatically']]} /></Row>
        <Row name="Year style"><Seg ariaLabel="Year style" value={af.yearStyle} onChange={(v) => setAf({ yearStyle: v })} options={[['season', '2024-25'], ['single', '2024']]} /></Row>
        <Row name="Upper Deck series naming"><Seg ariaLabel="Upper Deck series naming" value={af.udSeries} onChange={(v) => setAf({ udSeries: v })} options={[['series', 'Upper Deck Series 1'], ['plain', 'Upper Deck']]} /></Row>
        <Row name="Pokémon spelling"><Seg ariaLabel="Pokémon spelling" value={af.pokemon} onChange={(v) => setAf({ pokemon: v })} options={[['accent', 'Pokémon'], ['plain', 'Pokemon']]} /></Row>
        <Row name="Card-number dashes"><Seg ariaLabel="Card number dashes" value={af.dashes} onChange={(v) => setAf({ dashes: v })} options={[['keep', 'EP-40'], ['remove', 'EP40']]} /></Row>
      </div>
      <div style={{ ...card, padding: '16px 20px' }}>
        <h3 style={{ ...title(18), margin: '0 0 6px', color: '#fff' }}>Sell value</h3>
        <FeeSettings />
      </div>
      <ShowOwnedToggle profile={profile} setProfile={setProfile} uid={ctx.uid} say={ctx.say} />
      <div style={{ ...card, padding: '16px 20px' }}>
        <h3 style={{ ...title(18), margin: '0 0 6px', color: '#fff' }}>Account</h3>
        <Row name="Import CSV" hint="Card Ladder exports, Panoply, TCDB, COMC, CollX, Ludex or your own spreadsheet."><button style={btnGhost} onClick={() => goTab('import')}>Import…</button></Row>
        <Row name="Download my data" hint="Every card, container, display copy, wantlist card and setting (JSON). CSV is under Import / Export."><button style={btnGhost} onClick={downloadAll}>Download</button></Row>
        <Row name="Add to Home Screen" hint={standalone ? 'Card HQ is installed on this device.' : ios ? 'In Safari: Share → Add to Home Screen.' : 'Open Card HQ like an app, full screen.'}>
          {!standalone && install ? <button style={btnAccent} onClick={async () => { install.prompt(); await install.userChoice.catch(() => {}); setInstall(null) }}>Install Card HQ</button> : null}
        </Row>
      </div>
    </div>
  )
}
