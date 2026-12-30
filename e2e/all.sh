#!/bin/sh
# Runs the walk-throughs at the same time.
cd "$(dirname "$0")/.." && out=$(mktemp -d) && fail=0
for part in buying month version android; do NODE_NO_WARNINGS=1 node e2e/run.mjs $part > "$out/$part" 2>&1 & eval "p_$part=$!"; done
for part in buying month version android; do eval "wait \$p_$part" || fail=1; done
cat "$out"/*; exit $fail
