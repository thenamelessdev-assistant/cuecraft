#!/usr/bin/env bash
# Publish a verified dist/ tree without checking out or force-pushing gh-pages.
set -euo pipefail

repo=$(git rev-parse --show-toplevel)
git_dir=$(git rev-parse --absolute-git-dir)
site=$(cd "${1:-$repo/dist}" && pwd)
remote="${PAGES_REMOTE:-origin}"
ref=refs/heads/gh-pages
source_rev=$(git rev-parse HEAD)

if [[ ! -f "$site/index.html" || ! -f "$site/.nojekyll" ]]; then
  printf '%s\n' 'Expected a Vite build with index.html and .nojekyll.' >&2
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export GIT_INDEX_FILE="$work/index"
git -C "$site" --git-dir="$git_dir" --work-tree="$site" add --force --all -- .
tree=$(git write-tree)

parent=()
if git ls-remote --exit-code "$remote" "$ref" > "$work/remote"; then
  git fetch --quiet --no-tags "$remote" "$ref"
  previous=$(git rev-parse FETCH_HEAD)
  parent=(-p "$previous")
  if [[ "$tree" == "$(git rev-parse "$previous^{tree}")" ]]; then
    printf '%s\n' "$previous"
    exit 0
  fi
else
  status=$?
  if [[ "$status" -ne 2 ]]; then exit "$status"; fi
fi

published=$(printf 'Deploy Cuecraft from %s\n' "$source_rev" | git commit-tree "$tree" "${parent[@]}")
git push "$remote" "$published:$ref"
printf '%s\n' "$published"
