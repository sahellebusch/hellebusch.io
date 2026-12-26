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
import { PreviewCard } from "../view/preview";
import { useCalculatorVm } from "../vm/use-calculator-vm";

export function CalculatorView({ sessionKey }: { sessionKey: string }) {
  const vm = useCalculatorVm(sessionKey);
  const result = vm.result;
  return (
    <section className="peptide">
      <h1>Dilution calculator</h1>
      <p className="lede">
        Arithmetic on the vial, diluent, and dose you enter. U-100 is the
        default syringe. This does not recommend a dose.
      </p>
      {vm.error && <p role="alert">{vm.error}</p>}
      <Card>
        <CardHeader>
          <CardTitle>Inputs</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="item">Peptide</FieldLabel>
              <Input
                id="item"
                value={vm.itemName}
                onChange={(event) => vm.setItemName(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="vialMg">Vial amount (mg)</FieldLabel>
              <Input
                id="vialMg"
                type="number"
                min="0"
                step="any"
                value={vm.input.vialMg}
                onChange={(event) =>
                  vm.setInput({
                    ...vm.input,
                    vialMg: Number(event.target.value),
                  })
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="diluentMl">Diluent (ml)</FieldLabel>
              <Input
                id="diluentMl"
                type="number"
                min="0"
                step="any"
                value={vm.input.diluentMl}
                onChange={(event) =>
                  vm.setInput({
                    ...vm.input,
                    diluentMl: Number(event.target.value),
                  })
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="dose">Target dose</FieldLabel>
              <Input
                id="dose"
                type="number"
                min="0"
                step="any"
                value={vm.input.dose}
                onChange={(event) =>
                  vm.setInput({ ...vm.input, dose: Number(event.target.value) })
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="doseUnit">Dose unit</FieldLabel>
              <select
                id="doseUnit"
                value={vm.input.doseUnit}
                onChange={(event) =>
                  vm.setInput({
                    ...vm.input,
                    doseUnit: event.target.value as "mg" | "mcg",
                  })
                }
              >
                <option value="mcg">mcg</option>
                <option value="mg">mg</option>
              </select>
            </Field>
            <Field>
              <FieldLabel htmlFor="syringeMl">Syringe capacity (ml)</FieldLabel>
              <select
                id="syringeMl"
                value={vm.input.syringeMl}
                onChange={(event) =>
                  vm.setInput({
                    ...vm.input,
                    syringeMl: Number(event.target.value) as 0.3 | 0.5 | 1,
                  })
                }
              >
                <option value={1}>1.0 ml U-100</option>
                <option value={0.5}>0.5 ml U-100</option>
                <option value={0.3}>0.3 ml U-100</option>
              </select>
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>
      {result ? (
        <Card>
          <CardHeader>
            <CardTitle>Result</CardTitle>
            <CardDescription>{result.label}</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="calc">
              <div>
                <dt>Concentration</dt>
                <dd>
                  {result.concentrationMgPerMl.toFixed(3)} mg/ml ·{" "}
                  {result.concentrationMcgPerMl.toFixed(1)} mcg/ml
                </dd>
              </div>
              <div>
                <dt>Draw volume</dt>
                <dd>{result.drawMl.toFixed(3)} ml</dd>
              </div>
              <div>
                <dt>Syringe units</dt>
                <dd>{result.syringeUnits.toFixed(1)} units on U-100</dd>
              </div>
              <div>
                <dt>Per unit</dt>
                <dd>{result.mcgPerUnit.toFixed(1)} mcg</dd>
              </div>
              <div>
                <dt>Doses per vial</dt>
                <dd>{result.dosesPerVial.toFixed(1)}</dd>
              </div>
            </dl>
            {result.warnings.map((warning) => (
              <p key={warning} role="status">
                {warning}
              </p>
            ))}
            <Button disabled={vm.busy || !vm.items.length} onClick={vm.onSave}>
              Save this mix
            </Button>
          </CardContent>
        </Card>
      ) : (
        <p>Enter amounts greater than zero.</p>
      )}
      {vm.preview && (
        <PreviewCard
          preview={vm.preview}
          busy={vm.busy}
          onConfirm={vm.onConfirm}
          onCancel={vm.onCancel}
        />
      )}
    </section>
  );
}
