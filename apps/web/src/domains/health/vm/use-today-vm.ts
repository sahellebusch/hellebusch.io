import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Preview, RegimenKind } from "@house/contract";
import { repository } from "../../../model";
import { healthKeys } from "../model";

export function useTodayVm(sessionKey: string, kind: RegimenKind = "peptide") {
  const repo = useMemo(() => repository(sessionKey), [sessionKey]);
  const cache = useQueryClient();
  const today = useQuery({
    queryKey: healthKeys.today(kind, sessionKey),
    queryFn: () => repo.getToday({ kind }),
  });
  const items = useQuery({
    queryKey: healthKeys.items(kind, sessionKey),
    queryFn: () => repo.listItems({ kind }),
  });
  const mixes = useQuery({
    queryKey: healthKeys.mixes(sessionKey),
    queryFn: () => repo.listMixes({ kind: "peptide" }),
    enabled: kind === "peptide",
  });
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: ["health"] });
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
    mutationFn: (name: string) => repo.endCycle({ kind, name }),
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
    mixes: mixes.data?.items ?? [],
    preview,
    error,
    busy: log.isPending || skip.isPending || end.isPending || decide.isPending,
    onLog: (itemId: string, occurrenceId: string, mixId: string | null) =>
      log.mutate({
        itemId,
        occurrenceId,
        mixId: kind === "peptide" ? (mixId ?? undefined) : undefined,
      }),
    onSkip: (occurrenceId: string) => skip.mutate(occurrenceId),
    onTurnOff: (name: string) => end.mutate(name),
    onConfirm: () => decide.mutate(true),
    onCancel: () => decide.mutate(false),
  };
}
