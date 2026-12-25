#!/bin/bash
# Puts the built game (dist/) on the gh-pages branch, which GitHub Pages serves at
# https://jkarrigan.github.io/candyland-golf/ . Run `npm run build` first.
# The branch only ever holds the newest build as a single commit, so the repo does not grow with each one.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f dist/index.html ] || { echo "No dist/index.html: run npm run build first." >&2; exit 1; }
site=$(mktemp -d)
trap 'rm -rf "$site"' EXIT
cp -R dist/. "$site"
cp desktop/THIRD_PARTY.txt "$site"
touch "$site/.nojekyll"
version=$(node -p "require('./package.json').version")
git -C "$site" init -q -b gh-pages
git -C "$site" config user.name "$(git config user.name)"
git -C "$site" config user.email "$(git config user.email)"
git -C "$site" config http.postBuffer 524288000
git -C "$site" add -A
git -C "$site" commit -q -m "Website: Candyland Golf $version ($(git rev-parse --short HEAD))"
git -C "$site" push --force "$(git remote get-url origin)" gh-pages
