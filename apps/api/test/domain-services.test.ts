import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ChatGuardrailsDomainService } from "../src/domains/chat/domain/services/chat-guardrails.service";
import { HealthItemEntity } from "../src/domains/health/domain/entities/health-item.entity";
import { CalendarDomainService } from "../src/domains/health/domain/services/calendar.service";
import { StreakDomainService } from "../src/domains/health/domain/services/streak.service";
import { initialSettings } from "../src/domains/identity/domain/contracts/household-roster";
import { MemberSettingsAggregate } from "../src/domains/settings/domain/aggregates/member-settings.aggregate";
import { createUlid } from "../src/shared/ddd/ulid";

const srcDir = fileURLToPath(new URL("../src", import.meta.url));
const domainsDir = path.join(srcDir, "domains");

function walkTsFiles(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...walkTsFiles(full));
    } else if (entry.endsWith(".ts")) {
      files.push(full);
    }
  }
  return files;
}

function allImports(source: string): string[] {
  const specs: string[] = [];
  const regex = /^\s*import\s+(?:[^"']*?\s+from\s+)?["']([^"']+)["']/gm;
  for (const match of source.matchAll(regex)) {
    specs.push(match[1]);
  }
  return specs;
}

function runtimeImports(source: string): string[] {
  const specs: string[] = [];
  const regex =
    /^\s*import\s+(?!type\b)(?:[^"']*?\s+from\s+)?["']([^"']+)["']/gm;
  for (const match of source.matchAll(regex)) {
    specs.push(match[1]);
  }
  return specs;
}

function exportedNames(source: string): string[] {
  const names: string[] = [];
  const declRegex =
    /^\s*export\s+(?:default\s+)?(?:abstract\s+)?(?:class|function|const|let|var|type|interface|enum)\s+([A-Za-z0-9_$]+)/gm;
  for (const match of source.matchAll(declRegex)) {
    names.push(match[1]);
  }
  const listRegex = /^\s*export\s+(?:type\s+)?\{([^}]+)\}/gm;
  for (const match of source.matchAll(listRegex)) {
    for (const part of match[1].split(",")) {
      const trimmed = part.trim();
      if (trimmed) names.push(trimmed);
    }
  }
  return names;
}

test("MemberSettingsAggregate and HealthItemEntity enforce immutability, ULIDs, and domain invariants", () => {
  const aggregate = MemberSettingsAggregate.create({
    seat: 1,
    revision: 3,
    data: initialSettings("Sean Hellebusch"),
  });

  // Mutating the returned snapshot never alters internal aggregate state.
  const copy = aggregate.data;
  copy.preferences.clock = "24h";
  assert.equal(aggregate.data.preferences.clock, "12h");

  const next = aggregate.replaceData({
    ...aggregate.data,
    preferences: { ...aggregate.data.preferences, clock: "24h" },
  });
  assert.equal(aggregate.data.preferences.clock, "12h");
  assert.equal(next.data.preferences.clock, "24h");
  assert.equal(next.revision, 3);

  assert.throws(() =>
    MemberSettingsAggregate.create({
      seat: 1,
      revision: 0,
      data: {
        preferences: { displayName: "", timeZone: "Bad/Zone", clock: "12h" },
      },
    }),
  );

  // Rejects UUIDs — only ULIDs are accepted.
  assert.throws(() =>
    HealthItemEntity.create({
      seat: 1,
      revision: 0,
      item: {
        id: "00000000-0000-4000-8000-000000000001",
        kind: "peptide",
        name: "BPC-157",
        defaultAmount: 250,
        unit: "mcg",
        notes: "",
      },
    }),
  );

  // Rejects supplement unit on a peptide item.
  assert.throws(() =>
    HealthItemEntity.create({
      seat: 1,
      revision: 0,
      item: {
        id: createUlid(),
        kind: "peptide",
        name: "BPC-157",
        defaultAmount: 2,
        unit: "capsule",
        notes: "",
      },
    }),
  );
});

test("CalendarDomainService and StreakDomainService compute phases and consecutive runs purely", () => {
  const calendar = new CalendarDomainService();
  const streaks = new StreakDomainService();

  const cycle = {
    name: "Morning",
    times: ["08:00"],
    pattern: "daily" as const,
    start: "2027-01-01",
    end: null,
    window: { on: 2, off: 1 },
  };
  assert.equal(calendar.cycleDay(cycle, "2026-12-31"), "upcoming");
  assert.equal(calendar.cycleDay(cycle, "2027-01-01"), "on");
  assert.equal(calendar.cycleDay(cycle, "2027-01-02"), "ending");
  assert.equal(calendar.cycleDay(cycle, "2027-01-03"), "off");
  assert.equal(calendar.daysRemaining(cycle, "2027-01-01"), 2);
  assert.equal(calendar.daysRemaining(cycle, "2027-01-03"), null);

  // Incomplete today ("due") does not break yesterday's completed streak.
  const streak = streaks.calculateStreak(
    [
      {
        id: createUlid(),
        kind: "peptide",
        cycleName: "Morning",
        itemId: null,
        dueOn: "2027-01-01",
        time: "08:00",
        amount: 250,
        unit: "mcg",
        status: "done",
      },
      {
        id: createUlid(),
        kind: "peptide",
        cycleName: "Morning",
        itemId: null,
        dueOn: "2027-01-02",
        time: "08:00",
        amount: 250,
        unit: "mcg",
        status: "done",
      },
      {
        id: createUlid(),
        kind: "peptide",
        cycleName: "Morning",
        itemId: null,
        dueOn: "2027-01-03",
        time: "08:00",
        amount: 250,
        unit: "mcg",
        status: "due",
      },
    ],
    "2027-01-03",
  );
  assert.deepEqual(streak, { current: 2, longest: 2 });
});

test("ChatGuardrailsDomainService blocks secrets and dose advice while preserving ordinary questions", () => {
  const guardrails = new ChatGuardrailsDomainService();
  assert.match(
    guardrails.checkBlockedPrompt("Reset my password") ?? "",
    /secrets out of chat/,
  );
  assert.match(
    guardrails.checkBlockedPrompt("How much should I inject?") ?? "",
    /can’t recommend doses/,
  );
  assert.equal(
    guardrails.checkBlockedPrompt("What should I cook tonight?"),
    null,
  );
  assert.deepEqual(
    guardrails.extractExplicitDates("Start 2027-01-05 until 2027-02-05"),
    ["2027-01-05", "2027-02-05"],
  );
  assert.equal(
    guardrails.looksLikeToolPayload('{"updatePreferences":{"clock":"24h"}}'),
    true,
  );
});

test("DDD structural fitness: module per domain, pure domain layer without @house/contract, single-export tool files, encapsulated adapters, generic repository deletes, and downward tier DAG", () => {
  const tierRank: Record<string, number> = {
    chat: 4,
    health: 3,
    workout: 3,
    kitchen: 3,
    chores: 3,
    settings: 2,
    identity: 1,
    previews: 1,
  };

  const domainNames = readdirSync(domainsDir).filter((name) =>
    statSync(path.join(domainsDir, name)).isDirectory(),
  );
  assert.deepEqual(domainNames.slice().sort(), [
    "chat",
    "chores",
    "health",
    "identity",
    "kitchen",
    "previews",
    "settings",
    "workout",
  ]);

  for (const domain of domainNames) {
    const modulePath = path.join(domainsDir, domain, `${domain}.module.ts`);
    assert.equal(
      statSync(modulePath).isFile(),
      true,
      `Missing module ${modulePath}`,
    );

    for (const file of walkTsFiles(path.join(domainsDir, domain))) {
      const rel = path.relative(path.join(domainsDir, domain), file);
      const source = readFileSync(file, "utf8");
      const imports = runtimeImports(source);

      // 1. Domain layer purity: zero @house/contract (even import type), framework, DB, Express, AI SDK, application, or infra imports.
      if (rel.startsWith(`domain${path.sep}`)) {
        for (const spec of allImports(source)) {
          assert.notEqual(
            spec,
            "@house/contract",
            `Domain file ${domain}/${rel} must not import @house/contract`,
          );
        }
        for (const spec of imports) {
          assert.equal(
            /^(@nestjs\/|drizzle-orm|pg$|express$|ai$|@ai-sdk\/)/.test(spec),
            false,
            `Forbidden external import "${spec}" in domain file ${domain}/${rel}`,
          );
          if (spec.startsWith(".")) {
            const resolved = path.resolve(path.dirname(file), spec);
            assert.equal(
              resolved.startsWith(path.join(domainsDir, domain, "domain")) ||
                resolved.startsWith(path.join(srcDir, "shared")),
              true,
              `Forbidden layer import "${spec}" in domain file ${domain}/${rel}`,
            );
          }
        }
      }

      // 2. Application layer never imports concrete adapters or drizzle-orm, and each *.tool.ts exports exactly one symbol.
      if (rel.startsWith(`application${path.sep}`)) {
        for (const spec of imports) {
          assert.notEqual(
            spec,
            "drizzle-orm",
            `Application file ${domain}/${rel} must not import drizzle-orm`,
          );
          assert.equal(
            spec.includes("/infra/") || spec.endsWith(".adapter"),
            false,
            `Application file ${domain}/${rel} must not import concrete adapter "${spec}"`,
          );
        }
        if (rel.endsWith(".tool.ts")) {
          const exports = exportedNames(source);
          assert.equal(
            exports.length,
            1,
            `Tool file ${domain}/${rel} must export exactly one tool class, found: ${exports.join(", ")}`,
          );
        }
      }

      // 3. Repository ports keep generic method names and delete through { where }.
      if (rel.startsWith(`domain${path.sep}ports${path.sep}`)) {
        const methods = [
          ...source.matchAll(/abstract\s+([A-Za-z0-9_]+)\s*\(/g),
        ].map((match) => match[1]);
        const genericRepositoryMethods = new Set([
          "findOne",
          "findMany",
          "save",
          "delete",
        ]);
        for (const method of methods) {
          assert.equal(
            /^(delete|find|save|update)/.test(method) &&
              !genericRepositoryMethods.has(method) &&
              !rel.endsWith("health-repository.port.ts"),
            false,
            `Port ${domain}/${rel} must use generic repository methods and a where clause, found ${method}`,
          );
        }
        if (methods.includes("delete")) {
          assert.match(
            source,
            /abstract delete\(\s*options:\s*(?:Delete\w+Options|\{[^}]*where:)/s,
            `Port ${domain}/${rel} delete must take { where } options`,
          );
        }
      }

      // 4. Cross-domain runtime imports point strictly downward and never touch private internals.
      for (const spec of imports) {
        if (!spec.startsWith(".")) continue;
        const resolved = path.resolve(path.dirname(file), spec);
        if (!resolved.startsWith(domainsDir)) continue;
        const targetRel = path.relative(domainsDir, resolved);
        const [targetDomain, ...rest] = targetRel.split(path.sep);
        if (targetDomain === domain) continue;

        assert.equal(
          tierRank[domain] > tierRank[targetDomain],
          true,
          `Tier violation: ${domain} (${tierRank[domain]}) cannot runtime-import ${targetDomain} (${tierRank[targetDomain]}) in ${domain}/${rel}`,
        );

        const targetSubpath = rest.join("/");
        const allowedCrossDomain =
          targetSubpath === `${targetDomain}.module` ||
          targetSubpath.startsWith("application/cqrs/") ||
          targetSubpath.startsWith("domain/contracts/") ||
          targetSubpath.startsWith("domain/errors/") ||
          // MemberSession request parameter decorator from system identity guard
          targetSubpath === "application/services/household-access.guard";
        assert.equal(
          allowedCrossDomain,
          true,
          `Encapsulation violation: ${domain}/${rel} imported private ${targetDomain}/${targetSubpath}`,
        );
      }
    }
  }
});
