---
name: commit
description: Prepare task branches and, when explicitly requested, commit and push BioReport changes and return a GitHub PR creation link for human review.
---

# Commit and PR workflow

## Branch before editing

- Never edit files, commit, or push directly on `main`.
- Before starting changes, fetch `origin/main` with `git fetch origin main` and create a new task branch from the freshly fetched `origin/main`; do not use a stale local `main`. If fetching fails, stop branch preparation and report the blocker.
- Use a descriptive branch name with a suitable prefix: `feat/`, `fix/`, `hotfix/`, `chore/`, `docs/`, `refactor/`, or `test/`.
- Restricted to use `codex/` prefix.
- Continue an existing task branch only if it was created from fresh `main` for this task. Inspect status and diffs first; preserve unrelated changes. If changes already exist elsewhere, transfer only this task's changes to the new branch without losing other work; never reset or discard them.

## Commit when requested

- Commit and push only when the user explicitly requests committing or publishing changes. Invoking this skill to commit authorizes the push below; creating or editing the skill does not.
- Every commit message must use this format, branch name and short 2-5 words description, with 2–3 concrete sentences under `Why?` and a short list of 1–8 changes under `What?`:

```text
feat/new-changes: What is done in general

Why?
Explain the problem or need. Explain why this change is needed.

What?
- Describe a concrete change.
- Describe another change, if applicable.
```

## Publish

- Push the task branch with `git push`. Never force-push or push to `main`.
- Report the branch, commit hash, checks, and PR creation link. If committing or pushing fails, report what remains unpublished.
- Never merge into `main`, enable auto-merge, bypass review, or trigger/force a production deployment. This skill authorizes repository changes and PR preparation only.
