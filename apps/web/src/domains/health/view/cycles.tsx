import { PlusIcon, Trash2Icon } from "lucide-react";
import { weekdays, type RegimenKind, type RegimenUnit } from "@house/contract";
import { Badge } from "@house/ui/components/badge";
import { Button } from "@house/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@house/ui/components/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@house/ui/components/toggle-group";
import {
  useCycleVm,
  type CyclePeriodicity,
  type CycleScheduleMode,
  type CycleWeekday,
} from "../vm/use-cycle-vm";
import { PreviewCard } from "./preview";

const selectClassName =
  "h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50";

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

  const isItemDialog =
    vm.dialogMode === "addItem" || vm.dialogMode === "editItem";
  const isCycleDialog =
    vm.dialogMode === "addCycle" || vm.dialogMode === "editCycle";
  const isMixDialog = vm.dialogMode === "saveMix";
  const isEditingItem = vm.dialogMode === "editItem";
  const isEditingCycle = vm.dialogMode === "editCycle";
  const canGoBackFromReview = vm.dialogMode !== "endCycle";

  return (
    <div className="health-panel">
      <p className="lede">
        {isPeptide
          ? "Saved peptides and active cycles. Every change shows a confirmation review before saving."
          : "Saved supplements and active cycles. Every change shows a confirmation review before saving."}
      </p>

      {vm.loadError && <p role="alert">{vm.loadError}</p>}

      {vm.notice && (
        <Card role="status" className="border-primary/35 bg-accent/45 py-3">
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-foreground">
              {vm.notice.message}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {vm.notice.createdItemName && (
                <Button
                  size="sm"
                  onClick={() => vm.openAddCycle(vm.notice!.createdItemName)}
                >
                  Create cycle
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={vm.dismissNotice}>
                Dismiss
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <section
        className="flex flex-col gap-3"
        aria-labelledby="manage-items-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="manage-items-heading" className="text-xl">
            Your {noun}s
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {isPeptide && vm.items.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => vm.openSaveMix()}
              >
                Save mix
              </Button>
            )}
            <Button size="sm" onClick={vm.openAddItem}>
              <PlusIcon data-icon="inline-start" />
              Add {noun}
            </Button>
          </div>
        </div>

        {vm.items.length > 0 ? (
          <div className="flex flex-col gap-2.5">
            {vm.items.map((item) => {
              const draw = isPeptide ? vm.drawForItem(item) : undefined;
              return (
                <Card key={item.id} className="py-3.5">
                  <CardContent className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-serif text-base font-semibold text-foreground">
                          {item.name}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {item.defaultAmount} {item.unit} default
                        </span>
                      </div>
                      {draw && (
                        <>
                          <p className="today-pull">{draw.pullLine}</p>
                          <p className="text-sm text-muted-foreground">
                            {draw.mixLine}
                          </p>
                        </>
                      )}
                      {item.notes && (
                        <p className="text-sm text-muted-foreground">
                          {item.notes}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {isPeptide && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => vm.openSaveMix(item.name)}
                        >
                          Save mix
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => vm.openAddCycle(item.name)}
                      >
                        Add cycle
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => vm.openEditItem(item)}
                      >
                        Edit
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>No {noun}s saved yet</CardTitle>
              <CardDescription>
                {isPeptide
                  ? "Save a peptide with its default dose so you can track reconstitution mixes, cycles, and Today doses."
                  : "Save a supplement with its default dose to build daily routines or on/off cycles."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button onClick={vm.openAddItem}>
                <PlusIcon data-icon="inline-start" />
                Add {noun}
              </Button>
            </CardContent>
          </Card>
        )}
      </section>

      <section
        className="mt-2 flex flex-col gap-3"
        aria-labelledby="manage-cycles-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="manage-cycles-heading" className="text-xl">
            Active cycles
          </h2>
          <Button size="sm" variant="outline" onClick={() => vm.openAddCycle()}>
            <PlusIcon data-icon="inline-start" />
            Add cycle
          </Button>
        </div>

        {vm.cycles.length > 0 ? (
          <div className="flex flex-col gap-2.5">
            {vm.cycles.map((row) => (
              <Card key={row.name} className="py-3.5">
                <CardHeader className="gap-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base">{row.name}</CardTitle>
                      <Badge variant={row.phaseTone}>{row.phaseLabel}</Badge>
                      {row.phaseDetail && (
                        <span className="text-xs text-muted-foreground">
                          {row.phaseDetail}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={vm.busy}
                        onClick={() => vm.openEditCycle(row.cycle)}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={vm.busy}
                        onClick={() => vm.openEndCycle(row.name)}
                      >
                        End cycle
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {row.lines.map((line) => (
                      <CardDescription key={line}>{line}</CardDescription>
                    ))}
                    {isPeptide && row.pullLine && (
                      <>
                        <p className="today-pull">{row.pullLine}</p>
                        {row.mixLine && (
                          <CardDescription>{row.mixLine}</CardDescription>
                        )}
                      </>
                    )}
                  </div>
                </CardHeader>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>No active cycles</CardTitle>
              <CardDescription>
                {vm.items.length > 0
                  ? `Create a continuous or on/off schedule for one of your saved ${noun}s.`
                  : `Once you add a ${noun}, create a cycle to schedule doses on Today.`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onClick={() => vm.openAddCycle()}>
                <PlusIcon data-icon="inline-start" />
                Add cycle
              </Button>
            </CardContent>
          </Card>
        )}
      </section>

      <Dialog
        open={vm.dialogOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !vm.busy) {
            vm.onCancelDialog();
          }
        }}
      >
        <DialogContent>
          {vm.preview ? (
            <PreviewCard
              key={vm.preview.id}
              inDialog
              preview={vm.preview}
              busy={vm.busy}
              error={vm.dialogError}
              onBack={canGoBackFromReview ? vm.onBackFromReview : undefined}
              onCancel={vm.onCancelDialog}
              onConfirm={vm.onConfirm}
            />
          ) : isItemDialog ? (
            <form
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={(event) => {
                event.preventDefault();
                vm.onSaveItem();
              }}
            >
              <DialogHeader>
                <DialogTitle>
                  {isEditingItem ? `Edit ${vm.itemName}` : `Add ${noun}`}
                </DialogTitle>
                <DialogDescription>
                  {isEditingItem
                    ? `Update the default dose or notes for ${vm.itemName}.`
                    : `Set a name and default dose for this ${noun}.`}
                </DialogDescription>
              </DialogHeader>
              <DialogBody>
                <FieldGroup>
                  {vm.dialogError && (
                    <FieldError className="text-left">
                      {vm.dialogError}
                    </FieldError>
                  )}
                  <Field>
                    <FieldLabel htmlFor="manage-item-name">Name</FieldLabel>
                    <Input
                      id="manage-item-name"
                      className="h-9"
                      placeholder={
                        isPeptide ? "e.g. Selank, BPC-157" : "e.g. Magnesium"
                      }
                      value={vm.itemName}
                      disabled={isEditingItem}
                      onChange={(event) => vm.setItemName(event.target.value)}
                    />
                    {isEditingItem && (
                      <FieldDescription>
                        Names stay fixed so existing cycles and logs remain
                        linked.
                      </FieldDescription>
                    )}
                  </Field>

                  <div className="grid grid-cols-[1fr_7.5rem] items-end gap-3">
                    <Field>
                      <FieldLabel htmlFor="manage-item-amount">
                        Default amount
                      </FieldLabel>
                      <Input
                        id="manage-item-amount"
                        className="h-9"
                        type="number"
                        min="0"
                        step="any"
                        placeholder={isPeptide ? "e.g. 250" : "e.g. 1"}
                        value={vm.amount}
                        onChange={(event) => vm.setAmount(event.target.value)}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="manage-item-unit">Unit</FieldLabel>
                      <select
                        id="manage-item-unit"
                        className={selectClassName}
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
                  </div>

                  <Field>
                    <FieldLabel htmlFor="manage-item-notes">
                      Notes (optional)
                    </FieldLabel>
                    <Input
                      id="manage-item-notes"
                      className="h-9"
                      placeholder="Optional storage or timing note"
                      value={vm.notes}
                      onChange={(event) => vm.setNotes(event.target.value)}
                    />
                  </Field>
                </FieldGroup>
              </DialogBody>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={vm.busy}
                  onClick={vm.onCancelDialog}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={vm.busy}>
                  Review {noun}
                </Button>
              </DialogFooter>
            </form>
          ) : isMixDialog ? (
            <form
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={(event) => {
                event.preventDefault();
                vm.onSaveMix();
              }}
            >
              <DialogHeader>
                <DialogTitle>Save mix</DialogTitle>
                <DialogDescription>
                  Enter the vial amount and diluent so syringe units can be
                  calculated. This does not recommend a dose.
                </DialogDescription>
              </DialogHeader>
              <DialogBody>
                <FieldGroup>
                  {vm.dialogError && (
                    <FieldError className="text-left">
                      {vm.dialogError}
                    </FieldError>
                  )}
                  <Field>
                    <FieldLabel htmlFor="manage-mix-item">Peptide</FieldLabel>
                    <select
                      id="manage-mix-item"
                      className={selectClassName}
                      value={vm.mixItem}
                      onChange={(event) => vm.setMixItem(event.target.value)}
                    >
                      {vm.items.length === 0 && (
                        <option value="">No peptide saved yet</option>
                      )}
                      {vm.items.map((item) => (
                        <option key={item.id} value={item.name}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field>
                      <FieldLabel htmlFor="manage-mix-vial">
                        Vial amount (mg)
                      </FieldLabel>
                      <Input
                        id="manage-mix-vial"
                        className="h-9"
                        type="number"
                        min="0"
                        step="any"
                        placeholder="e.g. 10"
                        value={vm.vialMg}
                        onChange={(event) => vm.setVialMg(event.target.value)}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="manage-mix-diluent">
                        Diluent (ml)
                      </FieldLabel>
                      <Input
                        id="manage-mix-diluent"
                        className="h-9"
                        type="number"
                        min="0"
                        step="any"
                        placeholder="e.g. 2"
                        value={vm.diluentMl}
                        onChange={(event) =>
                          vm.setDiluentMl(event.target.value)
                        }
                      />
                    </Field>
                  </div>
                  <Field>
                    <FieldLabel htmlFor="manage-mix-beyond">
                      Beyond-use date (optional)
                    </FieldLabel>
                    <Input
                      id="manage-mix-beyond"
                      className="h-9"
                      type="date"
                      value={vm.beyondUseOn}
                      onChange={(event) =>
                        vm.setBeyondUseOn(event.target.value)
                      }
                    />
                  </Field>
                </FieldGroup>
              </DialogBody>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={vm.busy}
                  onClick={vm.onCancelDialog}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={vm.busy}>
                  Review mix
                </Button>
              </DialogFooter>
            </form>
          ) : isCycleDialog ? (
            <form
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={(event) => {
                event.preventDefault();
                vm.onSaveCycle();
              }}
            >
              <DialogHeader>
                <DialogTitle>
                  {isEditingCycle ? `Edit ${vm.cycleName}` : "Add cycle"}
                </DialogTitle>
                <DialogDescription>
                  {isEditingCycle
                    ? `Adjust times, schedule window, or planned dose for ${vm.cycleName}.`
                    : `Schedule when this ${noun} appears on Today.`}
                </DialogDescription>
              </DialogHeader>
              <DialogBody>
                <FieldGroup>
                  {vm.dialogError && (
                    <FieldError className="text-left">
                      {vm.dialogError}
                    </FieldError>
                  )}

                  <Field>
                    <FieldLabel htmlFor="manage-cycle-item">
                      {titleNoun}
                    </FieldLabel>
                    <select
                      id="manage-cycle-item"
                      className={selectClassName}
                      value={vm.selectedItem}
                      onChange={(event) =>
                        vm.setSelectedItem(event.target.value)
                      }
                    >
                      {(vm.items.length === 0 ||
                        (isEditingCycle && !vm.editingCycle?.item)) && (
                        <option value="">
                          {vm.items.length === 0
                            ? `No ${noun} saved yet`
                            : "No linked item"}
                        </option>
                      )}
                      {vm.items.map((item) => (
                        <option key={item.id} value={item.name}>
                          {item.name} ({item.defaultAmount} {item.unit})
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="manage-cycle-name">
                      Cycle name
                    </FieldLabel>
                    <Input
                      id="manage-cycle-name"
                      className="h-9"
                      placeholder={
                        vm.selectedItem
                          ? `e.g. ${vm.selectedItem} Morning`
                          : "e.g. Morning"
                      }
                      value={vm.cycleName}
                      disabled={isEditingCycle}
                      onChange={(event) => vm.setCycleName(event.target.value)}
                    />
                    {isEditingCycle && (
                      <FieldDescription>
                        Cycle names stay fixed while editing this schedule.
                      </FieldDescription>
                    )}
                  </Field>

                  <Field>
                    <div className="flex items-center justify-between gap-2">
                      <FieldLabel htmlFor="manage-cycle-time-0">
                        Dose {vm.times.length > 1 ? "times" : "time"}
                      </FieldLabel>
                      {vm.times.length < 8 && (
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          onClick={vm.addTime}
                        >
                          <PlusIcon data-icon="inline-start" />
                          Add time
                        </Button>
                      )}
                    </div>
                    <div className="flex flex-col gap-2">
                      {vm.times.map((slot, idx) => (
                        <div key={slot.id} className="flex flex-col gap-2">
                          <div className="flex items-center gap-2">
                            <Input
                              id={`manage-cycle-time-${idx}`}
                              className="h-9"
                              type="time"
                              value={slot.value}
                              aria-label={
                                idx === 0 ? undefined : `Dose time ${idx + 1}`
                              }
                              onChange={(event) =>
                                vm.setTimeAt(slot.id, event.target.value)
                              }
                            />
                            {vm.times.length > 1 && (
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                aria-label={`Remove dose time ${idx + 1}`}
                                onClick={() => vm.removeTime(slot.id)}
                              >
                                <Trash2Icon />
                              </Button>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="xs"
                              variant={
                                slot.value === "09:00" ? "secondary" : "outline"
                              }
                              onClick={() => vm.setTimeAt(slot.id, "09:00")}
                            >
                              Morning
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant={
                                slot.value === "19:00" ? "secondary" : "outline"
                              }
                              onClick={() => vm.setTimeAt(slot.id, "19:00")}
                            >
                              Evening
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Field>

                  <Field>
                    <FieldLabel>How often</FieldLabel>
                    <ToggleGroup<CyclePeriodicity>
                      value={vm.periodicity ? [vm.periodicity] : []}
                      onValueChange={(values) => {
                        const next = values[0];
                        if (next) vm.setPeriodicity(next);
                      }}
                    >
                      <ToggleGroupItem value="daily">Daily</ToggleGroupItem>
                      <ToggleGroupItem value="every">
                        Every N days
                      </ToggleGroupItem>
                      <ToggleGroupItem value="days">Weekdays</ToggleGroupItem>
                    </ToggleGroup>
                    {isPeptide && !vm.periodicity && (
                      <FieldDescription>
                        Choose daily, an interval, or specific weekdays before
                        review.
                      </FieldDescription>
                    )}
                  </Field>

                  {vm.periodicity === "every" && (
                    <Field>
                      <FieldLabel htmlFor="manage-cycle-every">
                        Days between doses
                      </FieldLabel>
                      <Input
                        id="manage-cycle-every"
                        className="h-9"
                        type="number"
                        min="2"
                        step="1"
                        placeholder="e.g. 2"
                        value={vm.everyDays}
                        onChange={(event) =>
                          vm.setEveryDays(event.target.value)
                        }
                      />
                    </Field>
                  )}

                  {vm.periodicity === "days" && (
                    <Field>
                      <FieldLabel>Weekdays</FieldLabel>
                      <ToggleGroup<CycleWeekday>
                        multiple
                        value={vm.selectedDays}
                        onValueChange={(values) =>
                          vm.setSelectedDays(values as CycleWeekday[])
                        }
                      >
                        {weekdays.map((day) => (
                          <ToggleGroupItem value={day} key={day}>
                            {day}
                          </ToggleGroupItem>
                        ))}
                      </ToggleGroup>
                    </Field>
                  )}

                  <Field>
                    <FieldLabel>Schedule</FieldLabel>
                    <ToggleGroup<CycleScheduleMode>
                      value={[vm.scheduleMode]}
                      onValueChange={(values) => {
                        const next = values[0];
                        if (next) vm.setScheduleMode(next);
                      }}
                    >
                      <ToggleGroupItem value="continuous">
                        Continuous
                      </ToggleGroupItem>
                      <ToggleGroupItem value="window">
                        On / off cycle
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </Field>

                  {vm.scheduleMode === "window" && (
                    <div className="grid grid-cols-2 gap-3">
                      <Field>
                        <FieldLabel htmlFor="manage-cycle-on">
                          Days on
                        </FieldLabel>
                        <Input
                          id="manage-cycle-on"
                          className="h-9"
                          type="number"
                          min="1"
                          step="1"
                          placeholder="e.g. 14"
                          value={vm.onDays}
                          onChange={(event) => vm.setOnDays(event.target.value)}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="manage-cycle-off">
                          Days off
                        </FieldLabel>
                        <Input
                          id="manage-cycle-off"
                          className="h-9"
                          type="number"
                          min="1"
                          step="1"
                          placeholder="e.g. 7"
                          value={vm.offDays}
                          onChange={(event) =>
                            vm.setOffDays(event.target.value)
                          }
                        />
                      </Field>
                    </div>
                  )}

                  {vm.selectedItem && (
                    <>
                      <div className="grid grid-cols-[1fr_7.5rem] items-end gap-3">
                        <Field>
                          <FieldLabel htmlFor="manage-cycle-dose">
                            Planned dose
                          </FieldLabel>
                          <Input
                            id="manage-cycle-dose"
                            className="h-9"
                            type="number"
                            min="0"
                            step="any"
                            placeholder="Amount"
                            value={vm.doseAmount}
                            onChange={(event) =>
                              vm.setDoseAmount(event.target.value)
                            }
                          />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor="manage-cycle-unit">
                            Unit
                          </FieldLabel>
                          <select
                            id="manage-cycle-unit"
                            className={selectClassName}
                            value={vm.doseUnit}
                            onChange={(event) =>
                              vm.setDoseUnit(event.target.value as RegimenUnit)
                            }
                          >
                            {vm.units.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </Field>
                      </div>
                      {isPeptide && vm.cycleDraw && (
                        <FieldDescription>
                          {vm.cycleDraw.mixLine === "No mix saved"
                            ? "Units need a saved mix. Dilution arithmetic only."
                            : `${vm.cycleDraw.pullLine} on a U-100 syringe from ${vm.cycleDraw.mixLine}. Dilution arithmetic only.`}
                        </FieldDescription>
                      )}
                    </>
                  )}

                  {isEditingCycle && vm.editingCycle && (
                    <FieldDescription>
                      Preserves start date ({vm.editingCycle.start}
                      {vm.editingCycle.end ? ` → ${vm.editingCycle.end}` : ""})
                      and cadence when saved.
                    </FieldDescription>
                  )}
                </FieldGroup>
              </DialogBody>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={vm.busy}
                  onClick={vm.onCancelDialog}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={vm.busy}>
                  Review cycle
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>End {vm.endingCycleName}</DialogTitle>
                <DialogDescription>
                  {vm.dialogError
                    ? "Couldn’t stage ending this cycle."
                    : "Preparing confirmation review…"}
                </DialogDescription>
              </DialogHeader>
              <DialogBody>
                {vm.dialogError ? (
                  <FieldError className="text-left">
                    {vm.dialogError}
                  </FieldError>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Loading cycle details…
                  </p>
                )}
              </DialogBody>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={vm.onCancelDialog}
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
