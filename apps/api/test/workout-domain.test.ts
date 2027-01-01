import test from "node:test";
import assert from "node:assert/strict";
import { WorkoutExerciseEntity } from "../src/domains/workout/domain/entities/workout-exercise.entity";
import { WorkoutPreferencesEntity } from "../src/domains/workout/domain/entities/workout-preferences.entity";
import { WorkoutRoutineAggregate } from "../src/domains/workout/domain/aggregates/workout-routine.aggregate";
import { WorkoutSessionAggregate } from "../src/domains/workout/domain/aggregates/workout-session.aggregate";
import { WorkoutSetLogEntity } from "../src/domains/workout/domain/entities/workout-set-log.entity";
import { WorkoutCalendarDomainService } from "../src/domains/workout/domain/services/workout-calendar.service";
import { WorkoutEffortDomainService } from "../src/domains/workout/domain/services/workout-effort.service";
import { WorkoutConfigurationDomainService } from "../src/domains/workout/domain/services/workout-configuration.service";
import { WorkoutRecapDomainService } from "../src/domains/workout/domain/services/workout-recap.service";
import { WorkoutVolumeDomainService } from "../src/domains/workout/domain/services/workout-volume.service";
import { WorkoutRuleViolationError } from "../src/domains/workout/domain/errors/workout.error";
import type {
  WorkoutRoutineRecord,
  WorkoutSessionRecord,
} from "../src/domains/workout/domain/types/workout.types";

const calendar = new WorkoutCalendarDomainService();
const volume = new WorkoutVolumeDomainService();
const effort = new WorkoutEffortDomainService();
const configuration = new WorkoutConfigurationDomainService();
const recap = new WorkoutRecapDomainService();

test("week start uses Monday weeks", () => {
  assert.equal(calendar.weekStart("2026-12-29"), "2026-12-28");
});

test("volume excludes warm-up and voided sets", () => {
  assert.equal(
    volume.volume([
      {
        setKind: "warmup",
        voidedAt: null,
        reps: 8,
        load: 45,
      },
      {
        setKind: "working",
        voidedAt: null,
        reps: 5,
        load: 100,
      },
      {
        setKind: "working",
        voidedAt: "2026-12-29T10:00:00",
        reps: 5,
        load: 200,
      },
    ]),
    500,
  );
});

test("rest timer falls back from exercise to session to default", () => {
  assert.equal(
    volume.restSeconds({
      exerciseRest: 60,
      sessionRest: 75,
      defaultRest: 90,
    }),
    60,
  );
  assert.equal(
    volume.restSeconds({
      exerciseRest: null,
      sessionRest: 75,
      defaultRest: 90,
    }),
    75,
  );
  assert.equal(
    volume.restSeconds({
      exerciseRest: null,
      sessionRest: null,
      defaultRest: 90,
    }),
    90,
  );
});

test("previous completed session is the latest by date then finish time", () => {
  const earlier = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
    performedOn: "2026-12-28",
    startedAt: "2026-12-28T08:00:00.000Z",
    finalizedAt: "2026-12-28T09:00:00.000Z",
  } as unknown as WorkoutSessionRecord;
  const laterSameDay = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FA2",
    performedOn: "2026-12-29",
    startedAt: "2026-12-29T08:00:00.000Z",
    finalizedAt: "2026-12-29T09:00:00.000Z",
  } as unknown as WorkoutSessionRecord;
  const laterFinish = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FA3",
    performedOn: "2026-12-29",
    startedAt: "2026-12-29T10:00:00.000Z",
    finalizedAt: "2026-12-29T11:00:00.000Z",
  } as unknown as WorkoutSessionRecord;
  assert.equal(
    configuration.selectPreviousCompletedSession([
      earlier,
      laterSameDay,
      laterFinish,
    ])?.id,
    laterFinish.id,
  );
  assert.equal(configuration.selectPreviousCompletedSession([]), undefined);
});

