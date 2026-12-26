import { Button } from "@house/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import { Field, FieldGroup, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import { PreviewCard } from "./preview";
import { useCycleVm } from "../vm/use-cycle-vm";

export function CyclesView({ sessionKey }: { sessionKey: string }) {
  const vm = useCycleVm(sessionKey);
  return (
    <section className="peptide">
      <h1>Cycles</h1>
      <p className="lede">
        On/off periodicity for peptide items. Saving a change asks you to
        confirm it first.
      </p>
      {vm.error && <p role="alert">{vm.error}</p>}
      <Card>
        <CardHeader>
          <CardTitle>Peptide item</CardTitle>
          <CardDescription>
            {vm.items.length
              ? vm.items.map((item) => item.name).join(", ")
              : "No peptide saved yet."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="itemName">Name</FieldLabel>
              <Input
                id="itemName"
                value={vm.itemName}
                onChange={(event) => vm.setItemName(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="amount">Default amount (mcg)</FieldLabel>
              <Input
                id="amount"
                type="number"
                value={vm.amount}
                onChange={(event) => vm.setAmount(event.target.value)}
              />
            </Field>
            <Button disabled={vm.busy} onClick={vm.onSaveItem}>
              Save peptide
            </Button>
          </FieldGroup>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Cycle</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="cycleName">Cycle name</FieldLabel>
              <Input
                id="cycleName"
                value={vm.cycleName}
                onChange={(event) => vm.setCycleName(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="time">Dose time</FieldLabel>
              <Input
                id="time"
                value={vm.time}
                onChange={(event) => vm.setTime(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="onDays">Days on</FieldLabel>
              <Input
                id="onDays"
                type="number"
                value={vm.onDays}
                onChange={(event) => vm.setOnDays(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="offDays">Days off</FieldLabel>
              <Input
                id="offDays"
                type="number"
                value={vm.offDays}
                onChange={(event) => vm.setOffDays(event.target.value)}
              />
            </Field>
            <Button disabled={vm.busy} onClick={vm.onSaveCycle}>
              Save cycle
            </Button>
          </FieldGroup>
        </CardContent>
      </Card>
      {vm.preview && (
        <PreviewCard
          preview={vm.preview}
          busy={vm.busy}
          onConfirm={vm.onConfirm}
          onCancel={vm.onCancel}
        />
      )}
      {vm.cycles.length ? (
        vm.cycles.map((cycle) => (
          <Card key={cycle.name}>
            <CardHeader>
              <CardTitle>{cycle.name}</CardTitle>
              {cycle.lines.map((line) => (
                <CardDescription key={line}>{line}</CardDescription>
              ))}
            </CardHeader>
            <CardContent>
              <Button
                variant="outline"
                disabled={vm.busy}
                onClick={() => vm.onTurnOff(cycle.name)}
              >
                Turn cycle off
              </Button>
            </CardContent>
          </Card>
        ))
      ) : (
        <p>No cycles yet.</p>
      )}
    </section>
  );
}
