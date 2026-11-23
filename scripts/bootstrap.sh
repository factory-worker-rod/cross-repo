#!/bin/sh
# Create the multi-repo workspace: one real git repo per folder under repos/,
# scenario branches from scenarios/*/<producer>.patch, a local package feed for
# @acme/units, and node_modules in every repo.
#
# Usage: scripts/bootstrap.sh [--force] [WORKSPACE_DIR]   (default: ./.workspace)
#   --force  recreate an existing workspace. The old one is moved into a new
#            temp directory and deleted there.
set -eu

HUB=$(cd "$(dirname "$0")/.." && pwd -P)
FORCE=0
WS=""
for arg in "$@"; do
  case "$arg" in
    --force) FORCE=1 ;;
    -*) echo "unknown option: $arg" >&2; exit 2 ;;
    *) WS=$arg ;;
  esac
done
WS=${WS:-"$HUB/.workspace"}
REPOS=$(cd "$HUB/repos" && ls -d */ | tr -d /)

if [ -e "$WS/units-lib" ]; then
  if [ "$FORCE" -ne 1 ]; then
    echo "Workspace already exists at $WS. Use --force to recreate it." >&2
    exit 1
  fi
  # Only ever delete something that looks like a lab workspace.
  if [ ! -d "$WS/units-lib/.git" ] || [ ! -d "$WS/.packages" ]; then
    echo "Refusing --force: $WS does not look like a lab workspace." >&2
    exit 1
  fi
  old=$(mktemp -d "${TMPDIR:-/tmp}/crlab-old-workspace.XXXXXX")
  mv "$WS" "$old/"
  rm -rf "$old"
  echo "Removed previous workspace."
fi
mkdir -p "$WS/.packages"
WS=$(cd "$WS" && pwd -P)
PKG="$WS/.packages"

echo "Workspace: $WS"

for r in $REPOS; do
  mkdir -p "$WS/$r"
  # tar keeps dotfiles and lets us skip anything generated in the hub copy.
  (cd "$HUB/repos/$r" && tar cf - --exclude=node_modules --exclude=dist --exclude='*.tgz' .) | (cd "$WS/$r" && tar xf -)
  git -C "$WS/$r" init -q -b main
  git -C "$WS/$r" add -A
  git -C "$WS/$r" commit -q -m "Initial import of $r"
  echo "  repo  $r ($(git -C "$WS/$r" rev-parse --short HEAD))"
done

field() { node -p "require('$1').$2"; }

for dir in "$HUB"/scenarios/*/; do
  meta="$dir/scenario.json"
  [ -f "$meta" ] || continue
  producer=$(field "$meta" producer)
  branch=$(field "$meta" branch)
  patch=$(field "$meta" patch)
  message=$(field "$meta" message)
  git -C "$WS/$producer" checkout -q -b "$branch" main
  git -C "$WS/$producer" apply --index "$dir$patch"
  git -C "$WS/$producer" commit -q -m "$message"
  git -C "$WS/$producer" checkout -q main
  echo "  branch $producer:$branch"
done

# Local package feed: one tarball per units-lib version (main and every library scenario branch).
pack_branch() {
  git -C "$WS/units-lib" checkout -q "$1"
  (cd "$WS/units-lib" && NODE_OPTIONS=--disable-warning=ExperimentalWarning npm pack --silent --pack-destination "$PKG" >/dev/null)
  rm -rf "$WS/units-lib/dist"
}
pack_branch main
for dir in "$HUB"/scenarios/*/; do
  meta="$dir/scenario.json"
  if [ "$(field "$meta" producer)" = "units-lib" ]; then pack_branch "$(field "$meta" branch)"; fi
done
git -C "$WS/units-lib" checkout -q main
echo "  feed  $(cd "$PKG" && ls | tr '\n' ' ')"

BASE_UNITS="$PKG/acme-units-$(field "$WS/units-lib/package.json" version).tgz"
for r in $REPOS; do
  if grep -q '"@acme/units"' "$WS/$r/package.json"; then
    (cd "$WS/$r" && npm install --no-save --no-audit --no-fund --loglevel=error "$BASE_UNITS" >/dev/null)
  elif grep -q '"dependencies"\|"devDependencies"' "$WS/$r/package.json"; then
    (cd "$WS/$r" && npm install --no-audit --no-fund --loglevel=error >/dev/null)
  fi
  echo "  deps  $r"
done

echo "Done. Next: scripts/verify.sh main"
