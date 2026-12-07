#!/usr/bin/env bash
# Process uploaded media and push the result, safely against concurrent pushes (Pages CMS, other runs).
# Used by .github/workflows/process-media.yml; also testable locally (src/test/media-workflow.test.ts).
#
#   scripts/commit-media.sh <branch>
#
# Env: COMMIT_MESSAGE, COMMIT_PATHS, REMOTE (default origin), PROCESS_CMD (default: python3 scripts/process-uploads.py),
#      FETCH_ARGS (default --depth=50; shallow checkouts keep the job fast), MAX_ATTEMPTS (default 4).
#
# Guarantees: never force-pushes, never rewrites published history, makes no commit when nothing changed.
# Loop: process (idempotent) -> commit if anything changed -> push. If the push is rejected because someone pushed
# first: fetch, rebase onto the new tip, and go round again (the processor then also handles any upload that
# arrived meanwhile). If the rebase conflicts (the same file changed on both sides) our own, never-pushed commit is
# dropped and the work is redone from the new tip: the processor recreates it from the originals.
set -euo pipefail

BRANCH="${1:?usage: commit-media.sh <branch>}"
REMOTE="${REMOTE:-origin}"
PROCESS_CMD="${PROCESS_CMD:-python3 scripts/process-uploads.py}"
FETCH_ARGS="${FETCH_ARGS---depth=50}"
MAX_ATTEMPTS="${MAX_ATTEMPTS:-4}"
MESSAGE="${COMMIT_MESSAGE:-Process uploaded media [skip media]}"

# Only these paths may be committed by the bot.
# COMMIT_PATHS (space separated) narrows the allowed paths (used by the permanent-id job).
PATHS=()
for p in ${COMMIT_PATHS:-public/uploads public/demo-assets src/content src/lib}; do
  [ -e "$p" ] && PATHS+=("$p")
done

git config user.name >/dev/null 2>&1 || git config user.name "github-actions[bot]"
git config user.email >/dev/null 2>&1 || git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

attempt=1
while true; do
  echo "== attempt $attempt of $MAX_ATTEMPTS =="
  # shellcheck disable=SC2086
  $PROCESS_CMD

  if [ -n "$(git status --porcelain -- "${PATHS[@]}")" ]; then
    git add -A -- "${PATHS[@]}"
    git commit -q -m "$MESSAGE"
  fi

  # shellcheck disable=SC2086
  git fetch -q $FETCH_ARGS "$REMOTE" "$BRANCH"
  ahead="$(git rev-list --count "$REMOTE/$BRANCH..HEAD")"
  if [ "$ahead" = "0" ]; then
    echo "Nothing to push."
    exit 0
  fi

  if git push -q "$REMOTE" "HEAD:refs/heads/$BRANCH"; then
    echo "Pushed $ahead commit(s)."
    exit 0
  fi

  attempt=$((attempt + 1))
  if [ "$attempt" -gt "$MAX_ATTEMPTS" ]; then
    echo "::error::Could not push after $MAX_ATTEMPTS attempts. The site is still safe (unprocessed media is withheld); re-run the workflow." >&2
    exit 1
  fi
  echo "Push rejected (someone pushed first). Fetching and retrying."
  # shellcheck disable=SC2086
  git fetch -q $FETCH_ARGS "$REMOTE" "$BRANCH"
  if ! git rebase -q "$REMOTE/$BRANCH"; then
    echo "Rebase conflicted; dropping our unpublished commit and redoing the work from the new tip."
    git rebase --abort || true
    git reset -q --hard "$REMOTE/$BRANCH"
  fi
done
