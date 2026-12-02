#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  validate-and-render.sh <input.json> <output-prefix-or-udsg-path> [themeId] [extra-udsg-flags...]

Examples:
  bash skills/universal-diagram/scripts/validate-and-render.sh /tmp/diagram.input.json docs/output-name blueprint-light
EOF
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi

if [[ $# -lt 2 ]]; then
  usage >&2
  exit 1
fi

INPUT_JSON="$1"
OUTPUT_TARGET="$2"

THEME_ID=""
EXTRA_ARGS=()
if [[ $# -ge 3 ]]; then
  if [[ "${3}" != -* ]]; then
    THEME_ID="$3"
    if [[ $# -gt 3 ]]; then
      EXTRA_ARGS=("${@:4}")
    fi
  else
    EXTRA_ARGS=("${@:3}")
  fi
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../.." && pwd)"
LOCAL_CLI_DIST="${REPO_ROOT}/packages/cli/dist/udsg.js"
BUNDLE_CLI_DIST="${REPO_ROOT}/dist/cli.js"

if [[ -f "${LOCAL_CLI_DIST}" ]]; then
  UDSG_CMD=(node "${LOCAL_CLI_DIST}")
elif [[ -f "${BUNDLE_CLI_DIST}" ]]; then
  UDSG_CMD=(node "${BUNDLE_CLI_DIST}")
elif command -v udsg >/dev/null 2>&1; then
  UDSG_CMD=(udsg)
else
  UDSG_CMD=(npx --no-install udsg)
fi

"${UDSG_CMD[@]}" validate "${INPUT_JSON}"

COMPILE_ARGS=(
  compile
  "${INPUT_JSON}"
  --out "${OUTPUT_TARGET}"
  --format svg,png
)

if [[ -n "${THEME_ID}" ]]; then
  COMPILE_ARGS+=(--theme "${THEME_ID}")
fi

if [[ ${#EXTRA_ARGS[@]} -gt 0 ]]; then
  COMPILE_ARGS+=("${EXTRA_ARGS[@]}")
fi

"${UDSG_CMD[@]}" "${COMPILE_ARGS[@]}"
