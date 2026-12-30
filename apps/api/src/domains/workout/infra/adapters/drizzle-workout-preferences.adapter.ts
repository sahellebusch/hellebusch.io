import { Injectable } from "@nestjs/common";
import { and, eq, sql, type InferSelectModel } from "drizzle-orm";
import { workoutPreferences } from "../../../../db/schema";
import { WorkoutPreferencesEntity } from "../../domain/entities/workout-preferences.entity";
import { StaleWorkoutRevisionError } from "../../domain/errors/workout.error";
import {
  type FindOneWorkoutPreferencesOptions,
  WorkoutPreferencesRepositoryPort,
} from "../../domain/ports/workout-preferences-repository.port";
import { DEFAULT_REST_SECONDS } from "../../domain/types/workout.types";
import type { WorkoutExecutor } from "./workout-db";

type PreferencesRow = InferSelectModel<typeof workoutPreferences>;

@Injectable()
export class DrizzleWorkoutPreferencesAdapter extends WorkoutPreferencesRepositoryPort {
  constructor(private readonly db: WorkoutExecutor) {
    super();
  }

  async findOne({
    where,
  }: FindOneWorkoutPreferencesOptions): Promise<WorkoutPreferencesEntity> {
    const [row] = await this.db
      .select()
      .from(workoutPreferences)
      .where(eq(workoutPreferences.seat, where.seat))
      .limit(1);
    if (row) return this.toDomain(row);
    await this.db
      .insert(workoutPreferences)
      .values({
        ...this.toRecord(
          WorkoutPreferencesEntity.create({
            seat: where.seat,
            revision: 0,
            defaultRestSeconds: DEFAULT_REST_SECONDS,
          }),
        ),
        revision: 0,
      })
      .onConflictDoNothing();
    return this.toDomain({
      seat: where.seat,
      defaultRestSeconds: DEFAULT_REST_SECONDS,
      revision: 0,
    });
  }

  async save(
    entity: WorkoutPreferencesEntity,
    expectedRevision: number,
  ): Promise<number> {
    await this.findOne({ where: { seat: entity.seat } });
    const updated = await this.db
      .update(workoutPreferences)
      .set({
        defaultRestSeconds: this.toRecord(entity).defaultRestSeconds,
        revision: sql`${workoutPreferences.revision} + 1`,
      })
      .where(
        and(
          eq(workoutPreferences.seat, entity.seat),
          eq(workoutPreferences.revision, expectedRevision),
        ),
      )
      .returning({ revision: workoutPreferences.revision });
    if (updated.length !== 1) throw new StaleWorkoutRevisionError();
    return updated[0].revision;
  }

  private toDomain(row: PreferencesRow): WorkoutPreferencesEntity {
    return WorkoutPreferencesEntity.create({
      seat: row.seat,
      revision: row.revision,
      defaultRestSeconds: row.defaultRestSeconds,
    });
  }

  private toRecord(entity: WorkoutPreferencesEntity) {
    return {
      seat: entity.seat,
      defaultRestSeconds: entity.defaultRestSeconds,
    };
  }
}
