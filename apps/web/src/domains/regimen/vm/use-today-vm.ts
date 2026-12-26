import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Preview } from "@house/contract";
import { repository } from "../../../model";
import { peptideKeys } from "../model";

export function useTodayVm(sessionKey: string) {
  const repo = useMemo(() => repository(sessionKey), [sessionKey]);
  const cache = useQueryClient();
  const today = useQuery({
    queryKey: peptideKeys.today(sessionKey),
    queryFn: () => repo.getToday({ kind: "peptide" }),
  });
  const items = useQuery({
    queryKey: peptideKeys.items(sessionKey),
    queryFn: () => repo.listItems({ kind: "peptide" }),
  });
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: ["regimen"] });
    void cache.invalidateQueries({ queryKey: ["platform"] });
    void cache.invalidateQueries({ queryKey: ["settings"] });
  };
  const log = useMutation({
    mutationFn: (input: {
      itemId: string;
      occurrenceId: string;
      mixId?: string;
    }) => repo.logDose(input),
    onSuccess: refresh,
    onError: () => setError("Couldn’t log that dose. Try again."),
  });
  const skip = useMutation({
    mutationFn: (occurrenceId: string) => repo.skipDose({ occurrenceId }),
    onSuccess: refresh,
    onError: () => setError("Couldn’t skip that dose. Try again."),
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
  return {
    today,
    items: items.data?.items ?? [],
    preview,
    error,
    busy: log.isPending || skip.isPending || end.isPending || decide.isPending,
    onLog: (itemId: string, occurrenceId: string, mixId?: string | null) =>
      log.mutate({ itemId, occurrenceId, mixId: mixId ?? undefined }),
    onSkip: (occurrenceId: string) => skip.mutate(occurrenceId),
    onTurnOff: (name: string) => end.mutate(name),
    onConfirm: () => decide.mutate(true),
    onCancel: () => decide.mutate(false),
  };
}
