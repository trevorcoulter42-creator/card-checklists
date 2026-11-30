// TCDB bottom-up auto scraper (Mac mini, one per IP). Inject into a tcdb.com tab:
//   window.__orderSeed = ["Soccer","Racing","Cricket","Non-Sport","Baseball"]; window.__expN = 191
//   eval(await (await fetch("https://raw.githubusercontent.com/trevorcoulter42-creator/card-checklists/main/scripts/tcdb-auto.js?t="+Date.now())).text())
// Optional seeds before injecting: window.__seedDeferred / __seedHeld (project doc seed.js).
// Status (small, cheap to read): __autoStatus()
// Saves itself every 6 h (__autoSave). Manual alternative (no Chrome setting needed): open a helper tab on https://www.tcdb.com/favicon.ico,
//   run the listener below there, then __autoExport() here.
//   Listener: const ch=new BroadcastChannel('cardhq-auto');ch.onmessage=e=>{if(!e.data||!e.data.blob)return;const a=document.createElement('a');a.href=URL.createObjectURL(e.data.blob);a.download=e.data.name;document.body.appendChild(a);a.click();ch.postMessage({ack:e.data.name})} The helper saves
//   cardhq-tcdb-bu-NNN.json.gz to Downloads and acks; only then are the sets freed.
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  window.__gen = (window.__gen || 0) + 1;
  const g = window.__gen;
  window.__of = window.__of || window.fetch.bind(window);
  window.__thr = { gap: 1500, floor: 1500, next: 0, ok: 0, blk: 0, run: 0 };
  window.__log = []; window.__fail = [];
  window.__Q = []; window.__imp = window.__imp || []; window.__expIdx = window.__expIdx || 0;
  window.__deferred = window.__seedDeferred || window.__deferred || [];
  window.__held = window.__seedHeld || window.__held || [];
  window.__order = window.__orderSeed || ["Soccer", "Racing", "Cricket", "Non-Sport", "Baseball"];
  window.__expN = window.__expN || 191;
  window.__bstat = { sport: null, year: null, found: 0, queued: 0, done: false, perSport: {} };

  const src = await (await window.__of('https://raw.githubusercontent.com/trevorcoulter42-creator/card-checklists/main/scripts/tcdb-browser-scrape.js?t=' + Date.now())).text();
  (0, eval)(src);

  // have-set: everything already on the site, same key as catalog-build.mjs
  const STOP = new Set(['and', 'the', 'card', 'cards', 'trading', 'checklist', 'checklists', 'x', 'edition', 'series', 'set', 'mlb', 'nba', 'nfl', 'nhl', 'mma', 'autographed', 'photo', 'box', 'ud', 'upper', 'deck', 'panini', 'topps', 'hobby', 'entertainment', 'baseball', 'basketball', 'football', 'hockey', 'soccer', 'racing', 'wrestling', 'golf', 'tennis', 'boxing', 'ufc', 'non', 'sport', 'scp']);
  const slugify = s => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const key = (slug, sport) => (sport || '') + '|' + slug.toLowerCase().replace(/^(\d{2})-(\d{2})-/, '20$1-').replace(/(^|-)((?:19|20)\d{2})-\d{2}(?=-)/, '$1$2').split('-').filter(t => t && !STOP.has(t)).sort().join('-');
  window.__key = key; window.__slugify = slugify;
  const NONSPORT = new Set(['Entertainment', 'Lorcana', 'Magic', 'One Piece', 'Pokémon', 'Pokemon', 'Yu-Gi-Oh!']);
  const vis = await (await window.__of('https://raw.githubusercontent.com/trevorcoulter42-creator/card-checklists/catalog/index/visible.json?t=' + Date.now())).json();
  const stat = await (await window.__of('https://raw.githubusercontent.com/trevorcoulter42-creator/card-checklists/main/public/data/index.json?t=' + Date.now())).json();
  window.__have = new Set();
  for (const s of (vis.sets || []).concat(stat.sets || [])) {
    window.__have.add(key(s.slug, s.sport));
    if (NONSPORT.has(s.sport)) window.__have.add(key(s.slug, 'Non-Sport'));
  }
  for (const d of window.__deferred.concat(window.__held)) window.__have.add('sid:' + d.sid);
  for (const d of window.__imp) window.__have.add('sid:' + d.sid);

  // throttle: ~40 req/min max, backs off on 429/challenge. Don't loosen (TCDB allows ~42/min per IP).
  // On a Cloudflare check: wait 5 min and retry, never drop the set. ~24 req/min.
  window.__thr.floor = 2500; window.__thr.gap = 2500; window.__cfWait = 0;
  window.__go = async (u) => {
    const T = window.__thr;
    for (let i = 1; i <= 6; ) {
      const now = Date.now(); const slot = Math.max(now, T.next); T.next = slot + T.gap;
      if (slot > now) await sleep(slot - now);
      try {
        const r = await window.__of(u, { credentials: 'include' });
        if (r.status === 404 || /Error404/.test(r.url)) return null;
        const h = await r.text();
        const ch = /<title>\s*Just a moment/i.test(h);
        if (r.ok && !ch) { T.ok++; window.__cfWait = 0; T.gap = Math.max(T.floor, T.gap * 0.97); return new DOMParser().parseFromString(h, 'text/html'); }
        T.blk++; window.__log.push(new Date().toISOString().slice(11, 16) + ' ch ' + r.status); if (window.__log.length > 50) window.__log.shift();
        if (ch || r.status === 403) { window.__cfWait = window.__cfWait || Date.now(); T.next = Date.now() + 300000; continue; }
        i++; T.gap = Math.min(8000, T.gap * 1.5); T.next = Date.now() + 30000 * i;
      } catch (e) { window.__log.push('err'); i++; await sleep(5000) }
    }
    window.__fail.push(u); return null;
  };

  window.__checklist = async (sid, path) => {
    const all = [], seen = new Set();
    for (let pg = 1; pg <= 80; pg++) {
      const d = await window.__go('/Checklist.cfm/sid/' + sid + '/' + path + (pg > 1 ? '?PageIndex=' + pg : ''));
      if (!d) return pg === 1 ? null : all;
      let fresh = 0;
      for (const c of window.__tcdb.rowsOf(d)) { const k = c.n + '|' + c.p + '|' + (c.t || '') + '|' + (c.x || ''); if (!seen.has(k)) { seen.add(k); all.push(c); fresh++ } }
      const hasNext = [...d.querySelectorAll('a')].some(a => (a.getAttribute('href') || '').includes('PageIndex=' + (pg + 1)));
      if (!hasNext || !fresh) break;
    }
    return all;
  };

  window.__scrapeSet = async (t) => {
    const ins = await window.__go('/Inserts.cfm/sid/' + t.sid + '/' + t.path);
    const subs = new Map();
    if (ins) for (const a of ins.querySelectorAll('a[href*="/sid/"]')) {
      const m = (a.getAttribute('href') || '').match(/^\/(?:Checklist|ViewSet)\.cfm\/sid\/(\d+)\/([^/?#]+)/);
      const title = a.textContent.replace(/\s+/g, ' ').trim();
      if (m && title && m[1] !== String(t.sid) && !subs.has(m[1])) subs.set(m[1], { title, path: m[2] });
    }
    const base = await window.__checklist(t.sid, t.path);
    const sections = []; if (base && base.length) sections.push({ title: 'Base', cards: base });
    const pre = t.name + ' ';
    for (const [sid, { title, path }] of subs) {
      const cards = await window.__checklist(sid, path);
      if (cards && cards.length) sections.push({ title: title.startsWith(pre) ? title.slice(pre.length) : title, cards });
    }
    return sections;
  };

  window.__enq = (x) => {
    if (/^\d{4}(-\d{2})? Wild Card /.test(x.name)) window.__deferred.push(x);
    else if (+x.year >= 2027) window.__held.push(x);
    else window.__Q.push(x);
  };

  window.__builder = async () => {
    const B = window.__bstat, seen = new Set();
    for (const sp of window.__order) {
      B.sport = sp; B.perSport[sp] = { found: 0, queued: 0 };
      const yd = await window.__go('/ViewAll.cfm/sp/' + encodeURIComponent(sp) + '?MODE=Years');
      if (!yd) continue;
      const years = [...new Set([...yd.querySelectorAll('a[href*="/year/"]')].map(a => +(((a.getAttribute('href') || '').match(/\/year\/(\d{4})/) || [])[1])).filter(Boolean))].sort((a, b) => a - b);
      B.perSport[sp].years = years.length;
      for (const y of years) {
        while (window.__Q.length > 300) { if (window.__gen !== g) return; await sleep(10000) }
        if (window.__gen !== g) return;
        B.year = y;
        const d = await window.__go('/ViewAll.cfm/sp/' + encodeURIComponent(sp) + '/year/' + y);
        if (!d) continue;
        for (const a of d.querySelectorAll('a[href*="/ViewSet.cfm/sid/"]')) {
          const m = (a.getAttribute('href') || '').match(/\/ViewSet\.cfm\/sid\/(\d+)\/([^/?#]+)/);
          const name = a.textContent.replace(/\s+/g, ' ').trim();
          if (!m || !name || seen.has(m[1])) continue;
          seen.add(m[1]); B.found++; B.perSport[sp].found++;
          if (window.__have.has('sid:' + m[1]) || window.__have.has(key(slugify(name), sp))) continue;
          B.queued++; B.perSport[sp].queued++;
          window.__enq({ sid: m[1], path: m[2], name, year: y, sport: sp });
        }
      }
    }
    B.done = true;
  };

  window.__worker = async (gen) => {
    while (window.__gen === gen) {
      const t = window.__Q.shift();
      if (!t) { if (window.__bstat.done) return; await sleep(5000); continue }
      try {
        const sections = await window.__scrapeSet(t);
        if (sections.length) window.__imp.push({ sid: t.sid, name: t.name, year: t.year, sport: t.sport, sections });
        else window.__imp.push({ sid: t.sid, name: t.name, sport: t.sport, err: 'empty' });
      } catch (e) { window.__imp.push({ sid: t.sid, name: t.name, sport: t.sport, err: String(e).slice(0, 200) }) }
    }
  };

  // ---- cheap status + export ----
  window.__autoStatus = () => {
    const T = window.__thr, B = window.__bstat, pend = window.__imp.length - window.__expIdx;
    return { gen: window.__gen, sport: B.sport, year: B.year, done: B.done, queue: window.__Q.length, scraped: window.__imp.length, unexported: pend, nextFile: window.__expN, saves: (window.__saves || []).slice(-2), ok: T.ok, blocked: T.blk, gapMs: Math.round(T.gap), lastLog: window.__log.slice(-3), fail: window.__fail.length };
  };
  window.__autoExport = async (maxSets = 4000) => {
    const end = Math.min(window.__imp.length, window.__expIdx + maxSets);
    const recs = window.__imp.slice(window.__expIdx, end).filter(r => !r.err && r.sections);
    const deferred = window.__deferred.filter(d => !d.exported).map(d => ({ ...d, err: 'deferred' }));
    const held = window.__held.map(d => ({ ...d, err: 'held' }));
    if (!recs.length) return { exported: 0, note: 'nothing new' };
    const name = 'cardhq-tcdb-bu-' + String(window.__expN).padStart(3, '0') + '.json.gz';
    const json = JSON.stringify(recs.concat(deferred, held));
    const blob = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
    const ch = new BroadcastChannel('cardhq-auto');
    const ack = await new Promise(res => { const to = setTimeout(() => res(false), 20000); ch.onmessage = e => { if (e.data && e.data.ack === name) { clearTimeout(to); res(true) } }; ch.postMessage({ name, blob }) });
    ch.close();
    if (!ack) return { exported: 0, error: 'no ack from helper tab' };
    for (let i = window.__expIdx; i < end; i++) { window.__imp[i].sections = null; window.__imp[i].exported = true }
    window.__deferred.forEach(d => d.exported = true);
    window.__expIdx = end; window.__expN++;
    return { exported: recs.length, file: name, mb: +(blob.size / 1e6).toFixed(1), rawMb: +(json.length / 1e6).toFixed(1), more: window.__imp.length - window.__expIdx };
  };

  // Self-save: every 6 h this tab downloads its own batch (needs Chrome's "automatic downloads" allowed
  // for tcdb.com). The Downloads sweep moves it into the project folder; a scheduled cloud task pushes it.
  window.__autoSave = async () => {
    const end = window.__imp.length;
    const recs = window.__imp.slice(window.__expIdx, end).filter(r => !r.err && r.sections);
    if (!recs.length) return { saved: 0 };
    const name = 'cardhq-tcdb-bu-' + String(window.__expN).padStart(3, '0') + '.json.gz';
    const json = JSON.stringify(recs.concat(window.__held.map(d => ({ ...d, err: 'held' }))));
    const blob = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    for (let i = window.__expIdx; i < end; i++) { window.__imp[i].sections = null; window.__imp[i].exported = true }
    window.__expIdx = end; window.__expN++;
    (window.__saves = window.__saves || []).push({ at: new Date().toISOString(), name, sets: recs.length, mb: +(blob.size / 1e6).toFixed(1) });
    return window.__saves.at(-1);
  };
  (async () => { while (window.__gen === g) { await sleep(6 * 3600e3); if (window.__gen === g) await window.__autoSave().catch(e => window.__log.push('save ' + e)) } })();

  window.__builder();
  window.__worker(g); window.__worker(g);
  window.__rebuilt = { at: new Date().toISOString(), have: window.__have.size, deferred: window.__deferred.length, held: window.__held.length };
})().catch(e => { window.__rebuildErr = String(e) });

'started'