test("a later session starts from the previous workout values", () => {
  const routine = {
    groups: [
      {
        kind: "straight",
        exercises: [
          {
            exerciseId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
            name: "Squat",
            plannedWarmupSets: 1,
            plannedSets: 3,
            plannedReps: 5,
            plannedHoldSeconds: null,
            plannedLoad: null,
            loadUnit: "lb",
            effortKind: "reps",
            untilFailure: false,
          },
        ],
      },
    ],
  } as unknown as WorkoutRoutineRecord;
  const previous = {
    groups: [
      {
        exercises: [
          {
            exerciseId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
            plannedWarmupSets: 2,
            plannedSets: 4,
            plannedReps: 5,
            plannedHoldSeconds: null,
            plannedLoad: 115,
            loadUnit: "lb",
          },
        ],
      },
    ],
    logs: [
      {
        exerciseId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
        setKind: "working",
        voidedAt: null,
        reps: 8,
        holdSeconds: null,
        load: 135,
        loadUnit: "lb",
      },
    ],
  } as unknown as WorkoutSessionRecord;
  assert.deepEqual(configuration.planSessionStart(routine, previous), [
    {
      kind: "straight",
      exercises: [
        {
          exerciseId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
          name: "Squat",
          plannedWarmupSets: 2,
          plannedSets: 4,
          plannedReps: 8,
          plannedHoldSeconds: null,
          plannedLoad: 135,
          loadUnit: "lb",
          effortKind: "reps",
          untilFailure: false,
        },
      ],
    },
  ]);
});

test("weekly aggregation counts program sessions and one-offs", () => {
  const weekly = recap.weekly({
    weekStart: "2026-12-28",
    weekEnd: "2027-01-03",
    sessions: [
      {
        id: "s1",
        routineName: "Full body",
        performedOn: "2026-12-28",
        status: "done",
        logs: [
          {
            setKind: "working",
            voidedAt: null,
            reps: 5,
            load: 100,
            exerciseId: "a",
          },
          {
            setKind: "warmup",
            voidedAt: null,
            reps: 8,
            load: 45,
            exerciseId: "a",
          },
        ],
      } as never,
    ],
    activities: [
      {
        id: "a1",
        name: "Row",
        performedOn: "2026-12-29",
        durationSeconds: 1200,
        metrics: { distance: 3 },
        note: null,
      } as never,
    ],
    records: [],
    priorSessions: [],
    priorActivities: [],
  });
  assert.equal(weekly.programSessionCount, 1);
  assert.equal(weekly.oneOffCount, 1);
  assert.equal(weekly.frequency, 2);
  assert.equal(weekly.programVolume, 500);
  assert.equal(weekly.oneOffDurationSeconds, 1200);
});

test("hold volume uses seconds times load and ignores warm-ups", () => {
  assert.equal(
    volume.volume([
      {
        setKind: "warmup",
        voidedAt: null,
        reps: null,
        holdSeconds: 10,
        load: 25,
      },
      {
        setKind: "working",
        voidedAt: null,
        reps: null,
        holdSeconds: 20,
        load: 25,
      },
    ]),
    500,
  );
});

test("hold and reps logs reject mixed payloads", () => {
  assert.throws(
    () => effort.assertLog("hold", { reps: 8 }),
    WorkoutRuleViolationError,
  );
  assert.throws(
    () => effort.assertLog("reps", { holdSeconds: 20 }),
    WorkoutRuleViolationError,
  );
  assert.throws(
    () => effort.assertLog("hold", { reps: 8, holdSeconds: 20 }),
    WorkoutRuleViolationError,
  );
  assert.deepEqual(effort.assertLog("hold", { holdSeconds: 20 }), {
    reps: null,
    holdSeconds: 20,
  });
  assert.deepEqual(effort.assertLog("reps", { reps: 8 }), {
    reps: 8,
    holdSeconds: null,
  });
});

const exerciseId = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const routineId = "01ARZ3NDEKTSV4RRFFQ69G5FAW";
const groupId = "01ARZ3NDEKTSV4RRFFQ69G5FAX";
const sessionId = "01ARZ3NDEKTSV4RRFFQ69G5FAY";
const logId = "01ARZ3NDEKTSV4RRFFQ69G5FAZ";

