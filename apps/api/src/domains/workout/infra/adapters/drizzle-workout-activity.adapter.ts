import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, gte, lte, type InferSelectModel } from "drizzle-orm";
import { workoutActivityLogs } from "../../../../db/schema";
import { DrizzleDatabase } from "../../../../modules/database/database.module";
import { WorkoutActivityEntity } from "../../domain/entities/workout-activity.entity";
import {
  type FindManyWorkoutActivityOptions,
  WorkoutActivityRepositoryPort,
} from "../../domain/ports/workout-activity-repository.port";
import { WorkoutDb, type WorkoutExecutor } from "./workout-db";

type ActivityRow = InferSelectModel<typeof workoutActivityLogs>;

@Injectable()
export class DrizzleWorkoutActivityAdapter extends WorkoutActivityRepositoryPort {
  private connection: WorkoutDb;

  constructor(@Inject(DrizzleDatabase) database: DrizzleDatabase) {
    super();
    this.connection = new WorkoutDb(database);
  }

  using(executor: WorkoutExecutor): DrizzleWorkoutActivityAdapter {
    const bound = new DrizzleWorkoutActivityAdapter(this.connection.database);
    bound.connection = this.connection.using(executor);
    return bound;
  }

  private get db() {
    return this.connection.db;
  }

  async findMany({
    where,
  }: FindManyWorkoutActivityOptions): Promise<WorkoutActivityEntity[]> {
    const conditions = [eq(workoutActivityLogs.seat, where.seat)];
    if (where.from) {
      conditions.push(gte(workoutActivityLogs.performedOn, where.from));
    }
    if (where.to) {
      conditions.push(lte(workoutActivityLogs.performedOn, where.to));
    }
    const rows = await this.db
      .select()
      .from(workoutActivityLogs)
      .where(and(...conditions))
      .orderBy(asc(workoutActivityLogs.seq));
    return rows.map((row) => this.toDomain(row));
  }

  async save(entity: WorkoutActivityEntity): Promise<void> {
    await this.db.insert(workoutActivityLogs).values(this.toRecord(entity));
  }

  private toDomain(row: ActivityRow): WorkoutActivityEntity {
    return WorkoutActivityEntity.create({
      seat: row.seat,
      activity: {
        id: row.id,
        name: row.name,
        performedOn: row.performedOn,
        durationSeconds: row.durationSeconds,
        metrics: row.metrics ?? null,
        note: row.note,
        createdAt: row.createdAt,
      },
    });
  }

  private toRecord(entity: WorkoutActivityEntity) {
    return {
      id: entity.id,
      seat: entity.seat,
      name: entity.name,
      nameKey: entity.nameKey,
      performedOn: entity.performedOn,
      durationSeconds: entity.durationSeconds,
      metrics: entity.metrics,
      note: entity.note,
      createdAt: entity.createdAt,
    };
  }
}
