import type { DrizzleClient } from "../../../../db/index";
import type { DrizzleDatabase } from "../../../../modules/database/database.module";

export type WorkoutTx = Parameters<
  Parameters<DrizzleClient["transaction"]>[0]
>[0];

export type WorkoutExecutor = DrizzleClient | WorkoutTx;

export class WorkoutDb {
  constructor(
    readonly database: DrizzleDatabase,
    private readonly executor?: WorkoutExecutor,
  ) {}

  using(executor: WorkoutExecutor): WorkoutDb {
    return new WorkoutDb(this.database, executor);
  }

  get db(): WorkoutExecutor {
    return this.executor ?? this.database.db;
  }
}
