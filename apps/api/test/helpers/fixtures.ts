import type pg from "pg";
import type { Cycle, Item, RegimenKind, Settings } from "@house/contract";
import { createDatabase, type DatabaseConnection } from "../../src/db/index";
import { HealthCycleEntity } from "../../src/domains/health/domain/entities/health-cycle.entity";
import { HealthItemEntity } from "../../src/domains/health/domain/entities/health-item.entity";
import type { HealthOccurrenceRecord } from "../../src/domains/health/domain/types/health.types";
import { DilutionConversionDomainService } from "../../src/domains/health/domain/services/dilution-conversion.service";
import { DrizzleHealthAdapter } from "../../src/domains/health/infra/adapters/drizzle-health.adapter";
import type { Username } from "../../src/domains/identity/domain/contracts/household-roster";
import { createHouseholdSetupService } from "../../src/domains/identity/identity.module";
import { toSettingsContract } from "../../src/domains/settings/application/mappers/member-settings.mapper";
import { MemberSettingsAggregate } from "../../src/domains/settings/domain/aggregates/member-settings.aggregate";
import { MemberSeatNotFoundError } from "../../src/domains/settings/domain/errors/settings.error";
import { DrizzleMemberSettingsAdapter } from "../../src/domains/settings/infra/adapters/drizzle-member-settings.adapter";
import { DrizzleDatabase } from "../../src/modules/database/database.module";
import { createUlid } from "../../src/shared/ddd/ulid";
import { type TestContext, withTestDatabase } from "./postgres";

export class TestDatabaseFixture {
  readonly connection: DatabaseConnection;
  private readonly settingsRepo: DrizzleMemberSettingsAdapter;
  private readonly healthRepo: DrizzleHealthAdapter;

  constructor(source: pg.Pool | DatabaseConnection) {
    this.connection = "db" in source ? source : createDatabase(source);
    const drizzleDb = new DrizzleDatabase(this.connection.db);
    this.settingsRepo = new DrizzleMemberSettingsAdapter(drizzleDb);
    this.healthRepo = new DrizzleHealthAdapter(
      drizzleDb,
      new DilutionConversionDomainService(),
    );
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
      data: toSettingsContract(aggregate),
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
        id: createUlid(),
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
      id: createUlid(),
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
        id: createUlid(),
        seat,
        regimen: entity.kind,
        kind: "cycle",
        at: "2026-01-01T00:00:00Z",
        summary: `Started cycle ${entity.name}`,
        itemId,
      },
    });
  }

  listOccurrences(
    seat: number,
    kind?: RegimenKind,
  ): Promise<HealthOccurrenceRecord[]> {
    return this.healthRepo.findManyOccurrences({ where: { seat, kind } });
  }

  close(): Promise<void> {
    return this.connection.close();
  }
}

export async function withTestStore(
  t: TestContext,
): Promise<TestDatabaseFixture> {
  const connection = await withTestDatabase(t);
  return new TestDatabaseFixture(connection);
}
