#!/bin/bash
# Measures every esbuild row three times (measure.mjs also executes every bundle and stops if one does not
# print the output its pair expects), checks the three runs are byte-identical, and writes
# everything to results-<UTC date>-comvi-<version>/; then builds the Vite apps three times, checks
# those builds are byte-identical too, and renders each in headless Chromium (Playwright from the
# js-sdk root; set CHROME to a Chromium executable when Playwright's own browser is missing).
#
# Needs Node 24: the gzip figures depend on the Node major. TZ is fixed to UTC so that the date
# every row prints does not depend on the machine.
set -eu
cd "$(dirname "$0")"
npm install --no-audit --no-fund
case "$(node --version)" in v24.*) ;; *) echo "Node 24 required, got $(node --version)" >&2; exit 1 ;; esac
export TZ=UTC
COMVI=$(node -p 'require("./node_modules/@comvi/core/package.json").version')
for p in react vue next svelte; do
  v=$(node -p "require('./node_modules/@comvi/$p/package.json').version")
  [ "$v" = "$COMVI" ] || { echo "@comvi/$p $v != @comvi/core $COMVI" >&2; exit 1; }
done
OUT="$PWD/results-$(date -u +%Y-%m-%d)-comvi-$COMVI"
rm -rf "$OUT"; mkdir -p "$OUT"
{ echo "node $(node --version)"; echo "npm $(npm --version)"; uname -sm; echo "TZ=$TZ"; npm ls --all; } > "$OUT/environment.txt" 2>&1 || true

rm -rf out results-run-*
for i in 1 2 3; do node measure.mjs "$i" > "$OUT/measure-run-$i.log"; done
for i in 2 3; do
  # Every column but the header comment: the bytes, the sha256 and the printed output of each row.
  if ! diff <(node -p 'JSON.stringify(require("./results-run-1.json").rows)') \
            <(node -p "JSON.stringify(require('./results-run-$i.json').rows)") > /dev/null; then
    echo "run $i differs from run 1" >&2; exit 1
  fi
done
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
for i in 2 3; do
  if ! diff <(node -p "JSON.stringify(require('$WORK/vite/results-vite-run-1.json').rows)") \
            <(node -p "JSON.stringify(require('$WORK/vite/results-vite-run-$i.json').rows)") > /dev/null; then
    echo "vite run $i differs from run 1" >&2; exit 1
  fi
done
(cd "$WORK/vite" && node render-check.mjs "$(git -C "$OLDPWD" rev-parse --show-toplevel)/package.json") > "$OUT/vite-render-check.log" || { cat "$OUT/vite-render-check.log" >&2; exit 1; }
mv "$WORK"/vite/results-vite-run-* "$OUT/"
rm -rf "$WORK"
echo "Results in $OUT"; cat "$OUT/results-run-1.md" "$OUT/results-vite-run-1.md" "$OUT/vite-render-check.log"
