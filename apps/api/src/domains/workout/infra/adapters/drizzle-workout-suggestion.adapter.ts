import { Inject, Injectable } from "@nestjs/common";
import { and, eq, type InferSelectModel } from "drizzle-orm";
import { workoutProgressionSuggestions } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { WorkoutSuggestionEntity } from "../../domain/entities/workout-suggestion.entity";
import {
  type FindOneWorkoutSuggestionOptions,
  WorkoutSuggestionRepositoryPort,
} from "../../domain/ports/workout-suggestion-repository.port";
import { WorkoutDb, type WorkoutExecutor } from "./workout-db";

type SuggestionRow = InferSelectModel<typeof workoutProgressionSuggestions>;

@Injectable()
export class DrizzleWorkoutSuggestionAdapter extends WorkoutSuggestionRepositoryPort {
  private connection: WorkoutDb;

  constructor(@Inject(DrizzleDatabase) database: DrizzleDatabase) {
    super();
    this.connection = new WorkoutDb(database);
  }

  using(executor: WorkoutExecutor): DrizzleWorkoutSuggestionAdapter {
    const bound = new DrizzleWorkoutSuggestionAdapter(this.connection.database);
    bound.connection = this.connection.using(executor);
    return bound;
  }

  private get db() {
    return this.connection.db;
  }

  async findOne({
    where,
  }: FindOneWorkoutSuggestionOptions): Promise<WorkoutSuggestionEntity | null> {
    const [row] = await this.db
      .select()
      .from(workoutProgressionSuggestions)
      .where(
        and(
          eq(workoutProgressionSuggestions.seat, where.seat),
          eq(workoutProgressionSuggestions.id, where.id),
        ),
      )
      .limit(1);
    return row ? this.toDomain(row) : null;
  }

  async save(entity: WorkoutSuggestionEntity): Promise<void> {
    const record = this.toRecord(entity);
    const existing = await this.findOne({
      where: { seat: entity.seat, id: entity.id },
    });
    if (!existing) {
      await this.db.insert(workoutProgressionSuggestions).values(record);
      return;
    }
    await this.db
      .update(workoutProgressionSuggestions)
      .set({
        status: record.status,
        sessionId: record.sessionId,
      })
      .where(
        and(
          eq(workoutProgressionSuggestions.seat, entity.seat),
          eq(workoutProgressionSuggestions.id, entity.id),
        ),
      );
  }

  private toDomain(row: SuggestionRow): WorkoutSuggestionEntity {
    return WorkoutSuggestionEntity.create({
      seat: row.seat,
      suggestion: {
        id: row.id,
        routineId: row.routineId,
        sessionId: row.sessionId,
        historySummary: row.historySummary,
        suggestedExercises: row.suggestedExercises,
        status: row.status,
        createdAt: row.createdAt,
        expiresAt: row.expiresAt,
      },
    });
  }

  private toRecord(entity: WorkoutSuggestionEntity) {
    return {
      id: entity.id,
      seat: entity.seat,
      routineId: entity.routineId,
      sessionId: entity.sessionId,
      historySummary: entity.historySummary,
      suggestedExercises: entity.suggestedExercises.map((group) => ({
        kind: group.kind,
        exercises: group.exercises.map((exercise) => ({ ...exercise })),
      })),
      status: entity.status,
      createdAt: entity.createdAt,
      expiresAt: entity.expiresAt,
    };
  }
}
