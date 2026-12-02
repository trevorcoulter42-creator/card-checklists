#!/bin/bash
# Vercel "Ignored Build Step" (vercel.json ignoreCommand is capped at 256 chars, so it lives here).
# exit 0 = skip the build, exit 1 = build. Only main builds; skip when only job lists, docs or SQL changed.
[ "$VERCEL_GIT_COMMIT_REF" = "main" ] || exit 0
P=${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}
git cat-file -e "$P" 2>/dev/null || exit 1
git diff --quiet "$P" HEAD -- . ':(exclude)scripts/data/tcdb-hole-jobs.json' ':(exclude)scripts/data/catalog-hole-hints.json' ':(exclude)*.md' ':(exclude)scripts/sql'
