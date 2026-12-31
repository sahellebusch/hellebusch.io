import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNull, type InferSelectModel } from "drizzle-orm";
import { workoutPersonalRecords } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { WorkoutPersonalRecordEntity } from "../../domain/entities/workout-personal-record.entity";
import {
  type FindManyWorkoutPersonalRecordOptions,
  WorkoutPersonalRecordRepositoryPort,
} from "../../domain/ports/workout-personal-record-repository.port";
import { WorkoutDb, type WorkoutExecutor } from "./workout-db";

type RecordRow = InferSelectModel<typeof workoutPersonalRecords>;

@Injectable()
export class DrizzleWorkoutPersonalRecordAdapter extends WorkoutPersonalRecordRepositoryPort {
  private connection: WorkoutDb;

  constructor(@Inject(DrizzleDatabase) database: DrizzleDatabase) {
    super();
    this.connection = new WorkoutDb(database);
  }

  using(executor: WorkoutExecutor): DrizzleWorkoutPersonalRecordAdapter {
    const bound = new DrizzleWorkoutPersonalRecordAdapter(
      this.connection.database,
    );
    bound.connection = this.connection.using(executor);
    return bound;
  }

  private get db() {
    return this.connection.db;
  }

  async findMany({
    where,
  }: FindManyWorkoutPersonalRecordOptions): Promise<
    WorkoutPersonalRecordEntity[]
  > {
    const conditions = [eq(workoutPersonalRecords.seat, where.seat)];
    if (where.kind) {
      conditions.push(eq(workoutPersonalRecords.kind, where.kind));
    }
    if (where.exerciseId) {
      conditions.push(eq(workoutPersonalRecords.exerciseId, where.exerciseId));
    }
    if (where.sessionId) {
      conditions.push(eq(workoutPersonalRecords.sessionId, where.sessionId));
    }
    const rows = await this.db
      .select()
      .from(workoutPersonalRecords)
      .where(and(...conditions));
    return rows.map((row) => this.toDomain(row));
  }

  async save(entity: WorkoutPersonalRecordEntity): Promise<void> {
    const record = this.toRecord(entity);
    const [existing] = await this.db
      .select()
      .from(workoutPersonalRecords)
      .where(
        and(
          eq(workoutPersonalRecords.seat, record.seat),
          eq(workoutPersonalRecords.kind, record.kind),
          record.exerciseId
            ? eq(workoutPersonalRecords.exerciseId, record.exerciseId)
            : isNull(workoutPersonalRecords.exerciseId),
        ),
      )
      .limit(1);
    if (existing) {
      await this.db
        .update(workoutPersonalRecords)
        .set({
          sessionId: record.sessionId,
          value: record.value,
          achievedAt: record.achievedAt,
        })
        .where(eq(workoutPersonalRecords.id, existing.id));
      return;
    }
    await this.db.insert(workoutPersonalRecords).values(record);
  }

  private toDomain(row: RecordRow): WorkoutPersonalRecordEntity {
    return WorkoutPersonalRecordEntity.create({
      seat: row.seat,
      record: {
        id: row.id,
        kind: row.kind,
        exerciseId: row.exerciseId,
        sessionId: row.sessionId,
        value: row.value,
        achievedAt: row.achievedAt,
      },
    });
  }

  private toRecord(entity: WorkoutPersonalRecordEntity) {
    return {
      id: entity.id,
      seat: entity.seat,
      kind: entity.kind,
      exerciseId: entity.exerciseId,
      sessionId: entity.sessionId,
      value: entity.value,
      achievedAt: entity.achievedAt,
    };
  }
}
