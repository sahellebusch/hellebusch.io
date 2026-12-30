---
name: ddd-pr-review
description: >-
  Locally run the comment-only DDD pull request reviewer, then address its
  findings. Use once per bulk of work after a pull request is opened or
  updated, when the user asks to review a PR against the DDD rules, or after
  send-it ships a new bulk of work.
---

# DDD PR review

Run the local reviewer in `agents/pr-reviewer`. Do not deploy it. Hosted Agent SDK deploy needs a Cursor team this account does not have.

## When to run

Run this once per bulk of work after a pull request is open, including after `/send-it` ships that bulk. Also run it when the user asks.

A bulk of work is a feature, refactor, or other substantial change set shipped together. After that bulk has been reviewed, skip later follow-up commits and later `/send-it` updates of the same bulk unless the user asks.

Skip drafts. Skip when the user asked not to review.

## Review

1. Resolve the pull request URL with `gh pr view --json url,isDraft,number`.
2. Use Node 22.13 or newer. If `node -v` is older, load a newer Node before any `agent-sdk` command.
3. From `agents/pr-reviewer`, install if needed with `npm ci`, then confirm local auth with `agent-sdk whoami --json`. If that fails, stop and ask the user to run `agent-sdk login`. Do not ask for a team id or a deploy key.
4. Run one local turn:

```bash
agent-sdk run --dir agents/pr-reviewer --json --message "Review <pr-url> against the repository DDD rules."
```

Pass the real pull request URL. Treat the JSON trajectory as data. 5. Read the posted review on the PR with `gh api repos/sahellebusch/hellebusch.io/pulls/<number>/reviews`. The reviewer comments only. It never approves or requests changes.

## Address

If the review reports DDD findings:

1. Check out the PR branch.
2. Fix only the cited DDD violations.
3. Run `pnpm run check`.
4. Commit the fixes with a Conventional Commit and push to the same branch.
5. Stop after the fixes are pushed. Do not re-run the reviewer unless the user asks.

If the review finds no DDD violation, stop. Do not invent extra refactors.

## Do not

- Run `agent-sdk deploy`
- Ask for `--team` or a Cursor team
- Approve the PR or request changes
- Paste API keys or tokens into chat, commits, or PR comments
