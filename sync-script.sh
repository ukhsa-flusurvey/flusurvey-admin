#!/bin/bash

# Script to sync changes from upstream repository while preserving local customizations

# Exit on error
set -e

echo "Starting sync process with upstream repository..."

# The merge must not mix in uncommitted work: restoring platform-owned files would overwrite it.
if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "⚠️ Uncommitted changes in tracked files. Commit or stash them, then run this script again."
  exit 1
fi

# Make sure we're on the main branch
git checkout main
echo "✓ Checked out main branch"

# Add the upstream remote if it doesn't exist
if ! git remote | grep -q "upstream"; then
  # Using HTTPS URL for the public upstream repository
  git remote add upstream https://github.com/case-framework/case-admin.git
  echo "✓ Added upstream remote (public repository)"
else
  echo "✓ Upstream remote already exists"
fi

# Verify origin remote is using appropriate authentication method for private repo
ORIGIN_URL=$(git remote get-url origin)
if [[ "$ORIGIN_URL" != ssh* ]] && [[ "$ORIGIN_URL" != https://.*@github.com* ]]; then
  echo "⚠️ Warning: Your origin remote may not be configured with authentication."
  echo "    For a private repository, consider using SSH or HTTPS with token:"
  echo "    - SSH:   git remote set-url origin git@github.com:my-org/case-admin.git"
  echo "    - HTTPS: git remote set-url origin https://username:token@github.com/my-org/case-admin.git"
fi

# Fetch the latest changes from upstream
git fetch upstream
echo "✓ Fetched latest changes from upstream"

# Make sure upstream branch exists locally
if ! git show-ref --verify --quiet refs/heads/upstream; then
  # Create upstream branch tracking the upstream repo's main branch
  git checkout -b upstream upstream/main
  echo "✓ Created local upstream branch"
else
  # Update the upstream branch with the latest changes
  git checkout upstream
  git pull upstream main
  echo "✓ Updated local upstream branch"
fi

# Return to main branch
git checkout main
echo "✓ Switched back to main branch"

# Platform-owned files: the copy's version always wins (see AGENTS.md).
PLATFORM_OWNED=(
  "extensions/registry.ts"
  "extensions/routers.ts"
)

# Files this copy and upstream both changed since the last sync need a decision, even when git
# merges them without a conflict (see AGENTS.md and FORK.md).
base=$(git merge-base main refs/heads/upstream)
both=$(comm -12 <(git diff --name-only "$base" main | sort) <(git diff --name-only "$base" refs/heads/upstream | sort) | grep -vxF -f <(printf '%s\n' "${PLATFORM_OWNED[@]}") || true)
if [ -n "$both" ]; then
  echo "⚠️ Changed both in this copy and upstream; review each one (see FORK.md):"
  echo "$both" | sed 's/^/   /'
fi

# Merge changes from upstream branch
echo "Merging changes from upstream..."
# set -e would stop the script on a conflict before this message; test the merge directly.
merge_failed=false
git merge upstream --no-ff --no-commit || merge_failed=true
if [ "$merge_failed" = true ] && ! git rev-parse -q --verify MERGE_HEAD >/dev/null; then
  echo "⚠️ The merge did not start; see git's message above."
  exit 1
fi

# Keep this copy's platform-owned files, whatever the merge did to them.
for f in "${PLATFORM_OWNED[@]}"; do
  if git cat-file -e "HEAD:$f" 2>/dev/null; then
    git checkout HEAD -- "$f"
  fi
done

if [ -n "$(git diff --name-only --diff-filter=U)" ]; then
  echo "⚠️ Merge conflicts detected."
  echo "Please resolve conflicts manually, then commit the changes."
  echo "Files with customizations (like favicon, app name) may need special attention."
  exit 1
fi

if [ -n "$both" ]; then
  echo "⚠️ Before committing, decide for each of these files (keep this copy's version, take upstream's, or apply this copy's change again):"
  echo "$both" | sed 's/^/   /'
fi
echo "Ready to commit merged changes."
echo "Review the changes before committing:"
echo "  git diff --staged"
echo ""
echo "To commit the changes:"
echo "  git commit -m 'Merge upstream changes'"
echo "  git push origin main"
