import { execFileSync } from "node:child_process";
import { parseGitHubPrContinuationKey } from "@grok/agent-sdk/channels/github";
import { Octokit } from "@octokit/rest";

export type PullRequestRef = {
  owner: string;
  repo: string;
  pull_number: number;
};

export function parsePrUrl(prUrl: string): PullRequestRef {
  const [owner, repo, pulls, number] = new URL(prUrl).pathname.split("/").filter(Boolean);
  const pull_number = Number.parseInt(number ?? "", 10);
  if (pulls !== "pull" || owner === undefined || repo === undefined || Number.isNaN(pull_number)) {
    throw new Error(`Not a pull request URL: ${prUrl}`);
  }
  return { owner, repo, pull_number };
}

export function resolvePullRequest(
  prUrl: string | undefined,
  continuationKey: string | null | undefined,
): PullRequestRef {
  if (prUrl !== undefined && prUrl.length > 0) {
    return parsePrUrl(prUrl);
  }
  const ref = parseGitHubPrContinuationKey(continuationKey ?? "");
  if (ref === undefined) {
    throw new Error("Pass prUrl, or run this tool in a GitHub pull request session.");
  }
  return { owner: ref.owner, repo: ref.repo, pull_number: ref.number };
}

export const DDD_RULE_PATHS = [
  ".cursor/rules/ddd/application-layer.mdc",
  ".cursor/rules/ddd/cqrs-patterns.mdc",
  ".cursor/rules/ddd/directory-structure.mdc",
  ".cursor/rules/ddd/domain-layer.mdc",
  ".cursor/rules/ddd/domain-ownership.mdc",
  ".cursor/rules/ddd/error-handling.mdc",
  ".cursor/rules/ddd/infrastructure-layer.mdc",
  ".cursor/rules/ddd/orpc-apis.mdc",
  ".cursor/rules/ddd/services-and-ports.mdc",
  ".cursor/rules/api/ddd-bindings.mdc",
  "documentation/Architecture/Domain Driven Architecture.md",
] as const;

export function isDddRelevantPath(path: string): boolean {
  return (
    path.startsWith("apps/api/") ||
    path.startsWith("packages/contract/") ||
    path.startsWith(".cursor/rules/ddd/") ||
    path === ".cursor/rules/api/ddd-bindings.mdc" ||
    path === "documentation/Architecture/Domain Driven Architecture.md"
  );
}

export async function withGitHubOctokit<T>(
  hostGithub: {
    getOctokit: () => Promise<Octokit>;
  },
  run: (octokit: Octokit) => Promise<T>,
): Promise<T> {
  try {
    return await run(await hostGithub.getOctokit());
  } catch (error) {
    const token = readLocalGitHubToken();
    if (token === undefined) {
      throw error;
    }
    return await run(new Octokit({ auth: token }));
  }
}

function readLocalGitHubToken(): string | undefined {
  const fromEnv = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
  if (fromEnv !== undefined && fromEnv.length > 0) {
    return fromEnv;
  }
  try {
    const token = execFileSync("gh", ["auth", "token"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return token.length > 0 ? token : undefined;
  } catch {
    return undefined;
  }
}

export function decodeGitHubFileContent(data: unknown): string {
  if (typeof data !== "object" || data === null || !("type" in data) || data.type !== "file") {
    throw new Error("GitHub did not return a file.");
  }
  if (!("content" in data) || typeof data.content !== "string") {
    throw new Error("GitHub file content is missing.");
  }
  const encoding = "encoding" in data && typeof data.encoding === "string" ? data.encoding : "base64";
  return Buffer.from(data.content, encoding === "base64" ? "base64" : "utf8").toString("utf8");
}
