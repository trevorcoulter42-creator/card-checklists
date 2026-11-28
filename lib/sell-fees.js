// Sell value: what a card would bring after selling fees (Stats → Sell value).
// mode 'auction': eBay below the auction-house threshold, an auction house above it
// mode 'ebay':    eBay for everything · mode 'off': no Sell value shown
// eBay (most categories, 2026): 13.25% of the sale up to $7,500, 2.35% above that, plus $0.40 an order.
export const FEE_DEFAULTS = { mode: 'auction', threshold: 25000, auctionPct: 20 }

export function ebayNet(v) {
  if (!(v > 0)) return 0
  const fee = 0.1325 * Math.min(v, 7500) + 0.0235 * Math.max(0, v - 7500) + 0.4
  return Math.max(0, v - fee)
}
export function sellValue(v, fees = FEE_DEFAULTS) {
  const f = { ...FEE_DEFAULTS, ...(fees || {}) }
  if (!(v > 0) || f.mode === 'off') return 0
  if (f.mode === 'auction' && v >= (+f.threshold || 0)) return Math.max(0, v * (1 - (+f.auctionPct || 0) / 100))
  return ebayNet(v)
}

// rough rates to US$ for adding up cards valued in different currencies (Stats only)
export const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'JPY']
export const CURRENCY_SIGN = { USD: 'US$', CAD: 'C$', EUR: '€', GBP: '£', AUD: 'A$', JPY: '¥' }
const TO_USD = { USD: 1, CAD: 0.72, EUR: 1.08, GBP: 1.27, AUD: 0.66, JPY: 0.0067 }
export const convert = (v, from = 'USD', to = 'USD') => (v == null ? null : (+v) * (TO_USD[from || 'USD'] || 1) / (TO_USD[to || 'USD'] || 1))
