import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { DDD_RULE_PATHS, decodeGitHubFileContent, resolvePullRequest, withGitHubOctokit } from "../lib/github.js";

const FILE_CHAR_LIMIT = 24_000;

export default defineTool({
  description:
    "Load the DDD rule files and architecture guide from the pull request head SHA. Call this after inspect_pr and before judging the diff.",
  effect: "read",
  inputSchema: z.object({
    prUrl: z.string().describe("GitHub pull request URL").optional(),
  }),
  async execute({ prUrl }, ctx) {
    const pull = resolvePullRequest(prUrl, ctx.session.continuationKey);
    return await withGitHubOctokit(ctx.host.github, async (octokit) => {
      const { data: pr } = await octokit.rest.pulls.get(pull);
      const files = [];

      for (const path of DDD_RULE_PATHS) {
        try {
          const { data } = await octokit.rest.repos.getContent({
            owner: pull.owner,
            repo: pull.repo,
            path,
            ref: pr.head.sha,
          });
          const content = decodeGitHubFileContent(data);
          files.push({
            path,
            missing: false,
            truncated: content.length > FILE_CHAR_LIMIT,
            content: content.slice(0, FILE_CHAR_LIMIT),
          });
        } catch (error) {
          const status = typeof error === "object" && error !== null && "status" in error ? error.status : undefined;
          if (status !== 404) {
            throw error;
          }
          files.push({
            path,
            missing: true,
            truncated: false,
            content: "",
          });
        }
      }

      return {
        headSha: pr.head.sha,
        files,
      };
    });
  },
});
