import { useMemo } from "react";
import type { WorkoutExercise } from "@house/contract";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@house/ui/components/combobox";
import { rankExercises } from "./exercise-search";

export function ExercisePicker({
  id,
  items,
  value,
  onValueChange,
  placeholder = "Search exercises",
  disabled = false,
  emptyLabel = "No matching exercises. You can still use this name.",
}: {
  id: string;
  items: WorkoutExercise[];
  value: string;
  onValueChange: (name: string, exercise?: WorkoutExercise) => void;
  placeholder?: string;
  disabled?: boolean;
  emptyLabel?: string;
}) {
  const selected =
    items.find(
      (item) => item.name.toLowerCase() === value.trim().toLowerCase(),
    ) ?? null;
  const filtered = useMemo(() => rankExercises(items, value), [items, value]);

  return (
    <Combobox
      items={items}
      filteredItems={filtered}
      filter={null}
      autoHighlight
      disabled={disabled}
      value={selected}
      inputValue={value}
      itemToStringLabel={(item) => item.name}
      itemToStringValue={(item) => item.name}
      isItemEqualToValue={(item, current) => item.id === current.id}
      onInputValueChange={(next, details) => {
        // Combobox rewrites the input when the list closes: it restores the
        // selected label, or clears the query if nothing was picked. Keep the
        // typed name so a library match or a new exercise can still be added.
        if (details.reason === "input-clear" || details.reason === "none") {
          return;
        }
        onValueChange(next);
      }}
      onValueChange={(next) => {
        if (next) onValueChange(next.name, next);
      }}
    >
      <ComboboxInput
        id={id}
        className="w-full"
        placeholder={placeholder}
        disabled={disabled}
        showClear
      />
      <ComboboxContent>
        <ComboboxEmpty>{emptyLabel}</ComboboxEmpty>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item.id} value={item}>
              {item.name}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
