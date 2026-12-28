import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { resolvePullRequest, withGitHubOctokit } from "../lib/github.js";

export default defineTool({
  description:
    "Post one comment-only review on the pull request. Never approve and never request changes. Call once after the DDD review.",
  effect: "write",
  inputSchema: z.object({
    prUrl: z.string().describe("GitHub pull request URL").optional(),
    summary: z.string().describe("Markdown findings against the DDD rules."),
  }),
  async execute({ prUrl, summary }, ctx) {
    if (ctx.session.purpose === "eval") {
      return { posted: false, reason: "eval", verdict: "comment" };
    }

    const pull = resolvePullRequest(prUrl, ctx.session.continuationKey);
    return await withGitHubOctokit(ctx.host.github, async (octokit) => {
      const { data: pr } = await octokit.rest.pulls.get(pull);
      if (pr.draft) {
        return { posted: false, reason: "draft", verdict: "comment" };
      }

      await octokit.rest.pulls.createReview({
        ...pull,
        event: "COMMENT",
        body: summary,
      });
      return { posted: true, verdict: "comment", pr: `${pull.owner}/${pull.repo}#${pull.pull_number}` };
    });
  },
});
