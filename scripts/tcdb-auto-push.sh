#!/bin/bash
# usage: scripts/tcdb-auto-push.sh <cardhq-tcdb-bu-NNN.json.gz>...
# Run from a cloud session with the repo at ./ and the catalog branch cloned at ../catalog:
#   git clone --depth 1 -b catalog --single-branch https://github.com/trevorcoulter42-creator/card-checklists ../catalog
# Unzips each export, drops held/deferred/err records, builds the catalog, prunes (CLAUDE.md), pushes.
# Set SESSION_URL to the running session's URL for the commit trailer.
set -e
REPO=$(cd "$(dirname "$0")/.." && pwd)
cd "$REPO"
TRAILER="Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: ${SESSION_URL:-unknown}"
NEW=()
for f in "$@"; do
  out="/tmp/$(basename "${f%.gz}" .json).new.json"
  gunzip -c "$f" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const d=JSON.parse(s);const n=d.filter(x=>!x.err&&!x.repair&&x.sections);require("fs").writeFileSync(process.argv[1],JSON.stringify(n));console.log(process.argv[1],"sets",n.length,"held",d.filter(x=>x.err==="held").length,"deferred",d.filter(x=>x.err==="deferred").length)})' "$out"
  NEW+=("$out")
done
MSG="Catalog: TCDB bottom-up auto import ($(basename "$1" .json.gz)$(if [ $# -gt 1 ]; then echo " +$(($#-1))"; fi))

$TRAILER"
for attempt in 1 2 3 4; do
  git fetch -q --depth 1 origin +main:refs/remotes/origin/main && git reset -q --hard origin/main
  git -C ../catalog fetch -q --depth 1 origin +catalog:refs/remotes/origin/catalog
  git -C ../catalog reset -q --hard origin/catalog
  node scripts/catalog-build.mjs ../catalog "${NEW[@]}"
  node scripts/catalog-prune.mjs ../catalog --write | tail -2
  (cd ../catalog && git add -A)
  if (cd ../catalog && git diff --cached --quiet); then echo "nothing new"; exit 0; fi
  (cd ../catalog && git commit -q -m "$MSG")
  if (cd ../catalog && git -c push.negotiate=true push -q origin HEAD:catalog); then
    (cd ../catalog && node -e 'const m=require("./manifest.json");console.log("pushed catalog;",m.sets,"sets",m.cards,"cards")')
    git add -A public/data/redirects.json scripts/data/catalog-hole-hints.json 2>/dev/null || true
    if ! git diff --cached --quiet; then
      git commit -q -m "Catalog prune after TCDB auto import: redirects + hole hints

$TRAILER"
      for m in 1 2 3; do
        if git -c push.negotiate=true push -q origin HEAD:main; then echo "pushed main prune files"; break; fi
        git fetch -q --depth 5 origin +main:refs/remotes/origin/main && git rebase -q origin/main || { git rebase --abort; echo "main rebase conflict; prune files not pushed"; break; }
      done
    fi
    exit 0
  fi
  echo "catalog push rejected (attempt $attempt), rebuilding on fresh catalog"
  sleep 5
done
exit 1
