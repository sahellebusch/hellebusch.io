import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { isDddRelevantPath, resolvePullRequest, withGitHubOctokit } from "../lib/github.js";

const PATCH_CHAR_LIMIT = 3000;

export default defineTool({
  description:
    "Fetch a pull request's title, draft flag, head SHA, changed files, and capped patches. Call this before judging a review.",
  effect: "read",
  inputSchema: z.object({
    prUrl: z.string().describe("GitHub pull request URL").optional(),
  }),
  async execute({ prUrl }, ctx) {
    const pull = resolvePullRequest(prUrl, ctx.session.continuationKey);
    return await withGitHubOctokit(ctx.host.github, async (octokit) => {
      const { data: pr } = await octokit.rest.pulls.get(pull);
      const files = [];
      for (let page = 1; page <= 30; page += 1) {
        const { data } = await octokit.rest.pulls.listFiles({ ...pull, per_page: 100, page });
        files.push(...data);
        if (data.length < 100) {
          break;
        }
      }
      const paths = files.map((file) => file.filename);

      return {
        title: pr.title,
        draft: pr.draft ?? false,
        headSha: pr.head.sha,
        additions: pr.additions,
        deletions: pr.deletions,
        changedFiles: pr.changed_files,
        dddRelevant: paths.some(isDddRelevantPath),
        files: files.map((file) => ({
          path: file.filename,
          additions: file.additions,
          deletions: file.deletions,
          patch: file.patch?.slice(0, PATCH_CHAR_LIMIT),
        })),
      };
    });
  },
});
