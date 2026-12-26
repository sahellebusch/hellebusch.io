import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import { useStreaksVm } from "../vm/use-streaks-vm";

export function StreaksView({ sessionKey }: { sessionKey: string }) {
  const vm = useStreaksVm(sessionKey);
  const household = vm.household.data?.items ?? [];
  return (
    <section className="peptide">
      <h1>Streaks</h1>
      <p className="lede">
        Shared peptide streak counts for the household. Dose amounts stay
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
        <p>No streak yet. A day with every due peptide dose done adds one.</p>
      )}
    </section>
  );
}
