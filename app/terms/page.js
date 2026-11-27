import { LegalPage, contactLine } from '../../components/legal'

export const metadata = { title: 'Terms of Use — CardHQ', description: 'The terms for using CardHQ, the free sports card and TCG checklist database.', alternates: { canonical: '/terms' } }

export default function Terms() {
  return (
    <LegalPage title="Terms of Use">
      <p>CardHQ is a free checklist database and collection tracker for sports cards and trading card games. By using the site you agree to these terms.</p>

      <h2>Using CardHQ</h2>
      <p>You can browse every checklist without an account. Signing in (through your GrailFindr account) lets you save a collection, wantlist, My PC items and Grid history. You are responsible for your account and for what you post or upload.</p>

      <h2>Checklist data</h2>
      <p>Checklists are compiled from public sources and collector corrections, and are provided as-is. We work to make every set complete and accurate, but we don’t guarantee it — confirm print runs, parallels and card details before you buy, sell or grade. CardHQ is not affiliated with or endorsed by Topps, Panini, Upper Deck, Leaf, The Pokémon Company or any other manufacturer, league or players’ association; their names and marks belong to them.</p>

      <h2>What you add</h2>
      <p>You keep ownership of the photos, notes and corrections you add. You give CardHQ permission to store and display them as needed to run the features you use (for example, showing your corrections on a checklist, or “Owned by @you” if you turn that on). Don’t upload anything you don’t have the right to share, and don’t use CardHQ to harass people, spam, or scrape the site in a way that disrupts it.</p>

      <h2>Prices and links</h2>
      <p>Links to marketplaces and other sites are for convenience. We aren’t responsible for third-party sites, listings or transactions.</p>

      <h2>Changes and availability</h2>
      <p>CardHQ is free and may change, add or remove features at any time. We may suspend accounts that break these terms. If these terms change, the date above will change too.</p>

      <h2>Liability</h2>
      <p>To the extent the law allows, CardHQ is provided without warranties, and we aren’t liable for losses that come from using it or relying on its data.</p>

      <h2>Contact</h2>
      <p>Questions about these terms: {contactLine()}</p>
    </LegalPage>
  )
}
