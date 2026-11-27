import { LegalPage, contactLine } from '../../components/legal'

export const metadata = { title: 'Privacy Policy — CardHQ', description: 'What CardHQ collects, why, and the choices you have.', alternates: { canonical: '/privacy' } }

export default function Privacy() {
  return (
    <LegalPage title="Privacy Policy">
      <p>CardHQ is free and doesn’t sell your data or show ads. This page explains what we store and why.</p>

      <h2>Browsing without an account</h2>
      <p>We count visits and page views with Vercel Web Analytics, which doesn’t use cookies. Some preferences (like your Grid picks and filters) are saved in your own browser’s local storage and never leave your device unless you sign in.</p>

      <h2>If you sign in</h2>
      <ul>
        <li><b>Account:</b> sign-in is handled by GrailFindr, a companion app that shares the same account. We receive your user ID and the username you choose.</li>
        <li><b>Your collection:</b> cards you check off, your wantlist, My PC players, teams and chases, notes, and Grid history, stored in our database (Supabase).</li>
        <li><b>Photos:</b> card photos you upload are stored in our file storage (Cloudflare R2).</li>
        <li><b>Feedback:</b> problem reports and feature ideas you send.</li>
      </ul>
      <p>Your collection is private to you. It only appears to others if you turn on “Show my collection on checklists”, and then only as your username next to cards you own — never prices, values, grades, notes or photos. You can turn it off any time in My Collection.</p>

      <h2>Instagram import</h2>
      <p>If you use Import from Instagram, the posts you choose are read in your browser. Each photo is resized, saved to our storage, and sent with its caption to an AI vision model (Anthropic) to identify which cards it shows. Results are cached so re-imports don’t resend the photo. We don’t connect to your Instagram account.</p>

      <h2>Service providers</h2>
      <p>We use Vercel (hosting and analytics), Supabase (database), Cloudflare (photo storage) and Anthropic (card identification for imports) only to run these features.</p>

      <h2>Your choices</h2>
      <p>You can edit or remove cards, notes and photos in My Collection. To have your account and data deleted, {contactLine()}</p>

      <h2>Changes</h2>
      <p>If this policy changes, the date above will change too.</p>
    </LegalPage>
  )
}
