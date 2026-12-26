import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { repository } from "../../../model";
import { peptideKeys } from "../model";

export function useHistoryVm(sessionKey: string) {
  const repo = useMemo(() => repository(sessionKey), [sessionKey]);
  const cache = useQueryClient();
  const [itemId, setItemId] = useState("");
  const items = useQuery({
    queryKey: peptideKeys.items(sessionKey),
    queryFn: () => repo.listItems({ kind: "peptide" }),
  });
  const history = useQuery({
    queryKey: [...peptideKeys.history(sessionKey), itemId],
    queryFn: () =>
      repo.listHistory({
        kind: "peptide",
        itemId: itemId || undefined,
        limit: 50,
      }),
  });
  const settings = useQuery({
    queryKey: ["settings", sessionKey],
    queryFn: () => repo.getSettings({}),
  });
  const correct = useMutation({
    mutationFn: (logId: string) => repo.correctLog({ logId, void: true }),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["regimen"] });
      void cache.invalidateQueries({ queryKey: ["platform"] });
    },
  });
  const latestTaken = settings.data?.logs.filter((log) => !log.voidedAt).at(-1);
  return {
    history,
    items: items.data?.items ?? [],
    itemId,
    setItemId,
    latestLogId: latestTaken?.id,
    onVoid: (logId: string) => correct.mutate(logId),
    busy: correct.isPending,
  };
}
