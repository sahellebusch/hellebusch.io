import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, ilike, sql, type InferSelectModel } from "drizzle-orm";
import { workoutExercises } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { WorkoutExerciseEntity } from "../../domain/entities/workout-exercise.entity";
import { StaleWorkoutRevisionError } from "../../domain/errors/workout.error";
import {
  type FindManyWorkoutExerciseOptions,
  type FindOneWorkoutExerciseOptions,
  WorkoutExerciseRepositoryPort,
} from "../../domain/ports/workout-exercise-repository.port";
import type {
  DomainEffortKind,
  DomainLoadUnit,
} from "../../domain/types/workout.types";
import { WorkoutDb, type WorkoutExecutor } from "./workout-db";

type ExerciseRow = InferSelectModel<typeof workoutExercises>;

@Injectable()
export class DrizzleWorkoutExerciseAdapter extends WorkoutExerciseRepositoryPort {
  private connection: WorkoutDb;

  constructor(@Inject(DrizzleDatabase) database: DrizzleDatabase) {
    super();
    this.connection = new WorkoutDb(database);
  }

  using(executor: WorkoutExecutor): DrizzleWorkoutExerciseAdapter {
    const bound = new DrizzleWorkoutExerciseAdapter(this.connection.database);
    bound.connection = this.connection.using(executor);
    return bound;
  }

  private get db() {
    return this.connection.db;
  }

  async findOne({
    where,
  }: FindOneWorkoutExerciseOptions): Promise<WorkoutExerciseEntity | null> {
    const [row] = await this.db
      .select()
      .from(workoutExercises)
      .where(
        and(
          eq(workoutExercises.seat, where.seat),
          where.id
            ? eq(workoutExercises.id, where.id)
            : eq(workoutExercises.nameKey, where.nameKey ?? ""),
        ),
      )
      .limit(1);
    return row ? this.toDomain(row) : null;
  }

  async findMany({
    where,
  }: FindManyWorkoutExerciseOptions): Promise<WorkoutExerciseEntity[]> {
    const conditions = [eq(workoutExercises.seat, where.seat)];
    if (where.query) {
      conditions.push(ilike(workoutExercises.name, `%${where.query}%`));
    }
    const rows = await this.db
      .select()
      .from(workoutExercises)
      .where(and(...conditions))
      .orderBy(asc(workoutExercises.seq));
    return rows.map((row) => this.toDomain(row));
  }

  async save(
    entity: WorkoutExerciseEntity,
    expectedRevision: number,
  ): Promise<number> {
    if (expectedRevision === 0) {
      await this.db
        .insert(workoutExercises)
        .values({
          ...this.toRecord(entity),
          revision: 1,
        })
        .onConflictDoNothing();
      return 1;
    }
    const updated = await this.db
      .update(workoutExercises)
      .set({
        ...this.toRecord(entity),
        revision: sql`${workoutExercises.revision} + 1`,
      })
      .where(
        and(
          eq(workoutExercises.id, entity.id),
          eq(workoutExercises.seat, entity.seat),
          eq(workoutExercises.revision, expectedRevision),
        ),
      )
      .returning({ revision: workoutExercises.revision });
    if (updated.length !== 1) throw new StaleWorkoutRevisionError();
    return updated[0].revision;
  }

  private toDomain(row: ExerciseRow): WorkoutExerciseEntity {
    return WorkoutExerciseEntity.create({
      seat: row.seat,
      revision: row.revision,
      exercise: {
        id: row.id,
        name: row.name,
        notes: row.notes,
        effortKind: row.effortKind as DomainEffortKind,
        defaultSets: row.defaultSets,
        defaultReps: row.defaultReps,
        defaultHoldSeconds: row.defaultHoldSeconds,
        defaultLoad: row.defaultLoad,
        loadUnit: (row.loadUnit as DomainLoadUnit | null) ?? null,
        restSeconds: row.restSeconds,
      },
    });
  }

  private toRecord(entity: WorkoutExerciseEntity) {
    return {
      id: entity.id,
      seat: entity.seat,
      name: entity.name,
      nameKey: entity.nameKey,
      notes: entity.notes,
      effortKind: entity.effortKind,
      defaultSets: entity.defaultSets,
      defaultReps: entity.defaultReps,
      defaultHoldSeconds: entity.defaultHoldSeconds,
      defaultLoad: entity.defaultLoad,
      loadUnit: entity.loadUnit,
      restSeconds: entity.restSeconds,
    };
  }
}
