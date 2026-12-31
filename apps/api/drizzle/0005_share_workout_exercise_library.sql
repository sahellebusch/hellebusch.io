WITH ranked AS (
	SELECT
		id,
		FIRST_VALUE(id) OVER (PARTITION BY name_key ORDER BY seq ASC, id ASC) AS keep_id
	FROM workout_exercises
),
dupes AS (
	SELECT id AS drop_id, keep_id
	FROM ranked
	WHERE id <> keep_id
)
UPDATE workout_routine_exercises AS target
SET exercise_id = dupes.keep_id
FROM dupes
WHERE target.exercise_id = dupes.drop_id;--> statement-breakpoint
WITH ranked AS (
	SELECT
		id,
		FIRST_VALUE(id) OVER (PARTITION BY name_key ORDER BY seq ASC, id ASC) AS keep_id
	FROM workout_exercises
),
dupes AS (
	SELECT id AS drop_id, keep_id
	FROM ranked
	WHERE id <> keep_id
)
UPDATE workout_session_exercises AS target
SET exercise_id = dupes.keep_id
FROM dupes
WHERE target.exercise_id = dupes.drop_id;--> statement-breakpoint
WITH ranked AS (
	SELECT
		id,
		FIRST_VALUE(id) OVER (PARTITION BY name_key ORDER BY seq ASC, id ASC) AS keep_id
	FROM workout_exercises
),
dupes AS (
	SELECT id AS drop_id, keep_id
	FROM ranked
	WHERE id <> keep_id
)
UPDATE workout_set_logs AS target
SET exercise_id = dupes.keep_id
FROM dupes
WHERE target.exercise_id = dupes.drop_id;--> statement-breakpoint
WITH ranked AS (
	SELECT
		id,
		FIRST_VALUE(id) OVER (PARTITION BY name_key ORDER BY seq ASC, id ASC) AS keep_id
	FROM workout_exercises
),
dupes AS (
	SELECT id AS drop_id, keep_id
	FROM ranked
	WHERE id <> keep_id
)
UPDATE workout_personal_records AS target
SET exercise_id = dupes.keep_id
FROM dupes
WHERE target.exercise_id = dupes.drop_id;--> statement-breakpoint
WITH ranked AS (
	SELECT
		id,
		FIRST_VALUE(id) OVER (PARTITION BY name_key ORDER BY seq ASC, id ASC) AS keep_id
	FROM workout_exercises
),
dupes AS (
	SELECT id AS drop_id, keep_id
	FROM ranked
	WHERE id <> keep_id
)
UPDATE workout_history AS target
SET exercise_id = dupes.keep_id
FROM dupes
WHERE target.exercise_id = dupes.drop_id;--> statement-breakpoint
DELETE FROM workout_exercises
WHERE id IN (
	SELECT id
	FROM (
		SELECT
			id,
			FIRST_VALUE(id) OVER (PARTITION BY name_key ORDER BY seq ASC, id ASC) AS keep_id
		FROM workout_exercises
	) ranked
	WHERE id <> keep_id
);--> statement-breakpoint
ALTER TABLE "workout_exercises" DROP CONSTRAINT "workout_exercises_seat_members_seat_fk";
--> statement-breakpoint
DROP INDEX "workout_exercises_seat_name_key_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "workout_exercises_name_key_idx" ON "workout_exercises" USING btree ("name_key");--> statement-breakpoint
ALTER TABLE "workout_exercises" DROP COLUMN "seat";
