// Front/back pairing by file name (Upload cards, Scan Assist).
// A back is the same name + "B" / "Back" (or "BB") after a space, dash or underscore:
//   "Scan 283 B.jpg", "mcdavid_back.jpg", "crosby-bb.png". "F" / "front" marks a front.
// Case and extension are ignored; a back that comes in later still finds its front.

export function photoRole(fileName) {
  const base = String(fileName || '').replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]{2,5}$/i, '')
  const m = /^(.*?)[\s_\-]+(b|bb|back|f|front)$/i.exec(base)
  if (m && m[1].trim()) return { key: m[1].trim().toLowerCase(), side: /^f/i.test(m[2]) ? 'front' : 'back', base }
  return { key: base.trim().toLowerCase(), side: 'front', base }
}

// files: [{ name, ... }] -> [{ key, front, back }] in the order fronts appear; a back with no front stands alone
export function pairPhotos(files) {
  const by = new Map(), order = []
  for (const f of files) {
    const r = photoRole(f.name)
    let g = by.get(r.key)
    if (!g) { g = { key: r.key, front: null, back: null }; by.set(r.key, g); order.push(g) }
    if (r.side === 'back') { if (!g.back) g.back = f; else order.push({ key: r.key + '#' + order.length, front: null, back: f }) }
    else if (!g.front) g.front = f
    else order.push({ key: r.key + '#' + order.length, front: f, back: null })
  }
  return order
}
