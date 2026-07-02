#!/usr/bin/env bash
set -euo pipefail
SCRATCH="${1:?scratch dir required}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

{
  echo "=== VoxWeaver unit tests $(date -u +%Y-%m-%dT%H:%M:%SZ) ==="
  pnpm -F @voxweaver/shared test
  pnpm -F @voxweaver/client test
} >"$SCRATCH/unit-tests.log" 2>&1
UNIT_EXIT=$?

INTEGRATION_EXIT=0
{
  echo "=== VoxWeaver integration tests $(date -u +%Y-%m-%dT%H:%M:%SZ) ==="
  pnpm -F @voxweaver/server test || INTEGRATION_EXIT=$?
  echo ""
  echo "=== Integration artifact paths ==="
  find "$ROOT/outputs" -type f \( -name "*.mp3" -o -name "*.wav" -o -name "*.zip" -o -name "*.json" -o -name "segments.csv" \) 2>/dev/null | head -80 || true
  echo "integration_exit=$INTEGRATION_EXIT"
} >"$SCRATCH/integration-tests.log" 2>&1

if [[ "$UNIT_EXIT" -ne 0 || "$INTEGRATION_EXIT" -ne 0 ]]; then
  exit 1
fi
exit 0