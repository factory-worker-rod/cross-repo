#!/bin/sh
# One droid exec --auto medium per affected consumer (own worktree and fix/<scenario>-<repo> branch),
# harness re-verification, then a separate read-only checker session.
# Usage: scripts/fix.sh <scenario> [--only-failing] [--model ID] [--workspace DIR]
exec node "$(dirname "$0")/lib/fix.mjs" "$@"
