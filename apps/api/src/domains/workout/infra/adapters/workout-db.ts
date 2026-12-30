import type { DrizzleClient } from "../../../../db/index";

export type WorkoutTx = Parameters<
  Parameters<DrizzleClient["transaction"]>[0]
>[0];

export type WorkoutExecutor = DrizzleClient | WorkoutTx;
