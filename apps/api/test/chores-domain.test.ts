import test from "node:test";
import assert from "node:assert/strict";
import { DateTime } from "luxon";
import { ChoreEntity } from "../src/domains/chores/domain/entities/chore.entity";
import { TodoEntity } from "../src/domains/chores/domain/entities/todo.entity";
import { ChoresRuleViolationError } from "../src/domains/chores/domain/errors/chores.error";
import { ChoreScheduleDomainService } from "../src/domains/chores/domain/services/chore-schedule.service";
import { createUlid } from "../src/shared/ddd/ulid";

const schedule = new ChoreScheduleDomainService();

function choreInput(overrides: Record<string, unknown> = {}) {
  return {
    id: createUlid(),
    name: "Water plants",
    notes: "",
    interval: { count: 4, unit: "days" },
    firstDueOn: "2027-01-01",
    nextDueOn: "2027-01-01",
    ownerSeat: null,
    createdBySeat: 1,
    archivedAt: null,
    ...overrides,
  };
}

test("Luxon interval add, month clamp, and member-local today", () => {
  assert.equal(
    schedule.addInterval("2027-01-01", { count: 1, unit: "days" }),
    "2027-01-02",
  );
  assert.equal(
    schedule.addInterval("2027-01-01", { count: 2, unit: "weeks" }),
    "2027-01-15",
  );
  assert.equal(
    schedule.addInterval("2027-01-31", { count: 1, unit: "months" }),
    "2027-02-28",
  );
  const lateUtc = DateTime.fromISO("2027-01-02T06:30:00.000Z");
  assert.equal(schedule.localToday("America/Boise", lateUtc), "2027-01-01");
  assert.equal(schedule.localToday("UTC", lateUtc), "2027-01-02");
});

test("buckets, overdue days, and schedule labels follow the member date", () => {
  assert.equal(schedule.bucket("2026-12-30", "2027-01-01"), "overdue");
  assert.equal(schedule.bucket("2027-01-01", "2027-01-01"), "due");
  assert.equal(schedule.bucket("2027-01-08", "2027-01-01"), "upcoming");
  assert.equal(schedule.bucket("2027-01-09", "2027-01-01"), "later");
  assert.equal(schedule.overdueDays("2026-12-30", "2027-01-01"), 2);
  assert.equal(schedule.scheduleLabel({ count: 1, unit: "days" }), "Daily");
  assert.equal(
    schedule.scheduleLabel({ count: 4, unit: "days" }),
    "Every 4 days",
  );
  assert.equal(schedule.scheduleLabel({ count: 1, unit: "weeks" }), "Weekly");
  assert.equal(
    schedule.scheduleLabel({ count: 2, unit: "weeks" }),
    "Every 2 weeks",
  );
  assert.equal(schedule.scheduleLabel({ count: 1, unit: "months" }), "Monthly");
  assert.equal(
    schedule.completedOn(
      "2027-01-02T06:30:00.000Z",
      "America/Boise",
      "2027-01-01",
    ),
    true,
  );
  assert.equal(
    schedule.nextDueAfterEdit(false, "2027-01-08", "2027-01-01"),
    "2027-01-08",
  );
  assert.equal(
    schedule.nextDueAfterEdit(true, "2027-01-08", "2027-01-05"),
    "2027-01-05",
  );
});

test("complete advances from the completion date and undo restores the previous due date", () => {
  const chore = ChoreEntity.create({ revision: 1, chore: choreInput() });
  const nextDueOn = schedule.addInterval(
    "2027-01-03",
    chore.interval.snapshot(),
  );
  const completed = chore.complete(nextDueOn);
  assert.equal(completed.nextDueOn, "2027-01-07");
  const restored = completed.restoreDue(chore.nextDueOn);
  assert.equal(restored.nextDueOn, "2027-01-01");
});

test("archive blocks complete and assign", () => {
  const chore = ChoreEntity.create({
    revision: 1,
    chore: choreInput({ archivedAt: "2027-01-01T12:00:00.000-07:00" }),
  });
  assert.throws(() => chore.complete("2027-01-05"), ChoresRuleViolationError);
  assert.throws(() => chore.assign(1), ChoresRuleViolationError);

  const todo = TodoEntity.create({
    revision: 1,
    todo: {
      id: createUlid(),
      title: "Buy milk",
      notes: "",
      dueOn: null,
      category: null,
      ownerSeat: null,
      createdBySeat: 1,
      completedAt: null,
      completedBySeat: null,
      archivedAt: "2027-01-01T12:00:00.000-07:00",
    },
  });
  assert.throws(
    () => todo.complete("2027-01-01T12:00:00.000-07:00", 1),
    ChoresRuleViolationError,
  );
});
