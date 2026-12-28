import { defineEval, includes } from "@grok/agent-sdk/evals";

const prUrl = "https://github.com/sahellebusch/hellebusch.io/pull/2";

export default defineEval({
  tags: ["smoke"],
  description: "A DDD review inspects the PR, loads the rules, and comments without approving.",
  async test(t) {
    await t.send(`Review ${prUrl} against the repository DDD rules.`, {
      stubs: {
        inspect_pr: {
          output: {
            title: "feat(api): keep health writes behind the repository port",
            draft: false,
            headSha: "abc123",
            additions: 12,
            deletions: 2,
            changedFiles: 1,
            dddRelevant: true,
            files: [
              {
                path: "apps/api/src/domains/health/application/services/health.service.ts",
                additions: 12,
                deletions: 2,
                patch: "+    await this.healthRepository.upsertItem(item, expectedRevision);",
              },
            ],
          },
        },
        load_ddd_rules: {
          output: {
            headSha: "abc123",
            files: [
              {
                path: ".cursor/rules/ddd/services-and-ports.mdc",
                missing: false,
                truncated: false,
                content: "Application services perform I/O only through their own Domain's ports.",
              },
            ],
          },
        },
        post_findings: {
          output: { posted: false, reason: "eval", verdict: "comment" },
        },
      },
    });

    t.succeeded();
    t.calledTool("inspect_pr");
    t.calledTool("load_ddd_rules");
    t.calledTool("post_findings");
    t.check(t.reply, includes(/DDD|rule|comment|finding/i));
  },
});
