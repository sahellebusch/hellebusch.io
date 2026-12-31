---
name: send-it
description: >-
  Stage changes, create a Conventional Commit on a feature branch, push to
  origin, and open a GitHub pull request with a short few-sentence summary of
  the changes. Use when the user invokes /send-it or asks to "send it", "ship
  this as a PR", or commit current work and open a pull request.
---

# Send It

Ship current working tree changes from local edits to an open pull request in one pass.

## Workflow

1. **Inspect state and branch**
   - Run `git status`, `git diff --stat`, and `git branch --show-current`.
   - Stop and ask if there are no changes to commit or no commits ahead of `origin/main`.
   - Never commit directly to `main`. If currently on `main`, create and switch to a branch named `<type>/<kebab-topic>` (for example, `feat/health-domain-tabs` or `fix/session-cookie-scope`).

2. **Prepare and stage files**
   - Never stage secrets or local env files (`.env`, `.env.*`, credentials, tokens).
   - Run `pnpm run check` (and `pnpm run format` if Prettier reports formatting diffs) so the Lefthook `pre-commit` Biome and Prettier checks pass cleanly. Never pass `--no-verify`.
   - Stage the intended files with `git add`.

3. **Commit with Conventional Commits**
   - Format: `<type>(<scope>): <imperative summary>` (lowercase summary, no trailing period, <= 72 chars).
   - Common types: `feat`, `fix`, `refactor`, `chore`, `docs`, `test`, `perf`.
   - Common scopes in this repo: `api`, `web`, `contract`, `ui`, `health`, `chat`, `settings`, `identity`, `deploy` (omit `<scope>` when changes span the entire repo evenly).
   - Add a short commit body only when non-obvious context is needed.

4. **Push and open the pull request**
   - Push the branch with `git push -u origin HEAD`.
   - Check whether an open PR already exists for the branch (`gh pr view --json url,number`).
   - If none exists, create one with `gh pr create`:
     - **Title**: Match the Conventional Commit subject line (or summarize multi-commit branches in the same `<type>(<scope>): <summary>` style).
     - **Body**: Write **2–4 concise sentences** in plain prose describing what changed and why.
     - **No test plan**: Never add a `Test plan` heading, checklist, or testing section, and avoid long bullet lists when a few sentences suffice.
   - If a PR already exists for the branch, push the new commit and update the PR description with `gh pr edit` only if its scope changed.

5. **Review once per bulk of work**
   - After the pull request is open, follow `.cursor/skills/ddd-pr-review/SKILL.md`.
   - Run the local DDD reviewer once for this bulk of work, unless that bulk was already reviewed on this PR.
   - Run it again only when the user asks.
   - Address any DDD findings on the same branch. Do not re-run the reviewer after those fixes unless the user asks.

6. **Report back**
   - Reply with the commit subject and a markdown link to the PR (for example, `[#14](https://github.com/sahellebusch/hellebusch.io/pull/14)`).
   - Include whether the DDD review ran, whether it found issues, and whether they were addressed.

## Example

- **Branch**: `feat/collapsible-health-tabs`
- **Commit / PR title**: `feat(web): make health sidebar collapsible and move views into tabs`
- **PR body**:
  ```markdown
  Replaces the repeated per-regimen sidebar links with a collapsible Health section containing only Peptides and Supplements, making room for future household domains. Moves Today, Calculator, History, Cycles, and Streaks into URL-synced tabs at the top of the Health workspace while preserving the active tab when switching between Peptides and Supplements.
  ```
