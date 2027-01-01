import { useNavigate } from "@tanstack/react-router";
import type { WorkoutToday } from "@house/contract";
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
  DialogHeader,
  DialogTitle,
} from "@house/ui/components/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@house/ui/components/empty";

export function StartWorkoutDialog({
  open,
  onOpenChange,
  routines,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  routines: WorkoutToday["routines"];
}) {
  const navigate = useNavigate();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start workout</DialogTitle>
          <DialogDescription>
            Choose a saved routine. Weekly progress stays on each plan.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {routines.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No routines yet</EmptyTitle>
                <EmptyDescription>
                  Save a routine first, then start it from here.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    void navigate({ to: "/workouts/routines" });
                  }}
                >
                  Open routines
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <div className="workout-picker">
              {routines.map((routine) => (
                <Card key={routine.id}>
                  <CardHeader>
                    <CardTitle>{routine.name}</CardTitle>
                    <CardDescription>
                      {routine.completedThisWeek} of {routine.daysPerWeek} this
                      week
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        void navigate({
                          to: `/workouts/start/${routine.id}`,
                        });
                      }}
                    >
                      Start
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
