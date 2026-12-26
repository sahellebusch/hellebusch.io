import { randomUUID } from "node:crypto";
import { Inject, Injectable, SetMetadata } from "@nestjs/common";
import { ORPCError } from "@orpc/nest";
import {
  describe,
  reminderLabels,
  settings,
  type Cycle,
  type Input,
  type Operation,
  type Preview,
  type Settings,
} from "@house/contract";
import type { Session } from "./access";
import { Store } from "./store";

export const toolMetadata = Symbol("household.chat");
export type ToolInfo = { operation: Operation; description: string };
function ChatTool(operation: Operation, description: string) {
  return SetMetadata(toolMetadata, {
    operation,
    description,
  } satisfies ToolInfo);
}
type Snapshot = ReturnType<Store["read"]>;
const bad = (message: string) => new ORPCError("BAD_REQUEST", { message });

@Injectable()
export class SettingsService {
  constructor(@Inject(Store) private store: Store) {}

  @ChatTool(
    "getSettings",
    "Read my current schedules, reminder rules and preferences.",
  )
  getSettings(session: Session) {
    return this.store.read(session.seat).data;
  }

  @ChatTool(
    "updatePreferences",
    "Preview changes to my display name, IANA time zone or 12h/24h clock. Omit unchanged fields.",
  )
  updatePreferences(session: Session, input: Input<"updatePreferences">) {
    const snapshot = this.store.read(session.seat);
    const changes = updateFields(snapshot.data.preferences, input, {
      displayName: "Display name",
      timeZone: "Time zone",
      clock: "Clock",
    });
    return this.stage(session, snapshot, "Personal preferences", changes);
  }

  @ChatTool(
    "updateReminders",
    "Preview toggles for my reminder rules. Omit unchanged rules. No push delivery.",
  )
  updateReminders(session: Session, input: Input<"updateReminders">) {
    const snapshot = this.store.read(session.seat);
    const changes = updateFields(
      snapshot.data.reminders,
      input,
      reminderLabels,
    );
    return this.stage(session, snapshot, "Reminder settings", changes);
  }

  @ChatTool(
    "saveCycle",
    "Preview my named schedule. New schedules require explicit local times (HH:mm); default daily starting today. Set pattern, dates or repeating on/off days only as requested. Null clears window or end.",
  )
  saveCycle(session: Session, input: Input<"saveCycle">) {
    const snapshot = this.store.read(session.seat);
    const { cycles, preferences } = snapshot.data;
    const index = findCycle(cycles, input.name);
    const old = index < 0 ? undefined : cycles[index];
    if (!old && !input.times)
      throw bad(
        "I need a time for a new schedule. Try “Schedule Morning daily at 8 am”.",
      );
    const today = new Intl.DateTimeFormat("sv-SE", {
      timeZone: preferences.timeZone,
    }).format(new Date());
    const next: Cycle = {
      start: today,
      end: null,
      window: null,
      pattern: "daily",
      times: [],
      ...old,
      ...input,
      name: old?.name ?? input.name,
    };
    if (old) cycles[index] = next;
    else cycles.push(next);
    const format = (c: Cycle) => describe(c, preferences.clock).join(" · ");
    return this.stage(
      session,
      snapshot,
      old ? "Update schedule" : "Create schedule",
      [
        {
          label: `${next.name} · ${preferences.timeZone}`,
          before: old ? format(old) : "Not scheduled",
          after: format(next),
        },
      ],
    );
  }

  @ChatTool(
    "endCycle",
    "Preview removal of my named schedule and its repeating cycle.",
  )
  endCycle(session: Session, input: Input<"endCycle">) {
    const snapshot = this.store.read(session.seat);
    const { cycles, preferences } = snapshot.data;
    const index = findCycle(cycles, input.name);
    if (index < 0)
      throw bad("I couldn’t find that schedule. Try “Show my schedules”.");
    const [old] = cycles.splice(index, 1);
    return this.stage(session, snapshot, "End schedule", [
      {
        label: old.name,
        before: describe(old, preferences.clock).join(" · "),
        after: "Removed",
      },
    ]);
  }

  private stage(
    session: Session,
    snapshot: Snapshot,
    title: string,
    fields: Preview["changes"],
  ): Preview {
    const data = settings.safeParse(snapshot.data);
    if (!data.success)
      throw bad(
        "Check the dates, times and schedule limit (32). Nothing changed.",
      );
    const changes = fields.filter((f) => f.before !== f.after);
    if (!changes.length)
      throw bad("That matches your current settings. Nothing changed.");
    const id = randomUUID();
    session.pending = {
      id,
      data: data.data,
      revision: snapshot.revision,
      expires: Date.now() + 5 * 60_000,
    };
    return { id, title, changes };
  }

  // Deliberately not a tool. No model-supplied patch can enter this path.
  decide(session: Session, id: string, confirm: boolean) {
    const draft = session.pending;
    if (!draft || draft.id !== id || draft.expires <= Date.now())
      throw new ORPCError("CONFLICT", {
        message: "Preview expired or replaced. Ask again to review it.",
      });
    delete session.pending;
    if (confirm) this.store.commit(session.seat, draft.revision, draft.data);
    return this.getSettings(session);
  }
}

function findCycle(cycles: Cycle[], name: string) {
  return cycles.findIndex((c) => c.name.toLowerCase() === name.toLowerCase());
}
function updateFields<T extends Record<string, string | boolean>>(
  current: T,
  patch: Partial<T>,
  labels: Record<keyof T, string>,
) {
  const format = (value: string | boolean) =>
    typeof value === "boolean" ? (value ? "On" : "Off") : value;
  const changes = Object.keys(patch).map((key) => ({
    label: labels[key],
    before: format(current[key]),
    after: format(patch[key]!),
  }));
  Object.assign(current, patch);
  return changes;
}
