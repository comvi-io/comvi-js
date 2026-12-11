#!/bin/bash
# Run with TZ set to a zone other than UTC (../run.sh uses Pacific/Kiritimati): every app pins UTC.
# Builds every Nuxt app three times from scratch, checks every client chunk is byte-identical
# across the three builds, measures the client JS (measure.mjs), checks the server render and the
# page after hydration in Chromium, and writes everything to results-<UTC date>-comvi-<version>/.
#
#   ./run.sh               the @comvi/* version pinned in apps/comvi-nuxt-format/package.json
#   ./run.sh 0.8.0         re-pin @comvi/nuxt, @comvi/vue and @comvi/core of both Comvi apps to the
#                          published 0.8.0 first
#
# The apps are installed and built in a fresh temporary directory, because this checkout sits
# inside the js-sdk repository and Node would otherwise resolve anything missing from an app's own
# node_modules through the monorepo's node_modules. The lockfiles are copied back into apps/.
# Needs Node 24 (the gzip figures depend on the Node major) and Playwright's Chromium from the
# js-sdk root; set CHROME to a Chromium executable when Playwright's own browser is not installed.
set -eu
cd "$(dirname "$0")"
HERE="$PWD"
APPS="bare comvi-nuxt comvi-nuxt-format nuxt-i18n-format nuxt-i18n-format-lean"
CITED="$APPS"
if [ -n "${1:-}" ]; then
  for a in comvi-nuxt comvi-nuxt-format; do
    (cd "apps/$a" && npm pkg set "dependencies.@comvi/nuxt=$1" "dependencies.@comvi/vue=$1" "dependencies.@comvi/core=$1")
  done
fi
case "$(node --version)" in v24.*) ;; *) echo "Node 24 required, got $(node --version)" >&2; exit 1 ;; esac
PLAYWRIGHT_PKG="$(git rev-parse --show-toplevel)/package.json"

WORK=$(mktemp -d "${TMPDIR:-/tmp}/size-compare-nuxt.XXXXXX")
d="$WORK"; while [ "$d" != "/" ]; do d=$(dirname "$d"); [ ! -e "$d/node_modules" ] || { echo "$d/node_modules exists above $WORK" >&2; exit 1; }; done
for a in $APPS; do
  cp -R "apps/$a" "$WORK/$a"
  (cd "$WORK/$a" && npm install --no-audit --no-fund > npm-install.log 2>&1) || { cat "$WORK/$a/npm-install.log" >&2; exit 1; }
  cp "$WORK/$a/package.json" "$WORK/$a/package-lock.json" "apps/$a/"
done
COMVI=$(node -p "require('$WORK/comvi-nuxt-format/node_modules/@comvi/nuxt/package.json').version")
[ "$COMVI" = "$(node -p "require('$WORK/comvi-nuxt/node_modules/@comvi/nuxt/package.json').version")" ] || { echo "the two Comvi apps resolve different @comvi/nuxt versions" >&2; exit 1; }
OUT="$HERE/results-$(date -u +%Y-%m-%d)-comvi-$COMVI"
rm -rf "$OUT"; mkdir -p "$OUT/build-logs"
{
  echo "node $(node --version)"; echo "npm $(npm --version)"; uname -sm; echo "built in $WORK (no node_modules in any parent)"
  for a in $APPS; do echo; echo "== $a"; (cd "$WORK/$a" && npm ls --all); done
} > "$OUT/environment.txt" 2>&1 || true

cd "$WORK"
for n in 1 2 3; do
  for a in $APPS; do
    (cd "$a" && rm -rf .nuxt .output && npx nuxi build > "$OUT/build-logs/build-$a-run$n.txt" 2>&1) || { echo "build $a run $n failed" >&2; exit 1; }
    (cd "$a/.output/public/_nuxt" && find . -name '*.js' -type f | sort | xargs shasum -a 256) > "$OUT/build-logs/chunks-$a-run$n.sha256"
  done
  { echo "# measure.mjs, run $n, $(date -u +%FT%TZ), node $(node --version), nuxt $(node -p 'require("./bare/node_modules/nuxt/package.json").version')"; node "$HERE/measure.mjs" $APPS; } > "$OUT/measure-run$n.txt"
done
for n in 2 3; do
  for a in $APPS; do
    cmp -s "$OUT/build-logs/chunks-$a-run1.sha256" "$OUT/build-logs/chunks-$a-run$n.sha256" || { echo "$a: client chunks of run $n differ from run 1" >&2; exit 1; }
  done
  # the tables after the first two header lines (which carry the date and the load average)
  cmp -s <(tail -n +4 "$OUT/measure-run1.txt") <(tail -n +4 "$OUT/measure-run$n.txt") || { echo "measure run $n differs from run 1" >&2; exit 1; }
done
node "$HERE/render-check.mjs" "$PLAYWRIGHT_PKG" $APPS > "$OUT/render-check.txt" || { cat "$OUT/render-check.txt" >&2; exit 1; }
# render-check.mjs exits 0 only when every app renders its expected text, on the server and after
# hydration, with no console error or warning; count the OK lines as well.
[ "$(grep -c '  OK$' "$OUT/render-check.txt")" = "$(echo $APPS | wc -w | tr -d ' ')" ] || { echo "an app does not render its expected text" >&2; cat "$OUT/render-check.txt" >&2; exit 1; }
cd "$HERE"; rm -rf "$WORK"
echo "Results in $OUT"; sed -n '1,/^## Entry/p' "$OUT/measure-run1.txt"; cat "$OUT/render-check.txt"
