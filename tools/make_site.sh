#!/usr/bin/env bash
# Builds the GitHub Pages site (the whole simulator runs in the browser, no server needed).
# Usage: tools/make_site.sh [output-folder]   (default: ./site)  - test locally with: python3 -m http.server -d site 8000
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-site}"
rm -rf "$OUT"; mkdir -p "$OUT"
cp -r internal/web/static/. "$OUT"/
cp VERSION "$OUT/VERSION"
cp LICENSE "$OUT/LICENSE.txt"
rm -f "$OUT/instructor"* 2>/dev/null || true
touch "$OUT/.nojekyll"
echo "site written to $OUT ($(du -sh "$OUT" | cut -f1)); version $(cat VERSION)"
