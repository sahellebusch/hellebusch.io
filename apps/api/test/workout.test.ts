import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { PasswordHasher } from "@nestjs/authentication";
import { createApp } from "../src/app";
import { migrationsFolder } from "../src/db/index";
import { createUlid } from "../src/shared/ddd/ulid";
import { type TestDatabaseFixture, withTestStore } from "./helpers/fixtures";
import { withUnmigratedTestDb } from "./helpers/postgres";

async function applySqlFile(
  pool: { query: (sql: string) => Promise<unknown> },
  file: string,
) {
  const sql = readFileSync(`${migrationsFolder}/${file}`, "utf8");
  for (const statement of sql.split("--> statement-breakpoint")) {
    const trimmed = statement.trim();
    if (trimmed) await pool.query(trimmed);
  }
}

async function provision(store: TestDatabaseFixture) {
  const sean = randomUUID(),
    kelly = randomUUID();
  const hasher = new PasswordHasher();
  await store.initialize({
    sean: await hasher.hash(sean),
    kelly: await hasher.hash(kelly),
  });
  return { sean, kelly };
}

function request(url: string) {
  return async (
    action: string,
    input: object = {},
    headers: Record<string, string> = {},
  ) => {
    const res = await fetch(`${url}/api/v1/${action}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:5173",
        ...headers,
      },
      body: JSON.stringify(input),
    });
    const body = await res.json();
    return {
      body,
      status: res.status,
      headers: {
        cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "",
        "x-session-key": body.sessionKey ?? "",
      },
    };
  };
}

async function signIn(t: { after: (fn: () => unknown) => void }) {
  const store = await withTestStore(t);
  const passwords = await provision(store);
  const app = await createApp(store);
  await app.listen(0);
  t.after(() => app.close());
  const url = await app.getUrl();
  const post = request(url);
  const login = await post("identity.login", {
    username: "sean",
    password: passwords.sean,
  });
  return { post, session: login.headers, store };
}

async function confirm(
  post: ReturnType<typeof request>,
  session: Record<string, string>,
  preview: { id: string },
) {
  const decided = await post(
    "chat.decide",
    { id: preview.id, confirm: true },
    session,
  );
  assert.equal(decided.status, 200);
}

test("library uniqueness, routine save, session start, session freeze, supersets, warm-ups, records, one-offs, and weekly recap", async (t) => {
  const { post, session } = await signIn(t);

  const first = await post(
    "workout.saveExercise",
    {
      name: "Squat",
      defaultSets: 3,
      defaultReps: 5,
      defaultLoad: 135,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(first.status, 200);
  await confirm(post, session, first.body);
  const again = await post("workout.saveExercise", { name: "squat" }, session);
  await confirm(post, session, again.body);
  const library = await post("workout.listExercises", {}, session);
  assert.equal(library.body.items.length, 1);

  const bench = await post("workout.saveExercise", { name: "Bench" }, session);
  await confirm(post, session, bench.body);

  const routine = await post(
    "workout.saveRoutine",
    {
      name: "Full body",
      daysPerWeek: 3,
      groups: [
        {
          kind: "superset",
          exercises: [
            {
              name: "Squat",
              plannedWarmupSets: 1,
              plannedSets: 3,
              plannedReps: 5,
              plannedLoad: 135,
              loadUnit: "lb",
            },
            {
              name: "Bench",
              plannedWarmupSets: 1,
              plannedSets: 3,
              plannedReps: 5,
              plannedLoad: 95,
              loadUnit: "lb",
            },
          ],
        },
      ],
    },
    session,
  );
  assert.equal(routine.status, 200);
  await confirm(post, session, routine.body);
  const routines = await post("workout.listRoutines", {}, session);
  assert.equal(routines.body.items[0].groups[0].kind, "superset");
  const routineId = routines.body.items[0].id as string;
  const squatId = routines.body.items[0].groups[0].exercises[0]
    .exerciseId as string;
  const benchId = routines.body.items[0].groups[0].exercises[1]
    .exerciseId as string;

  const started = await post("workout.startSession", { routineId }, session);
  assert.equal(started.status, 200);
  assert.equal(started.body.status, "in_progress");
  assert.equal(started.body.groups[0].kind, "superset");
  const sessionId = started.body.id as string;
  const groupId = started.body.groups[0].id as string;

  const warmup = await post(
    "workout.logSet",
    {
      sessionId,
      groupId,
      exerciseId: squatId,
      setKind: "warmup",
      reps: 8,
      load: 45,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(warmup.status, 200);
  assert.equal(warmup.body.records.length, 0);

  const working = await post(
    "workout.logSet",
    {
      sessionId,
      groupId,
      exerciseId: squatId,
      setKind: "working",
      reps: 5,
      load: 140,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(working.status, 200);

  const edited = await post(
    "workout.updateSession",
    {
      id: sessionId,
      groups: [
        {
          kind: "straight",
          exercises: [
            {
              exerciseId: squatId,
              name: "Squat",
              plannedWarmupSets: 1,
              plannedSets: 4,
              plannedReps: 5,
              plannedLoad: 145,
              loadUnit: "lb",
            },
          ],
        },
        {
          kind: "straight",
          exercises: [
            {
              exerciseId: benchId,
              name: "Bench",
              plannedWarmupSets: 1,
              plannedSets: 3,
              plannedReps: 5,
              plannedLoad: 95,
              loadUnit: "lb",
            },
          ],
        },
      ],
    },
    session,
  );
  assert.equal(edited.status, 200);
  const unchanged = await post("workout.listRoutines", {}, session);
  assert.equal(unchanged.body.items[0].groups[0].kind, "superset");
  assert.equal(
    unchanged.body.items[0].revision,
    routines.body.items[0].revision,
  );

  const finished = await post(
    "workout.finalizeSession",
    { id: sessionId },
    session,
  );
  assert.equal(finished.status, 200);
  assert.equal(finished.body.recap.warmupSets, 1);
  assert.equal(finished.body.recap.workingVolume, 700);
  const frozen = await post(
    "workout.logSet",
    {
      sessionId,
      groupId: edited.body.groups[0].id,
      exerciseId: squatId,
      setKind: "working",
      reps: 5,
      load: 145,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(frozen.status, 400);

  const activity = await post(
    "workout.logActivity",
    { name: "Row", durationSeconds: 1200, metrics: { distance: 3 } },
    session,
  );
  assert.equal(activity.status, 200);
  const week = await post("workout.getWeeklyRecap", {}, session);
  assert.equal(week.status, 200);
  assert.equal(week.body.programSessionCount, 1);
  assert.equal(week.body.oneOffCount, 1);
  assert.equal(week.body.programVolume, 700);
  const afterActivity = await post("workout.listRoutines", {}, session);
  assert.equal(afterActivity.body.items.length, 1);
});

test("a first session can start without loads and learn them from logged sets", async (t) => {
  const { post, session } = await signIn(t);
  const routine = await post(
    "workout.saveRoutine",
    {
      name: "Full body",
      daysPerWeek: 3,
      groups: [
        {
          kind: "straight",
          exercises: [
            {
              name: "Squat",
              plannedWarmupSets: 1,
              plannedSets: 3,
              plannedReps: 5,
            },
          ],
        },
      ],
    },
    session,
  );
  assert.equal(routine.status, 200);
  await confirm(post, session, routine.body);
  const routines = await post("workout.listRoutines", {}, session);
  assert.equal(routines.body.items[0].groups[0].exercises[0].plannedLoad, null);
  const started = await post(
    "workout.startSession",
    { routineId: routines.body.items[0].id },
    session,
  );
  assert.equal(started.status, 200);
  assert.equal(started.body.groups[0].exercises[0].plannedLoad, null);
  const logged = await post(
    "workout.logSet",
    {
      sessionId: started.body.id,
      groupId: started.body.groups[0].id,
      exerciseId: started.body.groups[0].exercises[0].exerciseId,
      setKind: "working",
      reps: 5,
      load: 115,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(logged.status, 200);
  const finished = await post(
    "workout.finalizeSession",
    { id: started.body.id },
    session,
  );
  assert.equal(finished.status, 200);
  assert.equal(typeof finished.body.preview.id, "string");
  await confirm(post, session, finished.body.preview);
  const learned = await post("workout.listRoutines", {}, session);
  assert.equal(learned.body.items[0].groups[0].exercises[0].plannedLoad, 115);
  const again = await post(
    "workout.startSession",
    { routineId: routines.body.items[0].id },
    session,
  );
  assert.equal(again.status, 400);
  assert.match(again.body.message, /already trained today/);
});

test("a later day starts the same routine from the previous workout values", async (t) => {
  const { post, session, store } = await signIn(t);
  const routine = await post(
    "workout.saveRoutine",
    {
      name: "Full body",
      daysPerWeek: 3,
      groups: [
        {
          kind: "straight",
          exercises: [
            {
              name: "Squat",
              plannedWarmupSets: 0,
              plannedSets: 3,
              plannedReps: 5,
            },
          ],
        },
      ],
    },
    session,
  );
  assert.equal(routine.status, 200);
  await confirm(post, session, routine.body);
  const routines = await post("workout.listRoutines", {}, session);
  const routineId = routines.body.items[0].id as string;
  const before = await post("workout.getToday", {}, session);
  assert.equal(before.status, 200);
  const started = await post("workout.startSession", { routineId }, session);
  assert.equal(started.status, 200);
  const logged = await post(
    "workout.logSet",
    {
      sessionId: started.body.id,
      groupId: started.body.groups[0].id,
      exerciseId: started.body.groups[0].exercises[0].exerciseId,
      setKind: "working",
      reps: 8,
      load: 135,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(logged.status, 200);
  const finished = await post(
    "workout.finalizeSession",
    { id: started.body.id },
    session,
  );
  assert.equal(finished.status, 200);
  if (finished.body.preview?.id) {
    await confirm(post, session, finished.body.preview);
  }
  const [year, month, day] = String(before.body.date).split("-").map(Number);
  const prior = new Date(Date.UTC(year, month - 1, day - 1))
    .toISOString()
    .slice(0, 10);
  await store.connection.pool.query(
    "update workout_sessions set performed_on = $1 where id = $2",
    [prior, started.body.id],
  );
  const again = await post("workout.startSession", { routineId }, session);
  assert.equal(again.status, 200);
  assert.equal(again.body.status, "in_progress");
  assert.equal(again.body.groups[0].exercises[0].plannedReps, 8);
  assert.equal(again.body.groups[0].exercises[0].plannedLoad, 135);
});

test("hold and until-failure sets log actual seconds or reps and reject mixed payloads", async (t) => {
  const { post, session } = await signIn(t);
  const pinch = await post(
    "workout.saveExercise",
    {
      name: "Pinch",
      effortKind: "hold",
      defaultHoldSeconds: 20,
      defaultLoad: 25,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(pinch.status, 200);
  await confirm(post, session, pinch.body);

  const hang = await post(
    "workout.saveExercise",
    { name: "Dead hang", effortKind: "hold", defaultHoldSeconds: 30 },
    session,
  );
  await confirm(post, session, hang.body);

  const routine = await post(
    "workout.saveRoutine",
    {
      name: "Grip",
      daysPerWeek: 2,
      groups: [
        {
          kind: "straight",
          exercises: [
            {
              name: "Pinch",
              plannedWarmupSets: 0,
              plannedSets: 3,
              plannedHoldSeconds: 20,
              plannedLoad: 25,
              loadUnit: "lb",
            },
          ],
        },
        {
          kind: "straight",
          exercises: [
            {
              name: "Dead hang",
              plannedWarmupSets: 0,
              plannedSets: 2,
              untilFailure: true,
              loadUnit: "lb",
            },
          ],
        },
      ],
    },
    session,
  );
  assert.equal(routine.status, 200);
  await confirm(post, session, routine.body);
  const routines = await post("workout.listRoutines", {}, session);
  const pinchPlan = routines.body.items[0].groups[0].exercises[0];
  const hangPlan = routines.body.items[0].groups[1].exercises[0];
  assert.equal(pinchPlan.effortKind, "hold");
  assert.equal(pinchPlan.plannedHoldSeconds, 20);
  assert.equal(pinchPlan.plannedReps, null);
  assert.equal(hangPlan.untilFailure, true);
  assert.equal(hangPlan.plannedHoldSeconds, null);

  const started = await post(
    "workout.startSession",
    { routineId: routines.body.items[0].id },
    session,
  );
  assert.equal(started.status, 200);
  const sessionId = started.body.id as string;
  const pinchGroup = started.body.groups[0].id as string;
  const hangGroup = started.body.groups[1].id as string;
  const pinchId = started.body.groups[0].exercises[0].exerciseId as string;
  const hangId = started.body.groups[1].exercises[0].exerciseId as string;

  const mixed = await post(
    "workout.logSet",
    {
      sessionId,
      groupId: pinchGroup,
      exerciseId: pinchId,
      setKind: "working",
      reps: 8,
      holdSeconds: 20,
      load: 25,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(mixed.status, 400);

  const repsOnHold = await post(
    "workout.logSet",
    {
      sessionId,
      groupId: pinchGroup,
      exerciseId: pinchId,
      setKind: "working",
      reps: 8,
      load: 25,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(repsOnHold.status, 400);

  const held = await post(
    "workout.logSet",
    {
      sessionId,
      groupId: pinchGroup,
      exerciseId: pinchId,
      setKind: "working",
      holdSeconds: 20,
      load: 25,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(held.status, 200);
  assert.equal(held.body.session.logs[0].holdSeconds, 20);
  assert.equal(held.body.session.logs[0].reps, null);

  const failed = await post(
    "workout.logSet",
    {
      sessionId,
      groupId: hangGroup,
      exerciseId: hangId,
      setKind: "working",
      holdSeconds: 42,
      load: 0,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(failed.status, 200);
  assert.equal(failed.body.session.logs.at(-1).holdSeconds, 42);

  const finished = await post(
    "workout.finalizeSession",
    { id: sessionId },
    session,
  );
  assert.equal(finished.status, 200);
  assert.equal(finished.body.recap.workingVolume, 500);
});

test("exercise library is shared and household calendar hides the other member recap", async (t) => {
  const store = await withTestStore(t);
  const passwords = await provision(store);
  const app = await createApp(store);
  await app.listen(0);
  t.after(() => app.close());
  const post = request(await app.getUrl());
  const seanLogin = await post("identity.login", {
    username: "sean",
    password: passwords.sean,
  });
  const kellyLogin = await post("identity.login", {
    username: "kelly",
    password: passwords.kelly,
  });
  const sean = seanLogin.headers;
  const kelly = kellyLogin.headers;

  const saved = await post("workout.saveExercise", { name: "Squat" }, sean);
  assert.equal(saved.status, 200);
  await confirm(post, sean, saved.body);
  const kellyLibrary = await post("workout.listExercises", {}, kelly);
  assert.equal(kellyLibrary.status, 200);
  assert.equal(kellyLibrary.body.items.length, 1);
  assert.equal(kellyLibrary.body.items[0].name, "Squat");

  const kellySave = await post(
    "workout.saveExercise",
    { name: "squat", defaultReps: 5 },
    kelly,
  );
  await confirm(post, kelly, kellySave.body);
  const seanLibrary = await post("workout.listExercises", {}, sean);
  assert.equal(seanLibrary.body.items.length, 1);
  assert.equal(seanLibrary.body.items[0].defaultReps, 5);

  const seanRoutine = await post(
    "workout.saveRoutine",
    {
      name: "Sean lower",
      daysPerWeek: 2,
      groups: [
        {
          kind: "straight",
          exercises: [
            {
              name: "Squat",
              plannedWarmupSets: 0,
              plannedSets: 3,
              plannedReps: 5,
              plannedLoad: 135,
              loadUnit: "lb",
            },
          ],
        },
      ],
    },
    sean,
  );
  await confirm(post, sean, seanRoutine.body);
  const kellyRoutine = await post(
    "workout.saveRoutine",
    {
      name: "Kelly lower",
      daysPerWeek: 2,
      groups: [
        {
          kind: "straight",
          exercises: [
            {
              name: "Squat",
              plannedWarmupSets: 0,
              plannedSets: 3,
              plannedReps: 5,
              plannedLoad: 95,
              loadUnit: "lb",
            },
          ],
        },
      ],
    },
    kelly,
  );
  await confirm(post, kelly, kellyRoutine.body);
  const seanRoutines = await post("workout.listRoutines", {}, sean);
  const kellyRoutines = await post("workout.listRoutines", {}, kelly);
  assert.equal(seanRoutines.body.items.length, 1);
  assert.equal(kellyRoutines.body.items.length, 1);
  assert.equal(seanRoutines.body.items[0].name, "Sean lower");
  assert.equal(
    seanRoutines.body.items[0].groups[0].exercises[0].exerciseId,
    kellyRoutines.body.items[0].groups[0].exercises[0].exerciseId,
  );

  const seanStarted = await post(
    "workout.startSession",
    { routineId: seanRoutines.body.items[0].id },
    sean,
  );
  await post(
    "workout.logSet",
    {
      sessionId: seanStarted.body.id,
      groupId: seanStarted.body.groups[0].id,
      exerciseId: seanStarted.body.groups[0].exercises[0].exerciseId,
      setKind: "working",
      reps: 5,
      load: 135,
      loadUnit: "lb",
    },
    sean,
  );
  await post("workout.finalizeSession", { id: seanStarted.body.id }, sean);

  const kellyStarted = await post(
    "workout.startSession",
    { routineId: kellyRoutines.body.items[0].id },
    kelly,
  );
  await post(
    "workout.logSet",
    {
      sessionId: kellyStarted.body.id,
      groupId: kellyStarted.body.groups[0].id,
      exerciseId: kellyStarted.body.groups[0].exercises[0].exerciseId,
      setKind: "working",
      reps: 5,
      load: 95,
      loadUnit: "lb",
    },
    kelly,
  );
  await post("workout.finalizeSession", { id: kellyStarted.body.id }, kelly);

  const today = await post("workout.getToday", {}, sean);
  const calendar = await post(
    "workout.listHouseholdCalendar",
    { from: today.body.date, to: today.body.date },
    sean,
  );
  assert.equal(calendar.status, 200);
  assert.equal(calendar.body.entries.length, 2);
  const seanEntry = calendar.body.entries.find(
    (entry: { seat: number }) => entry.seat === 1,
  );
  const kellyEntry = calendar.body.entries.find(
    (entry: { seat: number }) => entry.seat === 2,
  );
  assert.equal(seanEntry.sessionId, seanStarted.body.id);
  assert.equal(kellyEntry.sessionId, null);
  assert.equal(kellyEntry.title, "Kelly lower");

  const stolen = await post(
    "workout.getSessionRecap",
    { id: kellyStarted.body.id },
    sean,
  );
  assert.equal(stolen.status, 404);
});

test("logged sets can be corrected and persist effort and load", async (t) => {
  const { post, session } = await signIn(t);
  const exercise = await post(
    "workout.saveExercise",
    {
      name: "Squat",
      defaultSets: 3,
      defaultReps: 5,
      defaultLoad: 135,
      loadUnit: "lb",
    },
    session,
  );
  await confirm(post, session, exercise.body);
  const routine = await post(
    "workout.saveRoutine",
    {
      name: "Lower",
      daysPerWeek: 2,
      groups: [
        {
          kind: "straight",
          exercises: [
            {
              name: "Squat",
              plannedWarmupSets: 0,
              plannedSets: 3,
              plannedReps: 5,
              plannedLoad: 135,
              loadUnit: "lb",
            },
          ],
        },
      ],
    },
    session,
  );
  await confirm(post, session, routine.body);
  const routines = await post("workout.listRoutines", {}, session);
  const started = await post(
    "workout.startSession",
    { routineId: routines.body.items[0].id },
    session,
  );
  const sessionId = started.body.id as string;
  const groupId = started.body.groups[0].id as string;
  const exerciseId = started.body.groups[0].exercises[0].exerciseId as string;
  const logged = await post(
    "workout.logSet",
    {
      sessionId,
      groupId,
      exerciseId,
      setKind: "working",
      setIndex: 2,
      reps: 5,
      load: 135,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(logged.status, 200);
  assert.equal(logged.body.session.logs[0].setIndex, 2);
  const logId = logged.body.session.logs[0].id as string;
  const extra = await post(
    "workout.updateSet",
    {
      logId,
      reps: 6,
      load: 145,
      loadUnit: "lb",
      extra: true,
    },
    session,
  );
  assert.equal(extra.status, 400);
  const anonymous = await post("workout.updateSet", {
    logId,
    reps: 6,
    load: 145,
    loadUnit: "lb",
  });
  assert.equal(anonymous.status, 401);
  const updated = await post(
    "workout.updateSet",
    { logId, reps: 6, load: 145, loadUnit: "lb" },
    session,
  );
  assert.equal(updated.status, 200);
  assert.equal(updated.body.session.logs[0].reps, 6);
  assert.equal(updated.body.session.logs[0].load, 145);
  const reloaded = await post("workout.getSession", { id: sessionId }, session);
  assert.equal(reloaded.body.logs[0].reps, 6);
  assert.equal(reloaded.body.logs[0].load, 145);
  const missing = await post(
    "workout.updateSet",
    {
      logId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
      reps: 6,
      load: 145,
      loadUnit: "lb",
    },
    session,
  );
  assert.equal(missing.status, 404);
});

test("sharing the exercise library merges duplicate household names", async (t) => {
  const { openPool } = await withUnmigratedTestDb(t);
  const pool = openPool();
  const files = readdirSync(migrationsFolder)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files.filter((name) => name < "0005_")) {
    await applySqlFile(pool, file);
  }

  const seanExercise = createUlid();
  const kellyExercise = createUlid();
  const seanRoutine = createUlid();
  const kellyRoutine = createUlid();
  const seanGroup = createUlid();
  const kellyGroup = createUlid();
  await pool.query(
    "INSERT INTO members (seat, password) VALUES (1, 'sean'), (2, 'kelly')",
  );
  await pool.query(
    `INSERT INTO workout_exercises (id, seat, name, name_key, effort_kind, revision)
     VALUES ($1, 1, 'Squat', 'squat', 'reps', 1), ($2, 2, 'Squat', 'squat', 'reps', 1)`,
    [seanExercise, kellyExercise],
  );
  await pool.query(
    `INSERT INTO workout_routines (id, seat, name, name_key, days_per_week, revision)
     VALUES ($1, 1, 'Sean lower', 'sean lower', 2, 1), ($2, 2, 'Kelly lower', 'kelly lower', 2, 1)`,
    [seanRoutine, kellyRoutine],
  );
  await pool.query(
    `INSERT INTO workout_routine_groups (id, seat, routine_id, sort_order, kind, revision)
     VALUES ($1, 1, $2, 0, 'straight', 1), ($3, 2, $4, 0, 'straight', 1)`,
    [seanGroup, seanRoutine, kellyGroup, kellyRoutine],
  );
  await pool.query(
    `INSERT INTO workout_routine_exercises
      (id, seat, routine_id, group_id, exercise_id, sort_order, planned_sets, planned_reps, load_unit, revision)
     VALUES ($1, 1, $2, $3, $4, 0, 3, 5, 'lb', 1), ($5, 2, $6, $7, $8, 0, 3, 5, 'lb', 1)`,
    [
      createUlid(),
      seanRoutine,
      seanGroup,
      seanExercise,
      createUlid(),
      kellyRoutine,
      kellyGroup,
      kellyExercise,
    ],
  );

  await applySqlFile(pool, "0005_share_workout_exercise_library.sql");

  const library = await pool.query(
    "SELECT id, name_key FROM workout_exercises ORDER BY name_key",
  );
  assert.equal(library.rows.length, 1);
  assert.equal(library.rows[0].name_key, "squat");
  const kept = library.rows[0].id as string;
  const links = await pool.query(
    "SELECT seat, exercise_id FROM workout_routine_exercises ORDER BY seat",
  );
  assert.deepEqual(
    links.rows.map((row: { seat: number; exercise_id: string }) => [
      row.seat,
      row.exercise_id,
    ]),
    [
      [1, kept],
      [2, kept],
    ],
  );
  const columns = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'workout_exercises' AND column_name = 'seat'`,
  );
  assert.equal(columns.rows.length, 0);
});
