import type { ChoreBoard } from "@house/contract";
import { Button } from "@house/ui/components/button";
import type { OwnerFilter } from "../model";

export function OwnerFilterBar({
  members,
  value,
  onChange,
}: {
  members: ChoreBoard["members"];
  value: OwnerFilter;
  onChange: (value: OwnerFilter) => void;
}) {
  return (
    <div className="chores-filters" role="tablist" aria-label="Filter by owner">
      <button
        type="button"
        role="tab"
        aria-selected={value === "all"}
        onClick={() => onChange("all")}
      >
        All
      </button>
      {members.map((member) => (
        <button
          key={member.seat}
          type="button"
          role="tab"
          aria-selected={value === String(member.seat)}
          onClick={() => onChange(String(member.seat) as OwnerFilter)}
        >
          <span className={`owner-dot seat${member.seat}`} aria-hidden="true" />
          {member.displayName}
        </button>
      ))}
      <button
        type="button"
        role="tab"
        aria-selected={value === "open"}
        onClick={() => onChange("open")}
      >
        Unassigned
      </button>
    </div>
  );
}

export function OwnerMenu({
  members,
  ownerSeat,
  ownerName,
  mySeat,
  onAssign,
}: {
  members: ChoreBoard["members"];
  ownerSeat: 1 | 2 | null;
  ownerName: string | null;
  mySeat: 1 | 2;
  onAssign: (ownerSeat: 1 | 2 | null) => void;
}) {
  return (
    <details className="owner-menu">
      <summary>
        {ownerSeat ? (
          <>
            <span className={`owner-dot seat${ownerSeat}`} aria-hidden="true" />
            {ownerName}
          </>
        ) : (
          "Pick up"
        )}
      </summary>
      <div className="owner-menu-list">
        {ownerSeat === null && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onAssign(mySeat)}
          >
            Pick up
          </Button>
        )}
        {members.map((member) => (
          <Button
            key={member.seat}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onAssign(member.seat)}
          >
            <span
              className={`owner-dot seat${member.seat}`}
              aria-hidden="true"
            />
            {member.displayName}
          </Button>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onAssign(null)}
        >
          Unassigned
        </Button>
      </div>
    </details>
  );
}
