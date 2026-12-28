import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  describe,
  peptideUnits,
  supplementUnits,
  type Preview,
  type RegimenKind,
  type RegimenUnit,
} from "@house/contract";
import { repository } from "../../../model";
import { healthKeys } from "../model";

export function useCycleVm(sessionKey: string, kind: RegimenKind = "peptide") {
  const isPeptide = kind === "peptide";
  const repo = useMemo(() => repository(sessionKey), [sessionKey]);
  const cache = useQueryClient();
  const settings = useQuery({
    queryKey: ["settings", sessionKey],
    queryFn: () => repo.getSettings({}),
  });
  const items = useQuery({
    queryKey: healthKeys.items(kind, sessionKey),
    queryFn: () => repo.listItems({ kind }),
  });
  const cyclesQuery = useQuery({
    queryKey: healthKeys.cycles(kind, sessionKey),
    queryFn: () => repo.listCycles({ kind }),
  });
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const [itemName, setItemName] = useState(
    isPeptide ? "Morning Blend" : "Vitamin D3",
  );
  const [amount, setAmount] = useState(isPeptide ? "500" : "1");
  const [unit, setUnit] = useState<RegimenUnit>(isPeptide ? "mcg" : "capsule");
  const [notes, setNotes] = useState("");
  const [selectedItem, setSelectedItem] = useState("");
  const [cycleName, setCycleName] = useState("Morning");
  const [time, setTime] = useState("08:00");
  const [onDays, setOnDays] = useState(isPeptide ? "5" : "");
  const [offDays, setOffDays] = useState(isPeptide ? "2" : "");

  const refresh = () => {
    void cache.invalidateQueries({ queryKey: ["health"] });
  };

  const saveItem = useMutation({
    mutationFn: () =>
      repo.saveItem({
        kind,
        name: itemName,
        defaultAmount: Number(amount),
        unit,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      }),
    onSuccess: (next) => {
      setError("");
      setPreview(next);
    },
    onError: () => setError(`Check the ${kind} name and amount.`),
  });

  const saveCycle = useMutation({
    mutationFn: () => {
      const targetName = selectedItem || items.data?.items[0]?.name || itemName;
      const matched = items.data?.items.find((row) => row.name === targetName);
      const hasWindow = onDays.trim() !== "" && offDays.trim() !== "";
      return repo.saveCycle({
        kind,
        name: cycleName,
        times: [time],
        pattern: "daily",
        window: hasWindow ? { on: Number(onDays), off: Number(offDays) } : null,
        item: targetName,
        dose: matched?.defaultAmount ?? Number(amount),
        unit: matched?.unit ?? unit,
      });
    },
    onSuccess: (next) => {
      setError("");
      setPreview(next);
    },
    onError: () => setError(`Save a ${kind} item before creating a cycle.`),
  });

  const end = useMutation({
    mutationFn: (name: string) => repo.endCycle({ kind, name }),
    onSuccess: (next) => {
      setError("");
      setPreview(next);
    },
    onError: () => setError("Couldn’t prepare turning that cycle off."),
  });

  const decide = useMutation({
    mutationFn: (confirm: boolean) => repo.decide({ id: preview!.id, confirm }),
    onSuccess: () => {
      setPreview(undefined);
      refresh();
    },
    onError: () => setError("That preview expired. Try again."),
  });

  const clock = settings.data?.preferences.clock ?? "12h";
  const units: readonly RegimenUnit[] = isPeptide
    ? peptideUnits
    : supplementUnits;

  return {
    cycles: (cyclesQuery.data?.items ?? []).map((cycle) => ({
      name: cycle.name,
      lines: describe(cycle, clock),
    })),
    items: items.data?.items ?? [],
    units,
    itemName,
    setItemName,
    amount,
    setAmount,
    unit,
    setUnit,
    notes,
    setNotes,
    selectedItem: selectedItem || items.data?.items[0]?.name || "",
    setSelectedItem,
    cycleName,
    setCycleName,
    time,
    setTime,
    onDays,
    setOnDays,
    offDays,
    setOffDays,
    preview,
    error,
    busy:
      saveItem.isPending ||
      saveCycle.isPending ||
      end.isPending ||
      decide.isPending,
    onSaveItem: () => saveItem.mutate(),
    onSaveCycle: () => saveCycle.mutate(),
    onTurnOff: (name: string) => end.mutate(name),
    onConfirm: () => decide.mutate(true),
    onCancel: () => decide.mutate(false),
  };
}
