import { createPool, runMigrations } from "./index";

const pool = createPool();
try {
  await runMigrations(pool);
  console.log("Database migrations applied.");
} finally {
  await pool.end();
}
