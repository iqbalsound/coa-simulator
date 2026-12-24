#!/usr/bin/env bash
# First push of this folder to GitHub over SSH.   Usage:  ./tools/publish.sh git@github.com:iqbalsound/coa-simulator.git
# Run it once; afterwards use the normal git add / commit / push.
set -euo pipefail
cd "$(dirname "$0")/.."
REMOTE="${1:-}"
[ -n "$REMOTE" ] || { echo "usage: $0 git@github.com:iqbalsound/coa-simulator.git"; exit 1; }
case "$REMOTE" in git@github.com:*|ssh://git@github.com/*) ;; *) echo "The address must be an SSH address (git@github.com:iqbalsound/coa-simulator.git), not https://"; exit 1;; esac
command -v git >/dev/null || { echo "git is not installed: sudo apt install git"; exit 1; }
[ -n "$(git config --global user.name || true)" ] || { echo "Set your name first:  git config --global user.name \"Iqbal Uddin Khan\""; exit 1; }
[ -n "$(git config --global user.email || true)" ] || { echo "Set your e-mail first: git config --global user.email \"iqbalsound@yahoo.com\""; exit 1; }
echo "Testing the SSH connection to GitHub ..."
set +e; OUTSSH="$(ssh -o StrictHostKeyChecking=accept-new -T git@github.com 2>&1)"; set -e
echo "$OUTSSH"
echo "$OUTSSH" | grep -q "successfully authenticated" || { echo; echo "SSH is not set up yet - follow Part 1 of docs/GITHUB-GUIDE.md, then run this script again."; exit 1; }
[ -d .git ] || git init -b main
git add -A
git commit -m "COA Simulator $(cat VERSION)" || echo "(nothing new to commit)"
git remote remove origin 2>/dev/null || true
git remote add origin "$REMOTE"
git push -u origin main
echo
echo "Pushed. Next: Settings -> Actions -> General -> Workflow permissions -> Read and write;"
echo "         Settings -> Pages -> Source: GitHub Actions;  then make a release with:"
echo "         git tag v$(cat VERSION) && git push origin v$(cat VERSION)"
