import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PasswordHasher } from "@nestjs/authentication";
import { createApp } from "../src/app";
import { type TestDatabaseFixture, withTestStore } from "./helpers/fixtures";
import { MockWorkoutSuggestionAdapter } from "./helpers/workout-suggestion";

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

async function signIn(
  t: { after: (fn: () => unknown) => void },
  suggestions = new MockWorkoutSuggestionAdapter(),
) {
  const store = await withTestStore(t);
  const passwords = await provision(store);
  const app = await createApp(store, undefined, suggestions);
  await app.listen(0);
  t.after(() => app.close());
  const url = await app.getUrl();
  const post = request(url);
  const login = await post("identity.login", {
    username: "sean",
    password: passwords.sean,
  });
  return { post, session: login.headers, suggestions, store };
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

test("library uniqueness, routine save, suggestion accept, session freeze, supersets, warm-ups, records, one-offs, and weekly recap", async (t) => {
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

  const suggestion = await post(
    "workout.suggestProgression",
    { routineId },
    session,
  );
  assert.equal(suggestion.status, 200);
  assert.equal(suggestion.body.status, "pending");

  const started = await post(
    "workout.acceptSuggestion",
    { id: suggestion.body.id },
    session,
  );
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

test("failed suggestions do not start a session", async (t) => {
  const suggestions = new MockWorkoutSuggestionAdapter();
  suggestions.configured = false;
  const { post, session } = await signIn(t, suggestions);
  const exercise = await post(
    "workout.saveExercise",
    { name: "Squat" },
    session,
  );
  await confirm(post, session, exercise.body);
  const routine = await post(
    "workout.saveRoutine",
    {
      name: "Full body",
      daysPerWeek: 1,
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
  const suggestion = await post(
    "workout.suggestProgression",
    { routineId: routines.body.items[0].id },
    session,
  );
  assert.equal(suggestion.status, 500);
  const today = await post("workout.getToday", {}, session);
  assert.equal(
    today.body.sessions.filter(
      (row: { status: string }) => row.status === "in_progress",
    ).length,
    0,
  );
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
  assert.match(again.body.message, /Review volume suggestions/);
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
