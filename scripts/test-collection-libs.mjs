// node scripts/test-collection-libs.mjs — My Collection helpers: search syntax (lib/card-search.js),
// sell fees (lib/sell-fees.js), front/back pairing (lib/photo-pairs.js), card finder (lib/card-find.js).
import assert from 'node:assert/strict'
import { parseQuery, searchItems, printRunOf } from '../lib/card-search.js'
import { sellValue, ebayNet } from '../lib/sell-fees.js'
import { photoRole, pairPhotos } from '../lib/photo-pairs.js'
import { findCards, holderOf } from '../lib/card-find.js'

// ---- search ----
const items = [
  { id: 1, player: 'Connor McDavid', set_name: '2015-16 Upper Deck', section: 'Young Guns', card_n: '201', autographed: false, serial_no: null },
  { id: 2, player: 'Sidney Crosby', set_name: '2005-06 Upper Deck', section: 'Young Guns', card_n: '201', autographed: false },
  { id: 3, player: 'Connor Bedard', set_name: '2023-24 SP Authentic', section: 'Future Watch Autographs', card_n: '151', autographed: true, serial_no: '12/25' },
  { id: 4, player: 'Auston Matthews', set_name: '2016-17 The Cup', section: 'Rookie Patch Auto', card_n: '0089', print_run: 99, autographed: true, attrs: ['RC', 'Patch'] },
]
const ids = (q) => searchItems(items, q).map(x => x.id)
assert.deepEqual(ids(''), [1, 2, 3, 4])
assert.deepEqual(ids('connor'), [1, 3])
assert.deepEqual(ids('connor -bedard'), [1])
assert.deepEqual(ids('"young guns"'), [1, 2])
assert.deepEqual(ids('(Crosby, McDavid)'), [1, 2])
assert.deepEqual(ids('#201'), [1, 2])
assert.deepEqual(ids('#89'), [4])
assert.deepEqual(ids('auto /25'), [3])
assert.deepEqual(ids('/99 rc'), [4])
assert.deepEqual(ids('upper deck -"young guns"'), [])
assert.equal(printRunOf({ serial_no: '12/50' }), 50)
assert.deepEqual(parseQuery('a -b "c d" (e, f) #1 /5'), { words: ['a'], not: ['b'], phrases: ['c d'], any: [['e', 'f']], nums: ['1'], runs: [5] })

// ---- fees ----
assert.equal(Math.round(ebayNet(100) * 100) / 100, 100 - 13.25 - 0.4)
assert.equal(Math.round(ebayNet(10000) * 100) / 100, Math.round((10000 - (0.1325 * 7500 + 0.0235 * 2500 + 0.4)) * 100) / 100)
assert.equal(sellValue(30000), 24000)
assert.equal(sellValue(30000, { mode: 'ebay' }), ebayNet(30000))
assert.equal(sellValue(100, { mode: 'off' }), 0)

// ---- pairing ----
assert.deepEqual(photoRole('Scan 283 B.jpg'), { key: 'scan 283', side: 'back', base: 'Scan 283 B' })
assert.equal(photoRole('mcdavid_back.JPG').side, 'back')
assert.equal(photoRole('crosby-bb.png').side, 'back')
assert.equal(photoRole('crosby-F.png').side, 'front')
assert.equal(photoRole('Bob.jpg').side, 'front')          // a name that is just "B…" isn't a back
assert.equal(photoRole('Scan 283_1.jpg').key, 'scan 283_1')
const pairs = pairPhotos([{ name: 'mcdavid_back.jpg' }, { name: 'Scan 1.jpg' }, { name: 'McDavid.jpg' }, { name: 'scan 1 b.png' }, { name: 'lone back.jpg' }])
assert.deepEqual(pairs.map(p => [p.key, p.front?.name || null, p.back?.name || null]), [
  ['mcdavid', 'McDavid.jpg', 'mcdavid_back.jpg'], ['scan 1', 'Scan 1.jpg', 'scan 1 b.png'], ['lone', null, 'lone back.jpg']])

// ---- card finder: black scan bed, two cards (one tilted 8°) ----
function scan(W, H, rects) {
  const data = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < W * H; i++) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 8; data[i * 4 + 3] = 255 }
  for (const r of rects) {
    const c = Math.cos(r.a), s = Math.sin(r.a)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = x - r.cx, dy = y - r.cy, u = dx * c + dy * s, v = -dx * s + dy * c
      if (Math.abs(u) <= r.w / 2 && Math.abs(v) <= r.h / 2) { const i = (y * W + x) * 4; data[i] = 220; data[i + 1] = 200; data[i + 2] = 180 }
    }
  }
  return { data, width: W, height: H }
}
// 100 dpi: a raw card is 250×350, a slab 330×535
const img = scan(900, 700, [{ cx: 220, cy: 300, w: 250, h: 350, a: 0 }, { cx: 620, cy: 340, w: 330, h: 535, a: 8 * Math.PI / 180 }])
const found = findCards(img, { dpi: 100, maxSide: 900 })
assert.equal(found.length, 2)
assert.ok(found[0].cx < found[1].cx)
assert.equal(found[0].holder, 'raw'); assert.equal(found[1].holder, 'slab')
assert.ok(Math.abs(found[0].w - 250) < 12 && Math.abs(found[0].h - 350) < 12, JSON.stringify([found[0].w, found[0].h]))
assert.ok(Math.abs(found[1].angle * 180 / Math.PI - 8) < 2, String(found[1].angle * 180 / Math.PI))
assert.ok(found.every(f => f.sure))
assert.equal(holderOf(2.5, 3.5), 'raw'); assert.equal(holderOf(3.2, 4.0), 'one-touch'); assert.equal(holderOf(3.0, 4.1), 'card-saver')
console.log('collection libs: all tests passed')