test("workout entities own seat, rest, frequency, and effort constraints", () => {
  assert.throws(
    () =>
      WorkoutPreferencesEntity.create({
        seat: 3,
        revision: 0,
        defaultRestSeconds: 90,
      }),
    WorkoutRuleViolationError,
  );
  assert.throws(
    () =>
      WorkoutPreferencesEntity.create({
        seat: 1,
        revision: 0,
        defaultRestSeconds: 10,
      }),
    WorkoutRuleViolationError,
  );
  assert.throws(
    () =>
      WorkoutExerciseEntity.create({
        revision: -1,
        exercise: {
          id: exerciseId,
          name: "Squat",
          notes: "",
          effortKind: "reps",
          defaultSets: 3,
          defaultReps: 5,
          defaultHoldSeconds: null,
          defaultLoad: null,
          loadUnit: "lb",
          restSeconds: null,
        },
      }),
    WorkoutRuleViolationError,
  );
  assert.throws(
    () =>
      WorkoutRoutineAggregate.create({
        seat: 1,
        revision: 0,
        routine: {
          id: routineId,
          name: "Lower",
          daysPerWeek: 8,
          groups: [
            {
              id: groupId,
              kind: "straight",
              sortOrder: 0,
              exercises: [
                {
                  id: exerciseId,
                  exerciseId,
                  name: "Squat",
                  sortOrder: 0,
                  plannedWarmupSets: 0,
                  plannedSets: 3,
                  plannedReps: 5,
                  plannedHoldSeconds: null,
                  plannedLoad: null,
                  loadUnit: "lb",
                  restSeconds: null,
                  effortKind: "reps",
                  untilFailure: false,
                },
              ],
            },
          ],
        },
      }),
    WorkoutRuleViolationError,
  );
  assert.throws(
    () =>
      WorkoutSetLogEntity.create({
        seat: 1,
        log: {
          id: logId,
          sessionId,
          groupId,
          exerciseId,
          setIndex: 0,
          setKind: "working",
          reps: 5,
          holdSeconds: 20,
          load: 100,
          loadUnit: "lb",
          note: "",
          loggedAt: "2026-12-29T10:00:00",
          correctsLogId: null,
          voidedAt: null,
        },
      }),
    WorkoutRuleViolationError,
  );
  assert.throws(
    () =>
      WorkoutSessionAggregate.create({
        seat: 1,
        revision: 0,
        session: {
          id: sessionId,
          routineId,
          routineName: "Lower",
          performedOn: "2026-12-29",
          status: "in_progress",
          startedAt: "2026-12-29T10:00:00",
          finalizedAt: null,
          groups: [
            {
              id: groupId,
              kind: "straight",
              sortOrder: 0,
              source: "routine",
              exercises: [
                {
                  id: exerciseId,
                  exerciseId,
                  name: "Squat",
                  sortOrder: 0,
                  plannedWarmupSets: 0,
                  plannedSets: 3,
                  plannedReps: 5,
                  plannedHoldSeconds: 20,
                  plannedLoad: null,
                  loadUnit: "lb",
                  restSeconds: null,
                  effortKind: "reps",
                  untilFailure: false,
                  source: "routine",
                },
              ],
            },
          ],
          logs: [],
        },
      }),
    WorkoutRuleViolationError,
  );
});

test("session aggregate logs and reclassifies sets", () => {
  const session = WorkoutSessionAggregate.create({
    seat: 1,
    revision: 1,
    session: {
      id: sessionId,
      routineId,
      routineName: "Lower",
      performedOn: "2026-12-29",
      status: "in_progress",
      startedAt: "2026-12-29T10:00:00",
      finalizedAt: null,
      groups: [
        {
          id: groupId,
          kind: "straight",
          sortOrder: 0,
          source: "routine",
          exercises: [
            {
              id: exerciseId,
              exerciseId,
              name: "Squat",
              sortOrder: 0,
              plannedWarmupSets: 0,
              plannedSets: 3,
              plannedReps: 5,
              plannedHoldSeconds: null,
              plannedLoad: 135,
              loadUnit: "lb",
              restSeconds: null,
              effortKind: "reps",
              untilFailure: false,
              source: "routine",
            },
          ],
        },
      ],
      logs: [],
    },
  });
  const logged = session.logSet({
    id: logId,
    groupId,
    exerciseId,
    setKind: "warmup",
    reps: 5,
    holdSeconds: null,
    load: 95,
    loadUnit: "lb",
    note: "",
    loggedAt: "2026-12-29T10:05:00",
  });
  assert.equal(logged.logs[0]?.setIndex, 0);
  const working = logged.reclassifySet(logId, "working");
  assert.equal(working.logs[0]?.setKind, "working");
  assert.equal(working.logs[0]?.setIndex, 0);
  const updated = working.updateSet(logId, {
    reps: 6,
    holdSeconds: null,
    load: 145,
    loadUnit: "lb",
  });
  assert.equal(updated.logs[0]?.reps, 6);
  assert.equal(updated.logs[0]?.load, 145);
  const skipped = session.logSet({
    id: "01ARZ3NDEKTSV4RRFFQ69G5FB0",
    groupId,
    exerciseId,
    setKind: "working",
    setIndex: 2,
    reps: 5,
    holdSeconds: null,
    load: 135,
    loadUnit: "lb",
    note: "",
    loggedAt: "2026-12-29T10:06:00",
  });
  assert.equal(skipped.logs[0]?.setIndex, 2);
  assert.equal(skipped.nextSetIndex(exerciseId, "working"), 0);
});
