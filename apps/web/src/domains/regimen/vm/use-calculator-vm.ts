import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  calculateDilution,
  type DilutionInput,
  type Preview,
} from "@house/contract";
import { repository } from "../../../model";
import { peptideKeys } from "../model";

const empty: DilutionInput = {
  vialMg: 10,
  diluentMl: 2,
  dose: 500,
  doseUnit: "mcg",
  syringeMl: 1,
};

export function useCalculatorVm(sessionKey: string) {
  const repo = useMemo(() => repository(sessionKey), [sessionKey]);
  const cache = useQueryClient();
  const items = useQuery({
    queryKey: peptideKeys.items(sessionKey),
    queryFn: () => repo.listItems({ kind: "peptide" }),
  });
  const [input, setInput] = useState<DilutionInput>(empty);
  const [itemName, setItemName] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const result = useMemo(() => {
    try {
      return calculateDilution(input);
    } catch {
      return null;
    }
  }, [input]);
  const save = useMutation({
    mutationFn: () =>
      repo.saveMix({
        item: itemName || items.data?.items[0]?.name || "",
        vialMg: input.vialMg,
        diluentMl: input.diluentMl,
      }),
    onSuccess: setPreview,
    onError: () => setError("Save a peptide item first, then save this mix."),
  });
  const decide = useMutation({
    mutationFn: (confirm: boolean) => repo.decide({ id: preview!.id, confirm }),
    onSuccess: () => {
      setPreview(undefined);
      void cache.invalidateQueries({ queryKey: ["regimen"] });
      void cache.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: () => setError("That preview expired. Try again."),
  });
  return {
    input,
    setInput,
    itemName: itemName || items.data?.items[0]?.name || "",
    setItemName,
    items: items.data?.items ?? [],
    result,
    preview,
    error,
    busy: save.isPending || decide.isPending,
    onSave: () => save.mutate(),
    onConfirm: () => decide.mutate(true),
    onCancel: () => decide.mutate(false),
  };
}
