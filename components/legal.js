// Shared layout for /terms and /privacy (server-rendered, CardHQ type system).
// DRAFT legal text written from what the code does — have it reviewed before relying on it.
import { BG, TEXT, TEXT_2, LABEL, LINE, ACCENT, ACCENT_TEXT, SANS, display, eyebrow } from '../lib/theme'

// Set this to the address collectors should write to; the footer hides "Contact" while it's empty.
export const CONTACT_EMAIL = ''
export const UPDATED = 'November 27, 2026'

function Mark() {
  return (
    <svg width="30" height="30" viewBox="0 0 96 96" aria-hidden="true">
      <path d="M14 32V14h18M64 14h18v18M82 64v18H64M32 82H14V64" fill="none" stroke="#ECEEF3" strokeWidth="7" strokeLinecap="square" />
      <path d="M61.4 34.6A19 19 0 1 0 61.4 61.4" fill="none" stroke={ACCENT} strokeWidth="12" />
    </svg>
  )
}

export function LegalFooter() {
  const link = { color: LABEL, fontSize: 13, textDecoration: 'none' }
  return (
    <nav aria-label="Legal" style={{ borderTop: '1px solid ' + LINE, marginTop: 24, padding: '22px 0 6px', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px 24px', fontFamily: SANS }}>
      <span style={{ color: LABEL, fontSize: 13 }}>© {new Date().getFullYear()} CardHQ</span>
      <a href="/" style={link}>Home</a>
      <a href="/terms" style={link}>Terms</a>
      <a href="/privacy" style={link}>Privacy</a>
      {CONTACT_EMAIL && <a href={'mailto:' + CONTACT_EMAIL} style={link}>{CONTACT_EMAIL}</a>}
    </nav>
  )
}

export function LegalPage({ title, children }) {
  return (
    <div style={{ background: BG, minHeight: '100vh', color: TEXT, fontFamily: SANS }}>
      <header style={{ borderBottom: '1px solid ' + LINE }}>
        <div style={{ maxWidth: 760, margin: '0 auto', padding: '0 24px', height: 76, display: 'flex', alignItems: 'center' }}>
          <a href="/" aria-label="CardHQ home" style={{ display: 'inline-flex', alignItems: 'center', gap: 12, textDecoration: 'none' }}>
            <Mark /><span style={{ fontWeight: 800, fontSize: 26, letterSpacing: '-0.03em', color: '#ECEEF3' }}>CardHQ</span>
          </a>
        </div>
      </header>
      <main style={{ maxWidth: 760, margin: '0 auto', padding: '56px 24px 40px' }}>
        <p style={{ ...eyebrow, color: ACCENT_TEXT, margin: '0 0 14px' }}>Last updated {UPDATED}</p>
        <h1 style={{ ...display, fontSize: 'clamp(44px, 7vw, 72px)', margin: '0 0 28px' }}>{title}</h1>
        <div className="hq-legal" style={{ color: TEXT_2, fontSize: 16, lineHeight: 1.7 }}>{children}</div>
        <LegalFooter />
      </main>
      <style>{`.hq-legal h2{font:700 20px ${SANS};color:${TEXT};margin:36px 0 10px}.hq-legal a{color:${ACCENT_TEXT}}.hq-legal ul{padding-left:20px}`}</style>
    </div>
  )
}

export const contactLine = () => CONTACT_EMAIL
  ? <>email <a href={'mailto:' + CONTACT_EMAIL}>{CONTACT_EMAIL}</a> or use “Report a problem” at the bottom of any page.</>
  : <>use “Report a problem” at the bottom of any CardHQ page.</>
