import type { RegimenKind, RegimenUnit } from "@house/contract";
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
import { useCycleVm } from "../vm/use-cycle-vm";
import { PreviewCard } from "./preview";

export function CyclesView({
  sessionKey,
  kind = "peptide",
}: {
  sessionKey: string;
  kind?: RegimenKind;
}) {
  const vm = useCycleVm(sessionKey, kind);
  const isPeptide = kind === "peptide";
  const noun = isPeptide ? "peptide" : "supplement";
  const titleNoun = isPeptide ? "Peptide" : "Supplement";

  return (
    <div className="health-panel">
      <p className="lede">
        {isPeptide
          ? "On/off periodicity for peptide items. Saving a change asks you to confirm it first."
          : "Daily routines and on/off cycles for supplement items. Saving a change asks you to confirm it first."}
      </p>
      {vm.error && <p role="alert">{vm.error}</p>}
      <Card>
        <CardHeader>
          <CardTitle>{titleNoun} item</CardTitle>
          <CardDescription>
            {vm.items.length
              ? vm.items.map((item) => item.name).join(", ")
              : `No ${noun} saved yet.`}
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
              <FieldLabel htmlFor="amount">Default amount</FieldLabel>
              <Input
                id="amount"
                type="number"
                min="0"
                step="any"
                value={vm.amount}
                onChange={(event) => vm.setAmount(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="itemUnit">Unit</FieldLabel>
              <select
                id="itemUnit"
                value={vm.unit}
                onChange={(event) =>
                  vm.setUnit(event.target.value as RegimenUnit)
                }
              >
                {vm.units.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </Field>
            <Button disabled={vm.busy} onClick={vm.onSaveItem}>
              Save {noun}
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
            {vm.items.length > 0 && (
              <Field>
                <FieldLabel htmlFor="cycleItem">{titleNoun}</FieldLabel>
                <select
                  id="cycleItem"
                  value={vm.selectedItem}
                  onChange={(event) => vm.setSelectedItem(event.target.value)}
                >
                  {vm.items.map((item) => (
                    <option key={item.id} value={item.name}>
                      {item.name} ({item.defaultAmount} {item.unit})
                    </option>
                  ))}
                </select>
              </Field>
            )}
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
                placeholder="Continuous"
                value={vm.onDays}
                onChange={(event) => vm.setOnDays(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="offDays">Days off</FieldLabel>
              <Input
                id="offDays"
                type="number"
                placeholder="Continuous"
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
    </div>
  );
}
