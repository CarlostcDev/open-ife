#!/usr/bin/env bash
set -euo pipefail
exec /usr/bin/chromium --kiosk --no-first-run --disable-session-crashed-bubble --autoplay-policy=no-user-gesture-required --app="${OPENIFE_URL:-http://127.0.0.1:4200}"
