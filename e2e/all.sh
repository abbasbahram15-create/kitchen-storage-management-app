#!/bin/sh
# Runs the walk-throughs at the same time.
cd "$(dirname "$0")/.." && node scripts/release.mjs local && out=$(mktemp -d) && fail=0
parts="buying month version android slips second last two late typed starter leaving breaks cut"
for part in $parts; do NODE_NO_WARNINGS=1 node e2e/run.mjs $part > "$out/$part" 2>&1 & eval "p_$part=$!"; done
for part in $parts; do eval "wait \$p_$part" || fail=1; done
cat "$out"/*; exit $fail
