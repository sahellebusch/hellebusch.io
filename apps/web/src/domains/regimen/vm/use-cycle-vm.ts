import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { describe, type Preview } from "@house/contract";
import { repository } from "../../../model";
import { peptideKeys } from "../model";

export function useCycleVm(sessionKey: string) {
  const repo = useMemo(() => repository(sessionKey), [sessionKey]);
  const cache = useQueryClient();
  const settings = useQuery({
    queryKey: ["settings", sessionKey],
    queryFn: () => repo.getSettings({}),
  });
  const items = useQuery({
    queryKey: peptideKeys.items(sessionKey),
    queryFn: () => repo.listItems({ kind: "peptide" }),
  });
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const [itemName, setItemName] = useState("Morning Blend");
  const [amount, setAmount] = useState("500");
  const [cycleName, setCycleName] = useState("Morning");
  const [time, setTime] = useState("08:00");
  const [onDays, setOnDays] = useState("5");
  const [offDays, setOffDays] = useState("2");
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: ["regimen"] });
    void cache.invalidateQueries({ queryKey: ["settings"] });
  };
  const saveItem = useMutation({
    mutationFn: () =>
      repo.saveItem({
        name: itemName,
        defaultAmount: Number(amount),
        unit: "mcg",
      }),
    onSuccess: setPreview,
    onError: () => setError("Check the peptide name and amount."),
  });
  const saveCycle = useMutation({
    mutationFn: () =>
      repo.saveCycle({
        name: cycleName,
        times: [time],
        pattern: "daily",
        window: { on: Number(onDays), off: Number(offDays) },
        item: items.data?.items[0]?.name ?? itemName,
        dose: Number(amount),
        unit: "mcg",
      }),
    onSuccess: setPreview,
    onError: () => setError("Save a peptide item before creating a cycle."),
  });
  const end = useMutation({
    mutationFn: (name: string) => repo.endCycle({ name }),
    onSuccess: setPreview,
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
  return {
    cycles: (settings.data?.cycles ?? []).map((cycle) => ({
      name: cycle.name,
      lines: describe(cycle, clock),
    })),
    items: items.data?.items ?? [],
    itemName,
    setItemName,
    amount,
    setAmount,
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
