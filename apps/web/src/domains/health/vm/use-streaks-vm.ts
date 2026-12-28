import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { RegimenKind } from "@house/contract";
import { repository } from "../../../model";
import { healthKeys } from "../model";

export function useStreaksVm(
  sessionKey: string,
  kind: RegimenKind = "peptide",
) {
  const repo = useMemo(() => repository(sessionKey), [sessionKey]);
  const mine = useQuery({
    queryKey: ["health", "streaks", "mine", sessionKey],
    queryFn: () => repo.listMyStreaks({}),
  });
  const household = useQuery({
    queryKey: [...healthKeys.streaks(kind, sessionKey), "household"],
    queryFn: () => repo.listHouseholdStreaks({ kind }),
  });
  return { mine, household };
}
