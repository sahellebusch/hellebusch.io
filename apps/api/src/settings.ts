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
} from "@house/contract";
import type { Session } from "./domains/identity/domain/entities/session.entity";
import { localStamp } from "./calendar";
import { recordSettingsHistory } from "./regimen";
import { Store } from "./store";

export const toolMetadata = Symbol("household.chat");
export type ToolInfo = { operation: Operation; description: string };
function ChatTool(operation: Operation, description: string) {
  return SetMetadata(toolMetadata, {
    operation,
    description,
  } satisfies ToolInfo);
}
type Snapshot = Awaited<ReturnType<Store["read"]>>;
const bad = (message: string) => new ORPCError("BAD_REQUEST", { message });

@Injectable()
export class SettingsService {
  constructor(@Inject(Store) private store: Store) {}

  @ChatTool(
    "getSettings",
    "Read my current schedules, reminder rules and preferences.",
  )
  async getSettings(session: Session) {
    return (await this.store.read(session.seat)).data;
  }

  @ChatTool(
    "updatePreferences",
    "Preview changes to my display name, IANA time zone or 12h/24h clock. Omit unchanged fields.",
  )
  async updatePreferences(session: Session, input: Input<"updatePreferences">) {
    const snapshot = await this.store.read(session.seat);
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
  async updateReminders(session: Session, input: Input<"updateReminders">) {
    const snapshot = await this.store.read(session.seat);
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
  async saveCycle(session: Session, input: Input<"saveCycle">) {
    const snapshot = await this.store.read(session.seat);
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
    if (
      next.item &&
      !snapshot.data.items.some(
        (item) => item.name.toLowerCase() === next.item!.toLowerCase(),
      )
    )
      throw bad("Save that peptide item first, then attach it to the cycle.");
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
  async endCycle(session: Session, input: Input<"endCycle">) {
    const snapshot = await this.store.read(session.seat);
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

  @ChatTool(
    "saveItem",
    "Preview a named peptide item with the default amount and unit the member entered. No dose advice.",
  )
  async saveItem(session: Session, input: Input<"saveItem">) {
    const snapshot = await this.store.read(session.seat);
    const items = snapshot.data.items;
    const index = items.findIndex(
      (item) => item.name.toLowerCase() === input.name.toLowerCase(),
    );
    const old = index < 0 ? undefined : items[index];
    const next = {
      id: old?.id ?? randomUUID(),
      kind: "peptide" as const,
      name: old?.name ?? input.name,
      defaultAmount: input.defaultAmount,
      unit: input.unit,
      notes: input.notes ?? old?.notes ?? "",
    };
    if (old) items[index] = next;
    else items.push(next);
    const format = (item: typeof next) =>
      `${item.defaultAmount} ${item.unit}${item.notes ? ` · ${item.notes}` : ""}`;
    return this.stage(
      session,
      snapshot,
      old ? "Update peptide" : "Add peptide",
      [
        {
          label: next.name,
          before: old ? format(old) : "Not saved",
          after: format(next),
        },
      ],
    );
  }

  @ChatTool(
    "saveMix",
    "Preview a reconstituted vial for a saved peptide: vial mg, diluent ml, optional beyond-use date the member entered. Arithmetic only.",
  )
  async saveMix(session: Session, input: Input<"saveMix">) {
    const snapshot = await this.store.read(session.seat);
    const item = snapshot.data.items.find(
      (row) => row.name.toLowerCase() === input.item.toLowerCase(),
    );
    if (!item) throw bad("Save that peptide item first, then save a mix.");
    const next = {
      id: randomUUID(),
      itemId: item.id,
      vialMg: input.vialMg,
      diluentMl: input.diluentMl,
      mixedAt: localStamp(snapshot.data.preferences.timeZone),
      beyondUseOn: input.beyondUseOn ?? null,
      depletedAt: null,
    };
    snapshot.data.mixes.push(next);
    return this.stage(session, snapshot, "Save mix", [
      {
        label: item.name,
        before: "No new mix",
        after: `${next.vialMg} mg in ${next.diluentMl} ml${
          next.beyondUseOn ? ` · beyond-use ${next.beyondUseOn}` : ""
        }`,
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
  async decide(session: Session, id: string, confirm: boolean) {
    const draft = session.pending;
    if (!draft || draft.id !== id || draft.expires <= Date.now())
      throw new ORPCError("CONFLICT", {
        message: "Preview expired or replaced. Ask again to review it.",
      });
    delete session.pending;
    if (confirm) {
      const before = (await this.store.read(session.seat)).data;
      recordSettingsHistory(
        before,
        draft.data,
        draft.data.preferences.timeZone,
      );
      await this.store.commit(session.seat, draft.revision, draft.data);
    }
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
