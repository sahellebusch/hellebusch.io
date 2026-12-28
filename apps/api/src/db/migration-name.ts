import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

export const migrationNamePattern = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
export const migrationTagPattern = /^\d{4}_[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

const require = createRequire(import.meta.url);

function quotedWords(source: string, marker: string) {
  const start = source.indexOf(marker);
  if (start < 0) return [];
  const open = source.indexOf("[", start);
  const close = source.indexOf("];", open);
  if (open < 0 || close < 0) return [];
  return [...source.slice(open, close).matchAll(/"([a-z0-9_]+)"/g)].map(
    (match) => match[1],
  );
}

function drizzleDefaultNames() {
  const kitEntry = require.resolve("drizzle-kit");
  const source = readFileSync(join(dirname(kitEntry), "bin.cjs"), "utf8");
  const adjectives = quotedWords(source, "adjectives = [");
  const heroes = quotedWords(source, "heroes = [");
  if (adjectives.length === 0 || heroes.length === 0) {
    throw new Error(
      "Could not read Drizzle default migration names from drizzle-kit.",
    );
  }
  return {
    adjectives: new Set(adjectives),
    heroes: new Set(heroes),
  };
}

const drizzleDefaults = drizzleDefaultNames();

export function isDrizzleDefaultMigrationName(name: string) {
  const parts = name.split("_");
  if (parts.length !== 2) return false;
  return (
    drizzleDefaults.adjectives.has(parts[0]) &&
    drizzleDefaults.heroes.has(parts[1])
  );
}

export function assertMigrationName(name: string) {
  if (!migrationNamePattern.test(name)) {
    throw new Error(
      `Migration names must be snake_case, for example init_relational_schema. Received "${name}".`,
    );
  }
  if (isDrizzleDefaultMigrationName(name)) {
    throw new Error(
      `Migration name "${name}" looks like a Drizzle default. Pass an explicit descriptive name instead.`,
    );
  }
}

export function migrationNameFromTag(tag: string) {
  const match = tag.match(/^\d{4}_(.+)$/);
  return match?.[1];
}
