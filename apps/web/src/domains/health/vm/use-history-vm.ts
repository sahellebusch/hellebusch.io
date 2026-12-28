import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RegimenKind } from "@house/contract";
import { repository } from "../../../model";
import { healthKeys } from "../model";

export function useHistoryVm(
  sessionKey: string,
  kind: RegimenKind = "peptide",
) {
  const repo = useMemo(() => repository(sessionKey), [sessionKey]);
  const cache = useQueryClient();
  const [itemId, setItemId] = useState("");
  const items = useQuery({
    queryKey: healthKeys.items(kind, sessionKey),
    queryFn: () => repo.listItems({ kind }),
  });
  const history = useQuery({
    queryKey: [...healthKeys.history(kind, sessionKey), itemId],
    queryFn: () =>
      repo.listHistory({
        kind,
        itemId: itemId || undefined,
        limit: 50,
      }),
  });
  const logs = useQuery({
    queryKey: healthKeys.logs(kind, sessionKey),
    queryFn: () => repo.listLogs({ kind }),
  });
  const correct = useMutation({
    mutationFn: (logId: string) => repo.correctLog({ logId, void: true }),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["health"] });
    },
  });
  const latestActiveLog = logs.data?.items
    .filter((log) => !log.voidedAt)
    .at(-1);
  return {
    history,
    items: items.data?.items ?? [],
    itemId,
    setItemId,
    latestLogId: latestActiveLog?.id,
    onVoid: (logId: string) => correct.mutate(logId),
    busy: correct.isPending,
  };
}
