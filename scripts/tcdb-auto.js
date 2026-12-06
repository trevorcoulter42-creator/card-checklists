// TCDB bottom-up auto scraper (Mac mini, one per IP). Inject into a tcdb.com tab:
//   window.__orderSeed = ["Soccer","Racing","Cricket","Non-Sport","Baseball"]; window.__expN = 191
//   eval(await (await fetch("https://raw.githubusercontent.com/trevorcoulter42-creator/card-checklists/main/scripts/tcdb-auto.js?t="+Date.now())).text())
// Optional seeds before injecting: window.__seedDeferred / __seedHeld (project doc seed.js).
// Status (small, cheap to read): __autoStatus()
// Every finished set goes to IndexedDB at once (survives reload). Save via a fresh favicon.ico tab; see __markSaved.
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
  // Every finished set is written to IndexedDB ('cardhq'/'sets') at once, so a reload or crash loses nothing.
  window.__idb = await new Promise((res, rej) => { const q = indexedDB.open('cardhq', 1); q.onupgradeneeded = () => q.result.createObjectStore('sets', { keyPath: 'sid' }); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error) });
  window.__idbPut = (rec) => new Promise(res => { const t = window.__idb.transaction('sets', 'readwrite'); t.objectStore('sets').put(rec); t.oncomplete = () => res(true); t.onerror = () => res(false) });
  window.__idbAll = () => new Promise(res => { const q = window.__idb.transaction('sets').objectStore('sets').getAll(); q.onsuccess = () => res(q.result) });
  for (const r of await window.__idbAll()) window.__have.add('sid:' + r.sid);

  // throttle: backs off on 429/challenge. Don't loosen (TCDB allows ~42/min per IP).
  // 2026-12-06: back to 2.5 s (~24/min). The 10 s gap still got Cloudflare checks about every 30 min, and modern sets
  // need 50-200 requests each, so 10 s made them take 10-30 min apiece. Earlier note: a 10 s test run
  // had none. On a Cloudflare check: push to Trevor's phone (ntfy topic below), wait 5 min and retry, never drop the set.
  window.__thr.floor = 2500; window.__thr.gap = 2500; window.__cfWait = 0;
  window.__ntfyTopic = window.__ntfyTopic || 'cardhq-tcdb-trevor';
  window.__notify = (msg) => { try { window.__of('https://ntfy.sh/' + window.__ntfyTopic, { method: 'POST', body: msg, headers: { Title: 'TCDB verify needed', Priority: 'high', Tags: 'warning' } }).catch(() => {}) } catch (e) {} };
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
        if (ch || r.status === 403) { if (!window.__cfWait) window.__notify('Cloudflare check on the Mac mini. Open a new tcdb.com tab, tick the box; scraping resumes within 5 min.'); window.__cfWait = window.__cfWait || Date.now(); T.next = Date.now() + 300000; continue; }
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
    // resume where the last run's builder got to (saved in localStorage), so a restart doesn't re-walk years
    let resume = null; try { resume = JSON.parse(localStorage.getItem('cardhq-builder') || 'null') } catch (e) {}
    const order = window.__order.slice(resume && window.__order.includes(resume.sport) ? window.__order.indexOf(resume.sport) : 0);
    for (const sp of order) {
      B.sport = sp; B.perSport[sp] = { found: 0, queued: 0 };
      const yd = await window.__go('/ViewAll.cfm/sp/' + encodeURIComponent(sp) + '?MODE=Years');
      if (!yd) continue;
      const years = [...new Set([...yd.querySelectorAll('a[href*="/year/"]')].map(a => +(((a.getAttribute('href') || '').match(/\/year\/(\d{4})/) || [])[1])).filter(Boolean))].sort((a, b) => a - b);
      B.perSport[sp].years = years.length;
      for (const y of years) {
        if (resume && resume.sport === sp && y < resume.year) continue;
        if (window.__minYear && y < window.__minYear) continue; // catch-up pass: only recent years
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
        window.__resumeAt = { sport: sp, year: y };
      }
    }
    B.done = true;
  };

  // persist the resume point when the queue has drained past it
  // resume point = earliest set not yet finished (in flight or queued); else where the builder got to
  window.__inflight = new Set();
  setInterval(() => {
    const ord = window.__order, pend = [...window.__inflight, ...window.__Q];
    let at = window.__resumeAt;
    for (const t of pend) if (!at || ord.indexOf(t.sport) < ord.indexOf(at.sport) || (t.sport === at.sport && +t.year < +at.year)) at = { sport: t.sport, year: +t.year };
    if (at) try { localStorage.setItem('cardhq-builder', JSON.stringify(at)) } catch (e) {}
  }, 30000);
  window.__worker = async (gen) => {
    while (window.__gen === gen) {
      const t = window.__Q.shift();
      if (!t) { if (window.__bstat.done) return; await sleep(5000); continue }
      window.__inflight.add(t);
      try {
        const sections = await window.__scrapeSet(t);
        if (sections.length) { const rec = { sid: t.sid, name: t.name, year: t.year, sport: t.sport, sections }; await window.__idbPut({ ...rec, saved: null }); window.__imp.push({ sid: t.sid, name: t.name, sport: t.sport, n: sections.length }) }
        else { await window.__idbPut({ sid: t.sid, name: t.name, saved: 'empty' }); window.__imp.push({ sid: t.sid, name: t.name, sport: t.sport, err: 'empty' }) } // remembered so restarts skip it
      } catch (e) { window.__imp.push({ sid: t.sid, name: t.name, sport: t.sport, err: String(e).slice(0, 200) }) }
      window.__inflight.delete(t);
    }
  };

  // ---- cheap status + export ----
  window.__autoStatus = () => {
    const T = window.__thr, B = window.__bstat;
    return { gen: window.__gen, sport: B.sport, year: B.year, done: B.done, queue: window.__Q.length, scraped: window.__imp.length, nextFile: window.__expN, ok: T.ok, blocked: T.blk, gapMs: Math.round(T.gap), lastLog: window.__log.slice(-3), fail: window.__fail.length };
  };
  // Saving: a fresh tab on https://www.tcdb.com/favicon.ico reads unsaved sets from IndexedDB, downloads
  // cardhq-tcdb-bu-NNN.json.gz, and only after the file is seen on disk are they marked saved:
  //   await __markSaved(name, sids)   (run in this tab)
  window.__markSaved = async (name, sids) => { const set = new Set(sids.map(String)); let n = 0; for (const r of await window.__idbAll()) if (set.has(String(r.sid)) && !r.saved) { await window.__idbPut({ sid: r.sid, name: r.name, saved: name }); n++ } return n };
  clearInterval(window.__titleTimer);
  window.__titleTimer = setInterval(() => { document.title = window.__cfWait ? '⚠️ VERIFY NEEDED – TCDB' : '✅ Scraping (' + window.__imp.length + ')' }, 5000);

  window.__builder();
  window.__worker(g); window.__worker(g);
  window.__rebuilt = { at: new Date().toISOString(), have: window.__have.size, deferred: window.__deferred.length, held: window.__held.length };
})().catch(e => { window.__rebuildErr = String(e) });

'started'
