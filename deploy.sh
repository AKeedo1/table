#!/usr/bin/env bash
# Push local changes to GitHub Pages.
# Edit any file in this folder, then run: ./deploy.sh "what changed"
# Publishing stops unless every recipe's current version is saved and approved by Abdulla
# (node versions.cjs status / approve). Saved versions keep old cooked dinners readable.
set -e
MSG="${1:-update}"
cd "$(dirname "$0")"
node versions.cjs snapshot
if ! node versions.cjs check; then
  echo "Publishing stopped: approve the versions above first (node versions.cjs approve <recipe-id>)."
  exit 1
fi
git add .
git commit -m "$MSG" || echo "nothing to commit"
git push
echo "Pushed. GitHub Pages rebuilds in ~30 seconds."
