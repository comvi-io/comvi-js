#!/bin/bash
# Measures every core and React row three times, checks the three runs are byte-identical,
# executes the bundles and the plural-selection check, and writes everything to
# results-<UTC date>-comvi-<version>/.
#
#   ./run.sh               the @comvi/* version pinned in package.json
#   ./run.sh 0.8.0         re-pin @comvi/core and @comvi/react to the published 0.8.0 first (GA check)
#
# Needs Node 24 (the gzip figures depend on the Node major).
set -eu
cd "$(dirname "$0")"
if [ -n "${1:-}" ]; then
  npm pkg set "dependencies.@comvi/core=$1" "dependencies.@comvi/react=$1"
fi
npm install --no-audit --no-fund
case "$(node --version)" in v24.*) ;; *) echo "Node 24 required, got $(node --version)" >&2; exit 1 ;; esac
COMVI=$(node -p 'require("./node_modules/@comvi/core/package.json").version')
REACT_V=$(node -p 'require("./node_modules/@comvi/react/package.json").version')
[ "$COMVI" = "$REACT_V" ] || { echo "@comvi/core $COMVI != @comvi/react $REACT_V" >&2; exit 1; }
OUT="$PWD/results-$(date -u +%Y-%m-%d)-comvi-$COMVI"
rm -rf "$OUT"; mkdir -p "$OUT"
{ echo "node $(node --version)"; echo "npm $(npm --version)"; uname -sm; npm ls --all; } > "$OUT/environment.txt" 2>&1 || true

rm -rf out results-run-*
for i in 1 2 3; do node measure.mjs "$i" > /dev/null; done
for i in 2 3; do
  if ! diff <(cut -d'|' -f2-7 results-run-1.md | tail -n +4) <(cut -d'|' -f2-7 "results-run-$i.md" | tail -n +4) > /dev/null; then
    echo "esbuild run $i differs from run 1" >&2; exit 1
  fi
done
NODE_ENV=production node run-bundles.mjs > "$OUT/rendered-bundles.log"
NODE_ENV=production node check-plural-selection.mjs > "$OUT/check-plural-selection.log"
mv results-run-* "$OUT/"
echo "Results in $OUT"; cat "$OUT"/results-run-1.md "$OUT"/*.log
