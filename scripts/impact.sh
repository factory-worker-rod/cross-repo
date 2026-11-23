#!/bin/sh
# Ask Droid (droid exec, read-only) which repos a scenario's change affects, in a clean copy.
# Usage: scripts/impact.sh <S1|S2|S3a|S3b> [--blind] [--model ID] [--workspace DIR]
exec node "$(dirname "$0")/lib/impact.mjs" "$@"
