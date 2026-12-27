import { Inject, Injectable } from "@nestjs/common";
import { asc, eq, sql, type InferSelectModel } from "drizzle-orm";
import { members } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import {
  household,
  initialSettings,
  type Username,
} from "../../domain/contracts/household-roster";
import {
  HouseholdAlreadyConfiguredError,
  PartialHouseholdStateError,
} from "../../domain/errors/identity.error";
import {
  CredentialRepositoryPort,
  type FindOneCredentialOptions,
  type SeatCredential,
} from "../../domain/ports/credential-repository.port";

const SETUP_ADVISORY_LOCK = 7_812_001;
type CredentialRecord = Pick<
  InferSelectModel<typeof members>,
  "seat" | "password"
>;

@Injectable()
export class DrizzleCredentialAdapter extends CredentialRepositoryPort {
  constructor(
    @Inject(DrizzleDatabase) private readonly database: DrizzleDatabase,
  ) {
    super();
  }

  async isReady(): Promise<boolean> {
    const rows = await this.database.db
      .select({ seat: members.seat })
      .from(members)
      .orderBy(asc(members.seat));
    if (rows.length === 0) return false;
    if (rows.length === household.length) return true;
    throw new PartialHouseholdStateError(rows.length);
  }

  async initializeHousehold(hashes: Record<Username, string>): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(${SETUP_ADVISORY_LOCK})`,
      );
      const existing = await tx
        .select({ seat: members.seat })
        .from(members)
        .orderBy(asc(members.seat));
      if (existing.length === household.length) {
        throw new HouseholdAlreadyConfiguredError();
      }
      if (existing.length > 0) {
        throw new PartialHouseholdStateError(existing.length);
      }
      await tx.insert(members).values(
        household.map(({ seat, username, name }) => ({
          seat,
          password: hashes[username],
          data: initialSettings(name),
          revision: 0,
        })),
      );
    });
  }

  async findOne({
    where,
  }: FindOneCredentialOptions): Promise<SeatCredential | null> {
    const [record] = await this.database.db
      .select({ seat: members.seat, password: members.password })
      .from(members)
      .where(eq(members.seat, where.seat))
      .limit(1);
    return record?.password ? this.toDomain(record) : null;
  }

  private toDomain(record: CredentialRecord): SeatCredential {
    return {
      seat: record.seat,
      passwordHash: record.password,
    };
  }
}
