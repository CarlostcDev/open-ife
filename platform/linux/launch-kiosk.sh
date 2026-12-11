#!/usr/bin/env bash
set -euo pipefail

if [[ $(id -u) -eq 0 ]]; then
    printf '%s\n' 'OpenIFE debe ejecutarse con el usuario de quiosco.' >&2
    exit 1
fi

: "${OPENIFE_URL:?Falta OPENIFE_URL}"
: "${STATE_DIRECTORY:?Falta STATE_DIRECTORY}"
: "${WAYLAND_DISPLAY:?Chromium requiere la sesión Wayland dedicada}"

policy_options=()
if [[ "${OPENIFE_ALLOW_MEDIA:-0}" == 1 ]]; then
    policy_options+=(--allow-media)
fi
if [[ -n "${OPENIFE_WEBSOCKET_URL:-}" ]]; then
    policy_options+=(--websocket "$OPENIFE_WEBSOCKET_URL")
fi
if [[ -n "${OPENIFE_IDENTITY_ORIGIN:-}" ]]; then
    policy_options+=(--identity-origin "$OPENIFE_IDENTITY_ORIGIN")
fi
/usr/bin/python3 /opt/openife/kiosk-policy.py "$OPENIFE_URL" "${policy_options[@]}" \
    --verify /etc/chromium/policies/managed/openife-kiosk.json

umask 077
exec /usr/bin/chromium \
    --ozone-platform=wayland \
    --user-data-dir="$STATE_DIRECTORY/chromium" \
    --kiosk \
    --no-first-run \
    --no-default-browser-check \
    --noerrdialogs \
    --disable-session-crashed-bubble \
    --app="$OPENIFE_URL"
