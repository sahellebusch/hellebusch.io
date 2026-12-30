import { Injectable } from "@nestjs/common";
import { and, desc, eq, sql, type InferSelectModel } from "drizzle-orm";
import { workoutHistory } from "../../../../db/schema";
import { WorkoutHistoryEntity } from "../../domain/entities/workout-history.entity";
import {
  type FindManyWorkoutHistoryOptions,
  WorkoutHistoryRepositoryPort,
} from "../../domain/ports/workout-history-repository.port";
import type { WorkoutHistoryPage } from "../../domain/types/workout.types";
import type { WorkoutExecutor } from "./workout-db";

type HistoryRow = InferSelectModel<typeof workoutHistory>;

@Injectable()
export class DrizzleWorkoutHistoryAdapter extends WorkoutHistoryRepositoryPort {
  constructor(private readonly db: WorkoutExecutor) {
    super();
  }

  async findMany({
    where,
  }: FindManyWorkoutHistoryOptions): Promise<WorkoutHistoryPage> {
    const limit = where.limit ?? 50;
    const conditions = [eq(workoutHistory.seat, where.seat)];
    if (where.cursor) {
      conditions.push(sql`${workoutHistory.seq} < ${Number(where.cursor)}`);
    }
    const rows = await this.db
      .select()
      .from(workoutHistory)
      .where(and(...conditions))
      .orderBy(desc(workoutHistory.seq))
      .limit(limit + 1);
    const items = rows
      .slice(0, limit)
      .map((row) => this.toDomain(row).snapshot());
    return {
      items,
      ...(rows.length > limit
        ? { nextCursor: String(rows[limit - 1]?.seq ?? "") }
        : {}),
    };
  }

  async save(entity: WorkoutHistoryEntity): Promise<void> {
    await this.db.insert(workoutHistory).values(this.toRecord(entity));
  }

  private toDomain(row: HistoryRow): WorkoutHistoryEntity {
    return WorkoutHistoryEntity.create({
      seat: row.seat,
      event: {
        id: row.id,
        kind: row.kind,
        at: row.at,
        summary: row.summary,
        exerciseId: row.exerciseId,
        routineId: row.routineId,
        sessionId: row.sessionId,
        activityId: row.activityId,
      },
    });
  }

  private toRecord(entity: WorkoutHistoryEntity) {
    return {
      id: entity.id,
      seat: entity.seat,
      kind: entity.kind,
      at: entity.at,
      summary: entity.summary,
      exerciseId: entity.exerciseId,
      routineId: entity.routineId,
      sessionId: entity.sessionId,
      activityId: entity.activityId,
    };
  }
}
