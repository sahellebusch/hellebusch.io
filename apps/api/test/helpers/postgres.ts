import { randomUUID } from "node:crypto";
import pg from "pg";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import type {
  Cycle,
  Item,
  Occurrence,
  RegimenKind,
  Settings,
} from "@house/contract";
import { databaseUrl } from "../../src/db/config";
import {
  createDatabase,
  createPool,
  type DatabaseConnection,
  runMigrations,
} from "../../src/db/index";
import { HouseholdChatService } from "../../src/domains/chat/application/services/household-chat.service";
import { PreviewDecisionService } from "../../src/domains/chat/application/services/preview-decision.service";
import { HealthTool } from "../../src/domains/chat/application/tools/health.tool";
import { SettingsTool } from "../../src/domains/chat/application/tools/settings.tool";
import { ChatGuardrailsDomainService } from "../../src/domains/chat/domain/services/chat-guardrails.service";
import { XaiChatModelAdapter } from "../../src/domains/chat/infra/adapters/xai-chat-model.adapter";
import { ApplyHealthPreviewCommandHandler } from "../../src/domains/health/application/cqrs/commands/apply-health-preview.command";
import { StageHealthPreviewCommandHandler } from "../../src/domains/health/application/cqrs/commands/stage-health-preview.command";
import { HealthService } from "../../src/domains/health/application/services/health.service";
import {
  HealthCycleEntity,
  HealthItemEntity,
} from "../../src/domains/health/domain/entities/health-records.entity";
import { CalendarDomainService } from "../../src/domains/health/domain/services/calendar.service";
import { HealthConfigurationDomainService } from "../../src/domains/health/domain/services/health-configuration.service";
import { RegimenDomainService } from "../../src/domains/health/domain/services/regimen.service";
import { StreakDomainService } from "../../src/domains/health/domain/services/streak.service";
import { DrizzleHealthAdapter } from "../../src/domains/health/infra/adapters/drizzle-health.adapter";
import type { Username } from "../../src/domains/identity/domain/contracts/household-roster";
import { createHouseholdSetupService } from "../../src/domains/identity/identity.module";
import { ConsumePreviewCommandHandler } from "../../src/domains/previews/application/cqrs/commands/consume-preview.command";
import { PromoteStagedPreviewCommandHandler } from "../../src/domains/previews/application/cqrs/commands/promote-staged-preview.command";
import { StagePreviewCommandHandler } from "../../src/domains/previews/application/cqrs/commands/stage-preview.command";
import { PreviewVaultService } from "../../src/domains/previews/application/services/preview-vault.service";
import { InMemoryPendingPreviewAdapter } from "../../src/domains/previews/infra/adapters/in-memory-pending-preview.adapter";
import { ApplySettingsPreviewCommandHandler } from "../../src/domains/settings/application/cqrs/commands/apply-settings-preview.command";
import { StageSettingsPreviewCommandHandler } from "../../src/domains/settings/application/cqrs/commands/stage-settings-preview.command";
import { GetMemberSettingsQueryHandler } from "../../src/domains/settings/application/cqrs/queries/get-member-settings.query";
import { MemberSettingsService } from "../../src/domains/settings/application/services/member-settings.service";
import { MemberSettingsAggregate } from "../../src/domains/settings/domain/aggregates/member-settings.aggregate";
import { MemberSeatNotFoundError } from "../../src/domains/settings/domain/errors/settings.error";
import { SettingsConfigurationDomainService } from "../../src/domains/settings/domain/services/settings-configuration.service";
import { DrizzleMemberSettingsAdapter } from "../../src/domains/settings/infra/adapters/drizzle-member-settings.adapter";
import { DrizzleDatabase } from "../../src/modules/database/database.module";

export interface TestContext {
  after: (fn: () => unknown) => void;
}

function adminConnectionUrl(baseUrl: string) {
  const url = new URL(baseUrl);
  url.pathname = "/postgres";
  return url.toString();
}

function databaseConnectionUrl(baseUrl: string, dbName: string) {
  const url = new URL(baseUrl);
  url.pathname = `/${dbName}`;
  return url.toString();
}

export class TestDatabaseFixture {
  readonly connection: DatabaseConnection;
  private readonly settingsRepo: DrizzleMemberSettingsAdapter;
  private readonly healthRepo: DrizzleHealthAdapter;

  constructor(pool: pg.Pool) {
    this.connection = createDatabase(pool);
    const drizzleDb = new DrizzleDatabase(this.connection.db);
    this.settingsRepo = new DrizzleMemberSettingsAdapter(drizzleDb);
    this.healthRepo = new DrizzleHealthAdapter(drizzleDb);
  }

  ready(): Promise<boolean> {
    return createHouseholdSetupService(this.connection).isReady();
  }

  initialize(hashes: Record<Username, string>): Promise<void> {
    return createHouseholdSetupService(this.connection).provisionSeats(hashes);
  }

  async read(seat: number): Promise<{ data: Settings; revision: number }> {
    const aggregate = await this.settingsRepo.findOne({ where: { seat } });
    if (!aggregate) throw new MemberSeatNotFoundError(seat);
    return {
      data: aggregate.data,
      revision: aggregate.revision,
    };
  }

