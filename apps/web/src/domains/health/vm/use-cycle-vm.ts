import { useCallback, useMemo, useState } from "react";
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createUlid,
  describe,
  peptideUnits,
  supplementUnits,
  type Cycle,
  type DoseUnit,
  type Item,
  type Preview,
  type RegimenKind,
  type RegimenUnit,
  type weekdays,
} from "@house/contract";
import { repository } from "../../../model";
import { healthKeys } from "../model";
import {
  formatPullInstruction,
  isPeptideDoseUnit,
  mixLabel,
  pickActiveMix,
  syringeUnitsForDose,
} from "../syringe-units";

export type ManageDialogMode =
  | "addItem"
  | "editItem"
  | "addCycle"
  | "editCycle"
  | "endCycle"
  | "saveMix"
  | null;

export type CycleScheduleMode = "continuous" | "window";
export type CyclePeriodicity = "daily" | "every" | "days";
export type CycleWeekday = (typeof weekdays)[number];

export type CyclePhaseStatus = "on" | "off" | "ending" | "upcoming" | "ended";

export interface ManagedCycleRow {
  cycle: Cycle;
  name: string;
  itemName?: string;
  lines: string[];
  phaseLabel: string;
  phaseTone: "default" | "secondary" | "outline";
  phaseDetail?: string;
  mixLine?: string;
  pullLine?: string;
}

export interface PeptideDrawSummary {
  mixLine: string;
  pullLine: string;
}

export interface ManageNotice {
  message: string;
  createdItemName?: string;
}

