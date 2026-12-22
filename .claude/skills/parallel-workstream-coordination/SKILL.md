---
name: parallel-workstream-coordination
description: Run several agents on this repository at once without collisions, stray reformatting, hard-coded counts or work on the wrong branch. Use whenever more than one agent or workstream will edit files, and before any commit that spans workstreams.
---

# parallel-workstream-coordination

Typical losses: two agents in one working tree; a repo-wide `prettier --write` rewriting someone else's files; tests that hard-code a count and break when content changes; a half-finished edit left where another agent runs the build; a commit on the wrong branch. All are cheaper to prevent at assignment time.

## 1. Isolation

- One git worktree and one branch per workstream (`git worktree add ../<name> -b <branch> <base>`). Check `pwd` and `git branch --show-current` before every commit.
- If a shared tree is unavoidable, only agents with disjoint owned paths run at once, and none builds, tests or formats paths it does not own.
- Builds share `.output` and `.nitro`: never run two builds at once in one tree.
- Never push, deploy or change hosted settings; that needs Bob's written authorisation (see `AGENTS.md`).

## 2. Every assignment states ownership

```
Workstream:        Worktree / branch:
Owns (may edit):   <paths>
Read-only:         everything else
Needs the coordinator: package.json, lockfile, src/routeTree.gen.ts, src/content/*.json mirrored by .pages.yml, docs status files
Do not: repo-wide formatters or codemods, touch another workstream's files, commit unless authorised
Checks before handback: <named commands>
Return: files changed, commands run with real output, open issues
```

An agent that needs a file it does not own asks the coordinator.

## 3. Tooling stays inside owned files

- `npx prettier --write <owned files>` and `npx eslint <owned files>`; never a repo-wide format.
- `git status --short` before formatting; `git diff --stat` after, showing only owned paths.
- Restore generated files a build rewrites (for example `src/routeTree.gen.ts`).
- Finish an edit unit before pausing, and confirm it parses (`npx tsc --noEmit`, or the relevant test).

## 4. Counts are derived, not typed

Tests and docs read counts (services, photos, pages) from the JSON content or a runtime export, or compare two derived values. A literal number lives in one named constant with its source. Docs quote a count only with a date and the command that produced it.

## 5. Merging

- List each branch's changed paths (`git diff --name-only <base>...<branch>`) and intersect them. No overlap merges mechanically; overlap gets a named resolver and an order.
- Order: worker and data, then tests, then UI, then copy, then docs.
- Run the full `release-verification` sequence on the merged result, not the parts.
- Corrections that must not regress (a price, a privacy fix, a retracted claim) are listed and re-verified after every merge.

## 6. Handback and resuming

A handback names branch and base, owned paths, what changed, commands with real results, known failures and whose they are (own, another workstream, environment), what is next, and the rollback commit. To resume an agent, repeat the ownership block and add the last checkpoint, the unfinished item and files touched since; earlier output is unverified until re-run. A gate failing in a file you do not own is reported as caused by another workstream, not patched.
