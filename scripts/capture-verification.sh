#!/usr/bin/env bash
set -euo pipefail
SCRATCH="${1:?scratch dir required}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "=== VoxWeaver verification capture $(date -u +%Y-%m-%dT%H:%M:%SZ) ===" | tee "$SCRATCH/unit-tests.log"
npm test 2>&1 | tee -a "$SCRATCH/unit-tests.log"
UNIT_EXIT=${PIPESTATUS[0]}

echo "" | tee -a "$SCRATCH/integration-tests.log"
echo "=== Integration artifact paths ===" | tee -a "$SCRATCH/integration-tests.log"
find "$ROOT/outputs" -type f \( -name "*.mp3" -o -name "*.wav" -o -name "*.zip" -o -name "*.json" -o -name "segments.csv" \) 2>/dev/null | head -50 | tee -a "$SCRATCH/integration-tests.log" || true
echo "integration_exit=$UNIT_EXIT" | tee -a "$SCRATCH/integration-tests.log"

exit "$UNIT_EXIT"