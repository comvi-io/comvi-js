#!/bin/bash
# Measures every Vue row three times, checks the three runs are byte-identical, executes the
# bundles and renders the Vite apps in Chromium, and writes everything to results-<date>-<version>/.
#
#   ./run.sh               the @comvi/* version pinned in package.json
#   ./run.sh 0.8.0         re-pin @comvi/vue and @comvi/core to the published 0.8.0 first (GA check)
#
# Needs Node 24 (the gzip figures depend on the Node major) and Playwright's Chromium; set CHROME
# to a Chromium executable when Playwright's own browser is not installed.
set -eu
cd "$(dirname "$0")"
if [ -n "${1:-}" ]; then
  npm pkg set "dependencies.@comvi/vue=$1" "dependencies.@comvi/core=$1"
fi
npm install --no-audit --no-fund
case "$(node --version)" in v24.*) ;; *) echo "Node 24 required, got $(node --version)" >&2; exit 1 ;; esac
COMVI=$(node -p 'require("./node_modules/@comvi/vue/package.json").version')
OUT="$PWD/results-$(date -u +%Y-%m-%d)-comvi-$COMVI"
rm -rf "$OUT"; mkdir -p "$OUT"
{ echo "node $(node --version)"; echo "npm $(npm --version)"; uname -sm; npm ls --all; } > "$OUT/environment.txt" 2>&1 || true

cd esbuild
rm -rf out results-run-*
node tools/compile-vue-i18n-message.mjs > "$OUT/compile-vue-i18n-message.txt"
for i in 1 2 3; do node measure.mjs "$i" > /dev/null; done
for i in 2 3; do
  if ! diff <(cut -d'|' -f2-7 results-run-1.md | tail -n +4) <(cut -d'|' -f2-7 "results-run-$i.md" | tail -n +4) > /dev/null; then
    echo "esbuild run $i differs from run 1" >&2; exit 1
  fi
done
node run-bundles.mjs > "$OUT/esbuild-rendered-bundles.log"
NODE_ENV=production node check-plural-selection.mjs > "$OUT/esbuild-check-plural-selection.log"
mv results-run-* "$OUT/"; for f in "$OUT"/results-run-*; do mv "$f" "$OUT/esbuild-$(basename "$f")"; done
cd ../vite
rm -f results-vite-run-*
for i in 1 2 3; do node measure-vite.mjs "$i" > /dev/null; done
for i in 2 3; do
  if ! diff <(tail -n +3 results-vite-run-1.md) <(tail -n +3 "results-vite-run-$i.md") > /dev/null; then
    echo "vite run $i differs from run 1" >&2; exit 1
  fi
done
node render-check.mjs "$(git rev-parse --show-toplevel)/package.json" > "$OUT/vite-render-check.log"
mv results-vite-run-* "$OUT/"
echo "Results in $OUT"; cat "$OUT"/esbuild-results-run-1.md "$OUT"/results-vite-run-1.md "$OUT"/*.log
