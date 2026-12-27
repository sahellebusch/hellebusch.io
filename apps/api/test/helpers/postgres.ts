import { randomUUID } from "node:crypto";
import pg from "pg";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import type { Settings } from "@house/contract";
import { databaseUrl } from "../../src/db/config";
import {
  createDatabase,
  createPool,
  type DatabaseConnection,
  runMigrations,
} from "../../src/db/index";
import { HouseholdChatService } from "../../src/domains/chat/application/services/household-chat.service";
import { MemberSettingsTool } from "../../src/domains/chat/application/tools/member-settings.tool";
import { ChatGuardrailsDomainService } from "../../src/domains/chat/domain/services/chat-guardrails.service";
import { XaiChatModelAdapter } from "../../src/domains/chat/infra/adapters/xai-chat-model.adapter";
import type { Username } from "../../src/domains/identity/domain/contracts/household-roster";
import { createHouseholdSetupService } from "../../src/domains/identity/identity.module";
import { PromoteStagedPreviewCommandHandler } from "../../src/domains/member-state/application/cqrs/commands/promote-staged-preview.command";
import { StageMemberPreviewCommandHandler } from "../../src/domains/member-state/application/cqrs/commands/stage-member-preview.command";
import { GetMemberSettingsQueryHandler } from "../../src/domains/member-state/application/cqrs/queries/get-member-settings.query";
import { MemberPreviewService } from "../../src/domains/member-state/application/services/member-preview.service";
import { MemberSettingsService } from "../../src/domains/member-state/application/services/member-settings.service";
import { MemberStateAggregate } from "../../src/domains/member-state/domain/aggregates/member-state.aggregate";
import { MemberSeatNotFoundError } from "../../src/domains/member-state/domain/errors/member-state.error";
import { CalendarDomainService } from "../../src/domains/member-state/domain/services/calendar.service";
import { MemberConfigurationDomainService } from "../../src/domains/member-state/domain/services/configuration.service";
import { HistoryDomainService } from "../../src/domains/member-state/domain/services/history.service";
import { DrizzleMemberStateAdapter } from "../../src/domains/member-state/infra/adapters/drizzle-member-state.adapter";
import { InMemoryPendingPreviewAdapter } from "../../src/domains/member-state/infra/adapters/in-memory-pending-preview.adapter";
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
  private readonly memberStates: DrizzleMemberStateAdapter;

  constructor(pool: pg.Pool) {
    this.connection = createDatabase(pool);
    this.memberStates = new DrizzleMemberStateAdapter(
      new DrizzleDatabase(this.connection.db),
    );
  }

  ready(): Promise<boolean> {
    return createHouseholdSetupService(this.connection).isReady();
  }

  initialize(hashes: Record<Username, string>): Promise<void> {
    return createHouseholdSetupService(this.connection).provisionSeats(hashes);
  }

  async read(seat: number): Promise<{ data: Settings; revision: number }> {
    const aggregate = await this.memberStates.findOne({ where: { seat } });
    if (!aggregate) throw new MemberSeatNotFoundError(seat);
    return {
      data: aggregate.data,
      revision: aggregate.revision,
    };
  }

  commit(seat: number, revision: number, data: Settings): Promise<number> {
    const aggregate = MemberStateAggregate.create({ seat, revision, data });
    return this.memberStates.save(aggregate, revision);
  }

  createSettingsHarness() {
    const previewsAdapter = new InMemoryPendingPreviewAdapter();
    const calendar = new CalendarDomainService();
    const history = new HistoryDomainService();
    const configuration = new MemberConfigurationDomainService();
    const previewService = new MemberPreviewService(
      this.memberStates,
      previewsAdapter,
      history,
      calendar,
    );
    const settingsService = new MemberSettingsService(
      this.memberStates,
      configuration,
      previewService,
    );
    const getMemberSettings = new GetMemberSettingsQueryHandler(
      settingsService,
    );
    const stageMemberPreview = new StageMemberPreviewCommandHandler(
      settingsService,
    );
    const promotePreview = new PromoteStagedPreviewCommandHandler(
      previewService,
    );
    const guardrails = new ChatGuardrailsDomainService();
    const settingsTools = new MemberSettingsTool(
      getMemberSettings,
      stageMemberPreview,
      guardrails,
    );
    return {
      settingsService,
      getMemberSettings,
      stageMemberPreview,
      promotePreview,
      createChatService: (model: LanguageModelV4) =>
        new HouseholdChatService(
          settingsTools,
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