  commit(seat: number, revision: number, data: Settings): Promise<number> {
    const aggregate = MemberSettingsAggregate.create({ seat, revision, data });
    return this.settingsRepo.save(aggregate, revision);
  }

  async seedItem(seat: number, item: Item): Promise<void> {
    const entity = HealthItemEntity.create({ seat, revision: 0, item });
    await this.healthRepo.saveItem({
      entity,
      isNew: true,
      expectedRevision: 0,
      history: {
        id: randomUUID(),
        seat,
        regimen: entity.kind,
        kind: "item",
        at: "2026-01-01T00:00:00Z",
        summary: `Saved ${entity.kind} ${entity.name}`,
        itemId: entity.id,
      },
    });
  }

  async seedCycle(
    seat: number,
    cycle: Cycle,
    itemId: string | null = null,
  ): Promise<void> {
    const entity = HealthCycleEntity.create({
      id: randomUUID(),
      seat,
      itemId,
      revision: 0,
      cycle,
    });
    await this.healthRepo.saveCycle({
      entity,
      isNew: true,
      expectedRevision: 0,
      history: {
        id: randomUUID(),
        seat,
        regimen: entity.kind,
        kind: "cycle",
        at: "2026-01-01T00:00:00Z",
        summary: `Started cycle ${entity.name}`,
        itemId,
      },
    });
  }

  listOccurrences(seat: number, kind?: RegimenKind): Promise<Occurrence[]> {
    return this.healthRepo.findManyOccurrences({ where: { seat, kind } });
  }

  createSettingsHarness() {
    const previewsAdapter = new InMemoryPendingPreviewAdapter();
    const previewVault = new PreviewVaultService(previewsAdapter);
    const stagePreview = new StagePreviewCommandHandler(previewVault);
    const promotePreview = new PromoteStagedPreviewCommandHandler(previewVault);
    const consumePreview = new ConsumePreviewCommandHandler(previewVault);

    const settingsConfiguration = new SettingsConfigurationDomainService();
    const settingsService = new MemberSettingsService(
      this.settingsRepo,
      settingsConfiguration,
      stagePreview,
    );
    const getMemberSettings = new GetMemberSettingsQueryHandler(
      settingsService,
    );
    const stageSettingsPreview = new StageSettingsPreviewCommandHandler(
      settingsService,
    );
    const applySettingsPreview = new ApplySettingsPreviewCommandHandler(
      settingsService,
    );

    const calendar = new CalendarDomainService();
    const streaks = new StreakDomainService();
    const healthConfig = new HealthConfigurationDomainService();
    const regimen = new RegimenDomainService();
    const healthService = new HealthService(
      this.healthRepo,
      getMemberSettings,
      stagePreview,
      healthConfig,
      regimen,
      calendar,
      streaks,
    );
    const stageHealthPreview = new StageHealthPreviewCommandHandler(
      healthService,
    );
    const applyHealthPreview = new ApplyHealthPreviewCommandHandler(
      healthService,
    );

    const decisionService = new PreviewDecisionService(
      consumePreview,
      applySettingsPreview,
      applyHealthPreview,
    );

    const guardrails = new ChatGuardrailsDomainService();
    const settingsTools = new SettingsTool(
      getMemberSettings,
      stageSettingsPreview,
    );
    const healthTools = new HealthTool(stageHealthPreview, guardrails);

    return {
      settingsService,
      decisionService,
      healthService,
      createChatService: (model: LanguageModelV4) =>
        new HouseholdChatService(
          settingsTools,
          healthTools,
          promotePreview,
          guardrails,
          new XaiChatModelAdapter(model),
        ),
    };
  }

  close(): Promise<void> {
    return this.connection.close();
  }
}

export async function withUnmigratedTestDb(t: TestContext) {
  const baseUrl = databaseUrl();
  const dbName = `household_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Client({
    connectionString: adminConnectionUrl(baseUrl),
  });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await admin.end();
  }

  const url = databaseConnectionUrl(baseUrl, dbName);
  const pools: pg.Pool[] = [];
  const openPool = () => {
    const pool = createPool(url);
    pools.push(pool);
    return pool;
  };

  const cleanups: Array<() => unknown> = [];
  const originalAfter = t.after.bind(t);
  t.after = (fn: () => unknown) => {
    cleanups.push(fn);
  };

  originalAfter(async () => {
    for (const fn of cleanups.reverse()) {
      await fn();
    }
    await Promise.allSettled(
      pools.map((p) => (p.ended ? Promise.resolve() : p.end())),
    );
    const cleanup = new pg.Client({
      connectionString: adminConnectionUrl(baseUrl),
    });
    await cleanup.connect();
    try {
      await cleanup.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    } finally {
      await cleanup.end();
    }
  });

  return { dbName, url, openPool };
}

export async function withTestStore(t: TestContext) {
  const { openPool } = await withUnmigratedTestDb(t);
  const pool = openPool();
  await runMigrations(pool);
  const store = new TestDatabaseFixture(pool);
  t.after(() => store.close());
  return store;
}
