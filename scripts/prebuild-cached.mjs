// Runs the data prebuild (`npm run prebuild:full`) only when its inputs changed.
// Inputs = every git-tracked file under public/data, scripts/ and lib/ (blob hashes from the git index),
// so a deploy that only touches the UI (app/, components/, public/well/…) restores the previous
// generated files from Vercel's build cache (.next/cache, kept between deploys) in seconds instead of
// spending ~10 minutes rebuilding the player/team/grid indexes.
// Force a full run with PREBUILD_FULL=1.
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const CACHE = '.next/cache/cardhq-prebuild'
const sh = cmd => execSync(cmd, { encoding: 'utf8', maxBuffer: 1 << 30 })

let key = null
try {
  key = createHash('sha256').update(sh('git ls-files -s public/data scripts lib package.json')).digest('hex')
} catch (e) { console.log('[prebuild-cached] git unavailable, running full prebuild') }

const manifestPath = path.join(CACHE, 'manifest.json')
if (key && process.env.PREBUILD_FULL !== '1' && fs.existsSync(manifestPath)) {
  try {
    const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    if (m.key === key) {
      for (const f of m.files) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.copyFileSync(path.join(CACHE, 'files', f), f) }
      console.log(`[prebuild-cached] data unchanged, restored ${m.files.length} generated files from cache`)
      process.exit(0)
    }
    console.log('[prebuild-cached] data changed, rebuilding')
  } catch (e) { console.log('[prebuild-cached] cache unreadable, rebuilding', e.message) }
}

execSync('npm run prebuild:full', { stdio: 'inherit' })

if (key) {
  try {
    // Everything the prebuild wrote under public/: modified tracked files, new files and git-ignored outputs.
    const files = sh('git status --porcelain --ignored -uall -- public')
      .split('\n').filter(Boolean).map(l => l.slice(3).replace(/^"|"$/g, ''))
      .filter(f => fs.existsSync(f) && fs.statSync(f).isFile())
    fs.rmSync(CACHE, { recursive: true, force: true })
    for (const f of files) { const to = path.join(CACHE, 'files', f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(f, to) }
    fs.writeFileSync(manifestPath, JSON.stringify({ key, files }))
    console.log(`[prebuild-cached] cached ${files.length} generated files for the next deploy`)
  } catch (e) { console.log('[prebuild-cached] could not save cache (build continues)', e.message) }
}
