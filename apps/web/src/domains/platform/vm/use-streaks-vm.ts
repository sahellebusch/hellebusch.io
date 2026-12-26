import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { repository } from "../../../model";
import { peptideKeys } from "../../regimen/model";

export function useStreaksVm(sessionKey: string) {
  const repo = useMemo(() => repository(sessionKey), [sessionKey]);
  const mine = useQuery({
    queryKey: peptideKeys.streaks(sessionKey),
    queryFn: () => repo.listMyStreaks({}),
  });
  const household = useQuery({
    queryKey: [...peptideKeys.streaks(sessionKey), "household"],
    queryFn: () => repo.listHouseholdStreaks({}),
  });
  return { mine, household };
}
