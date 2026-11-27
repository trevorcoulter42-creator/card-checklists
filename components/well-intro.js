'use client'
// "The Well" — full-screen 3D intro over the home page (public/well/well.js).
// Shows on a plain visit to / once per browser session; ?intro=1 replays it.
// Skipped for reduced-motion users and on any deep link (?set=, ?player=, …).
// The scene loads three.js from a CDN at runtime, so the app bundle is untouched.
import { useEffect, useRef, useState } from 'react'

const KEY = 'hq.well.seen'

export default function WellIntro() {
  const [show, setShow] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    const q = new URLSearchParams(location.search)
    const force = q.get('intro') === '1'
    let seen = false
    try { seen = sessionStorage.getItem(KEY) === '1' } catch {}
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (force || (!location.search && !seen && !calm)) setShow(true)
  }, [])

  useEffect(() => {
    if (!show || !ref.current) return
    const prevOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    let handle = null, done = false
    const finish = () => {
      if (done) return
      done = true
      try { sessionStorage.setItem(KEY, '1') } catch {}
      document.documentElement.style.overflow = prevOverflow
      if (new URLSearchParams(location.search).get('intro') === '1') history.replaceState(null, '', location.pathname)
      setShow(false)
    }
    // Native dynamic import of a static file (kept out of the bundler on purpose).
    const load = new Function('u', 'return import(u)')
    load('/well/well.js')
      .then(mod => mod.start(ref.current, { onExit: finish }))
      .then(h => { handle = h })
      .catch(err => { console.warn('[well] intro unavailable', err); finish() })
    return () => { document.documentElement.style.overflow = prevOverflow }
  }, [show])

  if (!show) return null
  return <div ref={ref} aria-label="Card HQ intro" style={{ position: 'fixed', inset: 0, zIndex: 2000, background: '#050404' }} />
}
