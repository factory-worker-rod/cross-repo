#!/bin/sh
# Leak check for the published sample. Exits non-zero on any match.
#
# 1. Generic patterns that are safe to publish: absolute home-directory paths,
#    the author's demo directory and user name, and email addresses other than
#    @example.com or noreply addresses. The patterns are assembled from pieces
#    so this file does not match itself.
# 2. Optional private deny list: set CRLAB_PRIVATE_DENYLIST to a file outside
#    the repo with one case-insensitive term per line.
#
# Scans everything (runs/ included) except node_modules, .git and .workspace.
set -eu

HUB=$(cd "$(dirname "$0")/.." && pwd -P)
EXCLUDES="--exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.workspace"
status=0

home_unix='/ho''me/'
home_mac='/Us''ers/'
home_win='C:\\''Us''ers'
demo_dir='Wo''rk/de''mos'
user_name='facto''ry-user'
generic="$home_unix|$home_mac|$home_win|$demo_dir|$user_name"

# shellcheck disable=SC2086
hits=$(grep -rnIE $EXCLUDES -e "$generic" "$HUB" || true)
if [ -n "$hits" ]; then
  echo "FAIL: absolute paths or author identifiers:" >&2
  echo "$hits" | sed "s#^$HUB/##" >&2
  status=1
fi

email='[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
# shellcheck disable=SC2086
hits=$(grep -rnIoE $EXCLUDES -e "$email" "$HUB" | grep -viE '@example\.com$|noreply' || true)
if [ -n "$hits" ]; then
  echo "FAIL: email addresses:" >&2
  echo "$hits" | sed "s#^$HUB/##" >&2
  status=1
fi

if [ -n "${CRLAB_PRIVATE_DENYLIST:-}" ]; then
  if [ ! -r "$CRLAB_PRIVATE_DENYLIST" ]; then
    echo "FAIL: CRLAB_PRIVATE_DENYLIST is set but not readable: $CRLAB_PRIVATE_DENYLIST" >&2
    exit 2
  fi
  terms=$(mktemp)
  # Blank lines would match everything, so drop them.
  grep -v '^[[:space:]]*$' "$CRLAB_PRIVATE_DENYLIST" > "$terms" || true
  if [ -s "$terms" ]; then
    # shellcheck disable=SC2086
    hits=$(grep -rnIiF $EXCLUDES -f "$terms" "$HUB" || true)
    if [ -n "$hits" ]; then
      echo "FAIL: private deny-list matches:" >&2
      echo "$hits" | sed "s#^$HUB/##" >&2
      status=1
    fi
  fi
  rm -f "$terms"
  private="private deny list ($(grep -c . "$CRLAB_PRIVATE_DENYLIST") terms)"
else
  private="no private deny list (set CRLAB_PRIVATE_DENYLIST to add one)"
fi

if [ "$status" -eq 0 ]; then
  echo "Leak check passed: generic patterns and $private."
fi
exit "$status"
