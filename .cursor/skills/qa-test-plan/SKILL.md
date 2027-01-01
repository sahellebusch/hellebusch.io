---
name: qa-test-plan
description: >-
  Never take control of the computer when building. Always print a QA test plan
  instead of driving the desktop, the user's browser, or other apps. Use when
  implementing, fixing, or verifying UI, layout, chat, or any household app
  change that would otherwise need a person to click through the product.
---

# QA test plan instead of computer control

Never take control of the computer when building. Always print a QA test plan instead.

## Do not do this

- Do not call Computer Use tools.
- Do not call `computer_start_control` or move the real cursor.
- Do not click, type, or switch tabs in the user's Chrome, Grok Build, or other apps.
- Do not open 1Password or look up household passwords to sign in.
- Do not take over the display to verify a change.

Isolated automated checks are still fine: `pnpm run check`, `pnpm test`, `pnpm run build`, curl against a local API, and unit or HTTP tests.

## Always print a QA test plan

After building or fixing user-visible behavior, end with a QA test plan the person can run. Do not claim the UI was verified unless the person ran it.

Use this shape:

```markdown
## QA test plan

**Setup**

- Local URL, sign-in, and any seed data the person needs.

**Checks**

1. Action the person takes.
   - Expected result.
2. Next action.
   - Expected result.

**Regressions**

- Nearby screens or chat flows that share the same state.
```

Cover the changed flow, related screens, empty and error states, and confirm/cancel for any preview. Keep each step something a person can do in the running app.
