#!/bin/bash
# Measures every esbuild row three times (measure.mjs also executes every bundle and stops if one does not
# print the output its pair expects), checks the three runs are byte-identical, and writes
# everything to results-<UTC date>-comvi-<version>/; then builds the Vite apps three times, checks
# those builds are byte-identical too, and renders each in headless Chromium (Playwright from the
# js-sdk root; set CHROME to a Chromium executable when Playwright's own browser is missing).
#
# Needs Node 24: the gzip figures depend on the Node major. Every fixture pins the date to UTC
# itself; the runs use a time zone 14 hours ahead of UTC, where the date printed would be a day
# later if a fixture fell back to the host's time zone.
set -eu
cd "$(dirname "$0")"
npm install --no-audit --no-fund
case "$(node --version)" in v24.*) ;; *) echo "Node 24 required, got $(node --version)" >&2; exit 1 ;; esac
export TZ=Pacific/Kiritimati
COMVI=$(node -p 'require("./node_modules/@comvi/core/package.json").version')
for p in react vue next svelte; do
  v=$(node -p "require('./node_modules/@comvi/$p/package.json').version")
  [ "$v" = "$COMVI" ] || { echo "@comvi/$p $v != @comvi/core $COMVI" >&2; exit 1; }
done
OUT="$PWD/results-$(date -u +%Y-%m-%d)-comvi-$COMVI"
rm -rf "$OUT"; mkdir -p "$OUT"
{ echo "node $(node --version)"; echo "npm $(npm --version)"; uname -sm; echo "TZ=$TZ"; npm ls --all; } > "$OUT/environment.txt" 2>&1 || true

rm -rf out results-run-*
for i in 1 2 3; do node measure.mjs "$i" > "$OUT/measure-run-$i.txt"; done
node compare-runs.mjs results-run-1.json results-run-2.json results-run-3.json
mv results-run-* "$OUT/"
rm -rf out

# The Vite apps (vite/): built in a fresh directory with no node_modules in any parent, because
# this one sits inside the js-sdk repository and Vite would resolve anything missing from this
# directory's node_modules through the monorepo's. measure-vite.mjs also fails if a source map
# names a file from outside the copy.
WORK=$(mktemp -d "${TMPDIR:-/tmp}/size-compare-vite.XXXXXX")
d="$WORK"; while [ "$d" != "/" ]; do d=$(dirname "$d"); [ ! -e "$d/node_modules" ] || { echo "$d/node_modules exists above $WORK" >&2; exit 1; }; done
cp package.json package-lock.json "$WORK/"; cp -R vite "$WORK/vite"; rm -rf "$WORK"/vite/apps/*/dist
(cd "$WORK" && npm ci --no-audit --no-fund > npm-ci.log 2>&1) || { cat "$WORK/npm-ci.log" >&2; exit 1; }
(cd "$WORK/vite" && for i in 1 2 3; do node measure-vite.mjs "$i" > /dev/null; done)
node compare-runs.mjs "$WORK"/vite/results-vite-run-{1,2,3}.json
(cd "$WORK/vite" && node render-check.mjs "$(git -C "$OLDPWD" rev-parse --show-toplevel)/package.json") > "$OUT/vite-render-check.txt" || { cat "$OUT/vite-render-check.txt" >&2; exit 1; }
mv "$WORK"/vite/results-vite-run-* "$OUT/"
rm -rf "$WORK"
echo "Results in $OUT"; cat "$OUT/results-run-1.md" "$OUT/results-vite-run-1.md" "$OUT/vite-render-check.txt"
