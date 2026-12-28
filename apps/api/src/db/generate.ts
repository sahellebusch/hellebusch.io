import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { assertMigrationName } from "./migration-name";

function readName(argv: string[]) {
  const flag = argv.indexOf("--name");
  if (flag >= 0) return argv[flag + 1];
  return argv.find((arg) => !arg.startsWith("-"));
}

const name = readName(process.argv.slice(2))?.trim();
if (!name) {
  console.error(
    "Pass a migration name: pnpm run db:generate -- --name init_relational_schema",
  );
  process.exit(1);
}

try {
  assertMigrationName(name);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const apiRoot = fileURLToPath(new URL("../..", import.meta.url));
const result = spawnSync(
  "pnpm",
  [
    "exec",
    "drizzle-kit",
    "generate",
    "--config",
    "drizzle.config.ts",
    "--name",
    name,
  ],
  { cwd: apiRoot, stdio: "inherit" },
);
process.exit(result.status ?? 1);
