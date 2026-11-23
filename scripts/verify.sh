#!/bin/sh
# Run every repo's real tests against a scenario's candidate change. See scripts/lib/verify.mjs.
# Usage: scripts/verify.sh <main|S1|S2|S3a|S3b> [--workspace DIR]
exec node "$(dirname "$0")/lib/verify.mjs" "$@"
