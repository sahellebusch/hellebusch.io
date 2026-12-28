import type { RegimenKind } from "@house/contract";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import { useStreaksVm } from "../vm/use-streaks-vm";

export function StreaksView({
  sessionKey,
  kind = "peptide",
}: {
  sessionKey: string;
  kind?: RegimenKind;
}) {
  const vm = useStreaksVm(sessionKey, kind);
  const household = vm.household.data?.items ?? [];
  const noun = kind === "peptide" ? "peptide" : "supplement";
  return (
    <div className="health-panel">
      <p className="lede">
        Shared {noun} streak counts for the household. Dose amounts stay
        private.
      </p>
      {household.length ? (
        household.map((member) => (
          <Card key={member.displayName}>
            <CardHeader>
              <CardTitle>{member.displayName}</CardTitle>
              <CardDescription>
                Current {member.current} · longest {member.longest}
              </CardDescription>
            </CardHeader>
          </Card>
        ))
      ) : (
        <p>No streak yet. A day with every due {noun} dose done adds one.</p>
      )}
    </div>
  );
}
