import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  assertMigrationName,
  migrationNameFromTag,
  migrationTagPattern,
} from "./migration-name";

type Journal = {
  entries: Array<{ idx: number; tag: string }>;
};

const drizzleDir = fileURLToPath(new URL("../../drizzle", import.meta.url));
const journal = JSON.parse(
  readFileSync(`${drizzleDir}/meta/_journal.json`, "utf8"),
) as Journal;
const sqlFiles = readdirSync(drizzleDir)
  .filter((file) => file.endsWith(".sql"))
  .sort();
const snapshotFiles = readdirSync(`${drizzleDir}/meta`)
  .filter((file) => file.endsWith("_snapshot.json"))
  .sort();

const errors: string[] = [];

if (journal.entries.length === 0) {
  errors.push(
    "No migrations are recorded in apps/api/drizzle/meta/_journal.json.",
  );
}

if (sqlFiles.length !== journal.entries.length) {
  errors.push(
    `Expected ${journal.entries.length} SQL migration files, found ${sqlFiles.length}.`,
  );
}

if (snapshotFiles.length !== journal.entries.length) {
  errors.push(
    `Expected ${journal.entries.length} Drizzle snapshots, found ${snapshotFiles.length}.`,
  );
}

journal.entries.forEach((entry, index) => {
  const expectedIdx = String(index).padStart(4, "0");
  if (entry.idx !== index) {
    errors.push(
      `Journal entry ${entry.tag} has idx ${entry.idx}; expected ${index}.`,
    );
  }
  if (!migrationTagPattern.test(entry.tag)) {
    errors.push(
      `Migration tag "${entry.tag}" must look like ${expectedIdx}_init_relational_schema.`,
    );
    return;
  }
  if (!entry.tag.startsWith(`${expectedIdx}_`)) {
    errors.push(
      `Migration tag "${entry.tag}" must start with ${expectedIdx}_.`,
    );
  }
  const name = migrationNameFromTag(entry.tag);
  if (!name) {
    errors.push(`Migration tag "${entry.tag}" is missing a name.`);
    return;
  }
  try {
    assertMigrationName(name);
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }
  if (!sqlFiles.includes(`${entry.tag}.sql`)) {
    errors.push(`Missing SQL file apps/api/drizzle/${entry.tag}.sql.`);
  }
  if (!snapshotFiles.includes(`${expectedIdx}_snapshot.json`)) {
    errors.push(
      `Missing snapshot apps/api/drizzle/meta/${expectedIdx}_snapshot.json.`,
    );
  }
});

for (const file of sqlFiles) {
  const tag = file.replace(/\.sql$/, "");
  if (!journal.entries.some((entry) => entry.tag === tag)) {
    errors.push(`SQL file ${file} is not recorded in the Drizzle journal.`);
  }
}

if (errors.length > 0) {
  console.error("Migration naming check failed:");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(
  `Checked ${journal.entries.length} named migration${journal.entries.length === 1 ? "" : "s"}.`,
);
