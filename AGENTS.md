# AGENTS.md

## Project boundaries

- Keep task file access and command working directories within the project root. Resolve symlinks before accessing a path.
- If work requires access outside the project, explain why it is necessary and specify the exact paths and operations needed. Wait for explicit approval and stay within the approved scope.

## Code

- Write code in English, including identifiers and comments.
- Use clear names and straightforward control flow. Choose the simplest algorithm that meets the requirements.
- Add comments only when they explain essential context that clear code cannot convey.

## Git

- Obtain explicit user approval for the specific operation before running Git commands or deleting tracked files. This includes staging, committing, pushing, creating branches, and deleting branches or tags.

## Documentation

- Keep project documentation minimal. Make the code self-explanatory and document only essential information that the code cannot convey.
- Keep `README.md` a short guide to setup and usage. Update it only when essential instructions would otherwise be missing, incorrect, or outdated.