function formatPhase(
  cycle: Cycle,
  todayEntry?: {
    status: CyclePhaseStatus;
    daysRemaining: number | null;
  },
): Pick<ManagedCycleRow, "phaseLabel" | "phaseTone" | "phaseDetail"> {
  if (!todayEntry) {
    return {
      phaseLabel: cycle.window ? "Scheduled" : "Continuous",
      phaseTone: "secondary",
    };
  }
  const dayInWindow =
    cycle.window && todayEntry.daysRemaining != null
      ? cycle.window.on - todayEntry.daysRemaining + 1
      : null;

  switch (todayEntry.status) {
    case "on":
      return {
        phaseLabel: "Active",
        phaseTone: "default",
        phaseDetail:
          cycle.window && dayInWindow != null
            ? `Day ${dayInWindow} of ${cycle.window.on}`
            : "Continuous",
      };
    case "ending":
      return {
        phaseLabel: "Final day on",
        phaseTone: "secondary",
        phaseDetail:
          cycle.window && dayInWindow != null
            ? `Day ${dayInWindow} of ${cycle.window.on}`
            : undefined,
      };
    case "off":
      return {
        phaseLabel: "Off window",
        phaseTone: "outline",
        phaseDetail: cycle.window
          ? `${cycle.window.on}d on / ${cycle.window.off}d off`
          : undefined,
      };
    case "upcoming":
      return {
        phaseLabel: "Upcoming",
        phaseTone: "outline",
        phaseDetail: `Starts ${cycle.start}`,
      };
    case "ended":
      return {
        phaseLabel: "Ended",
        phaseTone: "outline",
      };
  }
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (
    err instanceof ORPCError &&
    typeof err.message === "string" &&
    err.message.trim()
  ) {
    return err.message;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

export function useCycleVm(sessionKey: string, kind: RegimenKind = "peptide") {
  const isPeptide = kind === "peptide";
  const noun = isPeptide ? "peptide" : "supplement";
  const repo = useMemo(() => repository(sessionKey), [sessionKey]);
  const cache = useQueryClient();

  const settings = useQuery({
    queryKey: ["settings", sessionKey],
    queryFn: () => repo.getSettings({}),
  });
  const itemsQuery = useQuery({
    queryKey: healthKeys.items(kind, sessionKey),
    queryFn: () => repo.listItems({ kind }),
  });
  const cyclesQuery = useQuery({
    queryKey: healthKeys.cycles(kind, sessionKey),
    queryFn: () => repo.listCycles({ kind }),
  });
  const todayQuery = useQuery({
    queryKey: healthKeys.today(kind, sessionKey),
    queryFn: () => repo.getToday({ kind }),
  });
  const mixesQuery = useQuery({
    queryKey: healthKeys.mixes(sessionKey),
    queryFn: () => repo.listMixes({ kind: "peptide" }),
    enabled: isPeptide,
  });

  const units: readonly RegimenUnit[] = isPeptide
    ? peptideUnits
    : supplementUnits;
  const defaultUnit: RegimenUnit = isPeptide ? "mcg" : "capsule";

  const [dialogMode, setDialogMode] = useState<ManageDialogMode>(null);
  const [preview, setPreview] = useState<Preview>();
  const [dialogError, setDialogError] = useState("");
  const [notice, setNotice] = useState<ManageNotice | null>(null);
  const [recentItem, setRecentItem] = useState<{
    name: string;
    defaultAmount: number;
    unit: RegimenUnit;
  } | null>(null);

  // Item form fields (no sample values)
  const [itemName, setItemName] = useState("");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<RegimenUnit>(defaultUnit);
  const [notes, setNotes] = useState("");

  // Cycle form fields (no sample values)
  const [editingCycle, setEditingCycle] = useState<Cycle | null>(null);
  const [endingCycleName, setEndingCycleName] = useState("");
  const [selectedItem, setSelectedItemState] = useState("");
  const [cycleName, setCycleName] = useState("");
  const [times, setTimes] = useState<Array<{ id: string; value: string }>>([
    { id: createUlid(), value: "" },
  ]);
  const [scheduleMode, setScheduleMode] = useState<CycleScheduleMode>(
    isPeptide ? "window" : "continuous",
  );
  const [periodicity, setPeriodicity] = useState<CyclePeriodicity | "">(
    isPeptide ? "" : "daily",
  );
  const [everyDays, setEveryDays] = useState("");
  const [selectedDays, setSelectedDays] = useState<CycleWeekday[]>([]);
  const [onDays, setOnDays] = useState("");
  const [offDays, setOffDays] = useState("");
  const [doseAmount, setDoseAmount] = useState("");
  const [doseUnit, setDoseUnit] = useState<RegimenUnit>(defaultUnit);
  const [doseCustomized, setDoseCustomized] = useState(false);

  const [mixItem, setMixItem] = useState("");
  const [vialMg, setVialMg] = useState("");
  const [diluentMl, setDiluentMl] = useState("");
  const [beyondUseOn, setBeyondUseOn] = useState("");

  const items = useMemo(() => {
    const serverItems = itemsQuery.data?.items ?? [];
    if (
      recentItem &&
      !serverItems.some(
        (entry) => entry.name.toLowerCase() === recentItem.name.toLowerCase(),
      )
    ) {
      const optimisticItem: Item =
        kind === "peptide"
          ? {
              id: createUlid(),
              kind: "peptide",
              name: recentItem.name,
              defaultAmount: recentItem.defaultAmount,
              unit: recentItem.unit as DoseUnit,
              notes: "",
            }
          : {
              id: createUlid(),
              kind: "supplement",
              name: recentItem.name,
              defaultAmount: recentItem.defaultAmount,
              unit: recentItem.unit,
              notes: "",
            };
      return [...serverItems, optimisticItem];
    }
    return serverItems;
  }, [itemsQuery.data?.items, kind, recentItem]);

  const findItem = (name: string) =>
    items.find((entry) => entry.name.toLowerCase() === name.toLowerCase());

  const refresh = async () => {
    await cache.invalidateQueries({ queryKey: ["health"] });
  };

  function openAddItem() {
    setNotice(null);
    setPreview(undefined);
    setDialogError("");
    setItemName("");
    setAmount("");
    setUnit(defaultUnit);
    setNotes("");
    setDialogMode("addItem");
  }

  function openEditItem(item: Item) {
    setNotice(null);
    setPreview(undefined);
    setDialogError("");
    setItemName(item.name);
    setAmount(String(item.defaultAmount));
    setUnit(item.unit);
    setNotes(item.notes ?? "");
    setDialogMode("editItem");
  }

  function openSaveMix(preselectedItemName?: string) {
    setNotice(null);
    setPreview(undefined);
    setDialogError("");
    setMixItem(preselectedItemName ?? items[0]?.name ?? "");
    setVialMg("");
    setDiluentMl("");
    setBeyondUseOn("");
    setDialogMode("saveMix");
  }

  function openAddCycle(preselectedItemName?: string) {
    setNotice(null);
    setPreview(undefined);
    setDialogError("");
    setEditingCycle(null);
    const targetName = preselectedItemName ?? items[0]?.name ?? "";
    const matched = targetName ? findItem(targetName) : undefined;
    setSelectedItemState(targetName);
    setCycleName("");
    setTimes([{ id: createUlid(), value: "" }]);
    setScheduleMode(isPeptide ? "window" : "continuous");
    setPeriodicity(isPeptide ? "" : "daily");
    setEveryDays("");
    setSelectedDays([]);
    setOnDays("");
    setOffDays("");
    setDoseAmount(matched ? String(matched.defaultAmount) : "");
    setDoseUnit(matched?.unit ?? defaultUnit);
    setDoseCustomized(false);
    setDialogMode("addCycle");
  }

  function openEditCycle(cycle: Cycle) {
    setNotice(null);
    setPreview(undefined);
    setDialogError("");
    setEditingCycle(cycle);
    const matched = cycle.item ? findItem(cycle.item) : undefined;
    setSelectedItemState(cycle.item ?? "");
    setCycleName(cycle.name);
    setTimes(
      cycle.times.length > 0
        ? cycle.times.map((value) => ({ id: createUlid(), value }))
        : [{ id: createUlid(), value: "" }],
    );
    setScheduleMode(cycle.window ? "window" : "continuous");
    if (cycle.pattern === "daily") {
      setPeriodicity("daily");
      setEveryDays("");
      setSelectedDays([]);
    } else if ("every" in cycle.pattern) {
      setPeriodicity("every");
      setEveryDays(String(cycle.pattern.every));
      setSelectedDays([]);
    } else {
      setPeriodicity("days");
      setEveryDays("");
      setSelectedDays([...cycle.pattern.days]);
    }
    setOnDays(cycle.window ? String(cycle.window.on) : "");
    setOffDays(cycle.window ? String(cycle.window.off) : "");
    setDoseAmount(cycle.dose != null ? String(cycle.dose) : "");
    setDoseUnit(cycle.unit ?? matched?.unit ?? defaultUnit);
    setDoseCustomized(true);
    setDialogMode("editCycle");
  }

  function setSelectedItem(nextName: string) {
    setSelectedItemState(nextName);
    if (!doseCustomized || editingCycle === null) {
      const matched = nextName ? findItem(nextName) : undefined;
      if (matched && !doseCustomized) {
        setDoseAmount(String(matched.defaultAmount));
        setDoseUnit(matched.unit);
      } else if (!nextName && !doseCustomized) {
        setDoseAmount("");
      }
    }
  }

  function updateDoseAmount(value: string) {
    setDoseCustomized(true);
    setDoseAmount(value);
  }

  function updateDoseUnit(value: RegimenUnit) {
    setDoseCustomized(true);
    setDoseUnit(value);
  }

  function setTimeAt(id: string, value: string) {
    setTimes((prev) =>
      prev.map((entry) => (entry.id === id ? { ...entry, value } : entry)),
    );
  }

  function addTime() {
    setTimes((prev) =>
      prev.length < 8 ? [...prev, { id: createUlid(), value: "" }] : prev,
    );
  }

  function removeTime(id: string) {
    setTimes((prev) =>
      prev.length > 1 ? prev.filter((entry) => entry.id !== id) : prev,
    );
  }

  const saveItem = useMutation({
    mutationFn: async () => {
      const trimmedName = itemName.trim();
      const parsedAmount = Number(amount);
      if (!trimmedName) {
        throw new Error(`Enter a ${noun} name.`);
      }
      if (
        !amount.trim() ||
        !Number.isFinite(parsedAmount) ||
        parsedAmount <= 0
      ) {
        throw new Error("Enter a default amount greater than zero.");
      }
      return repo.saveItem({
        kind,
        name: trimmedName,
        defaultAmount: parsedAmount,
        unit,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
    },
    onSuccess: (next) => {
      setDialogError("");
      setPreview(next);
    },
    onError: (err) =>
      setDialogError(
        extractErrorMessage(err, `Check the ${noun} name and amount.`),
      ),
  });

  const saveCycle = useMutation({
    mutationFn: async () => {
      const trimmedCycleName = cycleName.trim();
      if (!trimmedCycleName) {
        throw new Error("Enter a cycle name.");
      }
      const cleanedTimes = times
        .map((entry) => entry.value.trim())
        .filter(Boolean);
      if (
        cleanedTimes.length === 0 ||
        cleanedTimes.some((entry) => !/^\d{2}:\d{2}$/.test(entry))
      ) {
        throw new Error("Choose at least one valid dose time.");
      }
      const uniqueTimes = [...new Set(cleanedTimes)];

      let pattern: Cycle["pattern"];
      if (periodicity === "daily") {
        pattern = "daily";
      } else if (periodicity === "every") {
        const parsedEvery = Number(everyDays);
        if (!Number.isInteger(parsedEvery) || parsedEvery < 2) {
          throw new Error("Enter how many days between doses, at least 2.");
        }
        pattern = { every: parsedEvery };
      } else if (periodicity === "days") {
        if (selectedDays.length === 0) {
          throw new Error("Choose at least one weekday.");
        }
        pattern = { days: selectedDays };
      } else {
        throw new Error("Choose how often this peptide should repeat.");
      }

      let windowValue: { on: number; off: number } | null = null;
      if (scheduleMode === "window") {
        const parsedOn = Number(onDays);
        const parsedOff = Number(offDays);
        if (
          !onDays.trim() ||
          !offDays.trim() ||
          !Number.isInteger(parsedOn) ||
          parsedOn < 1 ||
          !Number.isInteger(parsedOff) ||
          parsedOff < 1
        ) {
          throw new Error(
            "Enter whole days on and days off (at least 1 each), or choose Continuous.",
          );
        }
        windowValue = { on: parsedOn, off: parsedOff };
      }

      const trimmedItem = selectedItem.trim();
      let parsedDose: number | undefined;
      let resolvedUnit: RegimenUnit | undefined;
      if (doseAmount.trim() !== "") {
        parsedDose = Number(doseAmount);
        if (!Number.isFinite(parsedDose) || parsedDose <= 0) {
          throw new Error("Planned dose must be greater than zero.");
        }
        resolvedUnit = doseUnit;
      }

      return repo.saveCycle({
        kind,
        name: trimmedCycleName,
        times: uniqueTimes,
        pattern,
        ...(editingCycle ? { start: editingCycle.start } : {}),
        ...(editingCycle?.end ? { end: editingCycle.end } : {}),
        window: windowValue,
        ...(trimmedItem ? { item: trimmedItem } : {}),
        ...(parsedDose !== undefined
          ? { dose: parsedDose, unit: resolvedUnit }
          : {}),
      });
    },
    onSuccess: (next) => {
      setDialogError("");
      setPreview(next);
    },
    onError: (err) =>
      setDialogError(
        extractErrorMessage(
          err,
          `Check the cycle details and make sure any linked ${noun} is saved.`,
        ),
      ),
  });

  const saveMix = useMutation({
    mutationFn: async () => {
      const trimmedItem = mixItem.trim();
      const parsedVial = Number(vialMg);
      const parsedDiluent = Number(diluentMl);
      if (!trimmedItem) {
        throw new Error("Choose a peptide for this mix.");
      }
      if (!vialMg.trim() || !Number.isFinite(parsedVial) || parsedVial <= 0) {
        throw new Error("Enter a vial amount greater than zero.");
      }
      if (
        !diluentMl.trim() ||
        !Number.isFinite(parsedDiluent) ||
        parsedDiluent <= 0
      ) {
        throw new Error("Enter a diluent volume greater than zero.");
      }
      if (beyondUseOn.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(beyondUseOn)) {
        throw new Error(
          "Enter a beyond-use date as YYYY-MM-DD, or leave it blank.",
        );
      }
      return repo.saveMix({
        item: trimmedItem,
        vialMg: parsedVial,
        diluentMl: parsedDiluent,
        ...(beyondUseOn.trim() ? { beyondUseOn } : {}),
      });
    },
    onSuccess: (next) => {
      setDialogError("");
      setPreview(next);
    },
    onError: (err) =>
      setDialogError(
        extractErrorMessage(err, "Check the vial amount and diluent volume."),
      ),
  });

  const end = useMutation({
    mutationFn: (name: string) => repo.endCycle({ kind, name }),
    onSuccess: (next) => {
      setDialogError("");
      setPreview(next);
    },
    onError: (err) =>
      setDialogError(
        extractErrorMessage(err, "Couldn’t prepare ending that cycle."),
      ),
  });

  function openEndCycle(name: string) {
    setNotice(null);
    setPreview(undefined);
    setDialogError("");
    setEndingCycleName(name);
    setDialogMode("endCycle");
    end.mutate(name);
  }

  const decide = useMutation({
    mutationFn: async ({ id, confirm }: { id: string; confirm: boolean }) =>
      repo.decide({ id, confirm }),
    onSuccess: async (result, variables) => {
      const mode = dialogMode;
      const savedItemName = itemName.trim();
      const savedAmount = Number(amount);
      const savedUnit = unit;
      const savedCycleName = cycleName.trim();
      const savedMixItem = mixItem.trim();
      const endedName = endingCycleName;

      setPreview(undefined);
      setDialogError("");
      setDialogMode(null);

      if (variables.confirm && result.committed) {
        if (mode === "addItem" && savedItemName) {
          setRecentItem({
            name: savedItemName,
            defaultAmount: savedAmount,
            unit: savedUnit,
          });
          setNotice({
            message: `Saved ${savedItemName}.`,
            createdItemName: savedItemName,
          });
        } else if (mode === "editItem" && savedItemName) {
          setNotice({ message: `Updated ${savedItemName}.` });
        } else if (mode === "addCycle" && savedCycleName) {
          setNotice({ message: `Saved ${savedCycleName} cycle.` });
        } else if (mode === "editCycle" && savedCycleName) {
          setNotice({ message: `Updated ${savedCycleName} cycle.` });
        } else if (mode === "endCycle" && endedName) {
          setNotice({ message: `Ended ${endedName} cycle.` });
        } else if (mode === "saveMix" && savedMixItem) {
          setNotice({ message: `Saved ${savedMixItem} mix.` });
        }
        await refresh();
      }
    },
    onError: (err) =>
      setDialogError(
        extractErrorMessage(err, "That preview expired. Review and try again."),
      ),
  });

  function onBackFromReview() {
    if (preview) {
      const staleId = preview.id;
      void repo.decide({ id: staleId, confirm: false }).catch(() => {});
    }
    setPreview(undefined);
    setDialogError("");
  }

  function onCancelDialog() {
    if (preview) {
      decide.mutate({ id: preview.id, confirm: false });
      return;
    }
    setDialogError("");
    setDialogMode(null);
  }

  const clock = settings.data?.preferences.clock ?? "12h";
  const today = todayQuery.data?.date ?? new Date().toISOString().slice(0, 10);
  const mixes = useMemo(
    () => mixesQuery.data?.items ?? [],
    [mixesQuery.data?.items],
  );

  const drawFor = useCallback(
    (
      item: Item | undefined,
      dose: number | undefined,
      unit: string | undefined,
    ): PeptideDrawSummary | undefined => {
      if (!isPeptide || !item) return undefined;
      const mix = pickActiveMix(mixes, item.id, today);
      if (!mix) {
        return {
          mixLine: "No mix saved",
          pullLine: "Units need a saved mix",
        };
      }
      const units =
        dose != null && isPeptideDoseUnit(unit)
          ? syringeUnitsForDose({ mix, dose, doseUnit: unit })
          : null;
      return {
        mixLine: mixLabel(mix),
        pullLine:
          units != null ? formatPullInstruction(units) : "No planned amount",
      };
    },
    [isPeptide, mixes, today],
  );

  const todayCyclesByName = useMemo(() => {
    const map = new Map<
      string,
      { status: CyclePhaseStatus; daysRemaining: number | null }
    >();
    for (const entry of todayQuery.data?.cycles ?? []) {
      map.set(entry.name.toLowerCase(), entry);
    }
    return map;
  }, [todayQuery.data?.cycles]);

  const cycles: ManagedCycleRow[] = useMemo(
    () =>
      (cyclesQuery.data?.items ?? []).map((cycle) => {
        const todayEntry = todayCyclesByName.get(cycle.name.toLowerCase());
        const matched = cycle.item
          ? items.find(
              (entry) => entry.name.toLowerCase() === cycle.item!.toLowerCase(),
            )
          : undefined;
        const draw = drawFor(
          matched,
          cycle.dose ?? matched?.defaultAmount,
          cycle.unit ?? matched?.unit,
        );
        return {
          cycle,
          name: cycle.name,
          itemName: cycle.item,
          lines: describe(cycle, clock),
          mixLine: draw?.mixLine,
          pullLine: draw?.pullLine,
          ...formatPhase(cycle, todayEntry),
        };
      }),
    [clock, cyclesQuery.data?.items, drawFor, items, todayCyclesByName],
  );

  const selectedCycleItem = selectedItem ? findItem(selectedItem) : undefined;
  const cycleDraw = drawFor(
    selectedCycleItem,
    doseAmount.trim() ? Number(doseAmount) : selectedCycleItem?.defaultAmount,
    doseAmount.trim() ? doseUnit : selectedCycleItem?.unit,
  );

  const busy =
    saveItem.isPending ||
    saveCycle.isPending ||
    saveMix.isPending ||
    end.isPending ||
    decide.isPending;

  return {
    loading:
      itemsQuery.isPending ||
      cyclesQuery.isPending ||
      (isPeptide && mixesQuery.isPending),
    loadError:
      itemsQuery.isError ||
      cyclesQuery.isError ||
      (isPeptide && mixesQuery.isError)
        ? `Couldn’t load your ${noun}s right now.`
        : "",
    items,
    mixes,
    cycles,
    drawForItem: (item: Item) => drawFor(item, item.defaultAmount, item.unit),
    cycleDraw,
    units,
    notice,
    dismissNotice: () => setNotice(null),
    dialogMode,
    dialogOpen: dialogMode !== null,
    openAddItem,
    openEditItem,
    openSaveMix,
    openAddCycle,
    openEditCycle,
    openEndCycle,
    itemName,
    setItemName,
    amount,
    setAmount,
    unit,
    setUnit,
    notes,
    setNotes,
    editingCycle,
    endingCycleName,
    selectedItem,
    setSelectedItem,
    cycleName,
    setCycleName,
    times,
    setTimeAt,
    addTime,
    removeTime,
    scheduleMode,
    setScheduleMode,
    periodicity,
    setPeriodicity,
    everyDays,
    setEveryDays,
    selectedDays,
    setSelectedDays,
    onDays,
    setOnDays,
    offDays,
    setOffDays,
    doseAmount,
    setDoseAmount: updateDoseAmount,
    doseUnit,
    setDoseUnit: updateDoseUnit,
    mixItem,
    setMixItem,
    vialMg,
    setVialMg,
    diluentMl,
    setDiluentMl,
    beyondUseOn,
    setBeyondUseOn,
    preview,
    dialogError,
    busy,
    onSaveItem: () => saveItem.mutate(),
    onSaveCycle: () => saveCycle.mutate(),
    onSaveMix: () => saveMix.mutate(),
    onBackFromReview,
    onCancelDialog,
    onConfirm: () => {
      if (preview) {
        decide.mutate({ id: preview.id, confirm: true });
      }
    },
  };
}
