# AGENTS.md

## Project boundaries

- Keep task file access and command working directories within the project root. Resolve symlinks before accessing a path.
- If work requires access outside the project, explain why it is necessary and specify the exact paths and operations needed. Wait for explicit approval and stay within the approved scope.

## Code

- Write code in English, including identifiers and comments.
- Use clear names and straightforward control flow. Choose the simplest algorithm that meets the requirements.
- Add comments only when they explain essential context that clear code cannot convey.

## Git

- The following commands are pre-approved in this project.
  - Read-only checks with `git status`, `git diff` (including `git diff --check`), `git ls-files`, `git branch --show-current`, `git log`, and `git reflog` (display only).
  - `git fetch origin main` and `git switch -c <branch> origin/main`, using a branch name allowed by the project branch rules.
- Obtain explicit user approval for any other Git operation or deletion of tracked files. This includes staging, committing, pushing, and deleting branches or tags.

## Documentation

- Keep project documentation minimal. Make the code self-explanatory and document only essential information that the code cannot convey.
- Keep `README.md` a short guide to setup and usage. Update it only when essential instructions would otherwise be missing, incorrect, or outdated.
