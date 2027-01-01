import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "@house/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@house/ui/components/empty";
import { repository } from "../../../model";
import { workoutKeys } from "../model";
import { formatPlan } from "./format";

export function RoutinesView({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
  const navigate = useNavigate();
  const routines = useQuery({
    queryKey: workoutKeys.routines(sessionKey),
    queryFn: () => repo.listRoutines({}),
  });
  const today = useQuery({
    queryKey: workoutKeys.today(sessionKey),
    queryFn: () => repo.getWorkoutToday({}),
  });
  const canStart = today.data != null && today.data.sessions.length === 0;

  return (
    <div className="workout-stack">
      <div className="routine-list-head">
        <p className="lede">
          Your plans stay personal. Exercises come from the shared household
          library.
        </p>
        <Button render={<Link to="/workouts/routines/new" />}>
          <Plus data-icon="inline-start" />
          New routine
        </Button>
      </div>
      {routines.isPending ? (
        <p>Loading routines…</p>
      ) : (routines.data?.items ?? []).length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No routines yet</EmptyTitle>
            <EmptyDescription>
              Save a plan, then start it from Overview.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link to="/workouts/routines/new" />}>
              New routine
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        (routines.data?.items ?? []).map((routine) => (
          <Card key={routine.id}>
            <CardHeader>
              <CardTitle>{routine.name}</CardTitle>
              <CardDescription>
                {routine.daysPerWeek} days per week
              </CardDescription>
            </CardHeader>
            <CardContent className="workout-routine-groups">
              {routine.groups.map((group) => (
                <p key={group.id}>
                  {group.exercises
                    .map(
                      (item) =>
                        `${item.name} · ${item.plannedSets}×${formatPlan(item)}`,
                    )
                    .join(" + ")}
                </p>
              ))}
            </CardContent>
            <CardFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  void navigate({
                    to: `/workouts/routines/${routine.id}/edit`,
                  })
                }
              >
                Edit
              </Button>
              {canStart && (
                <Button
                  type="button"
                  onClick={() =>
                    void navigate({ to: `/workouts/start/${routine.id}` })
                  }
                >
                  Start
                </Button>
              )}
            </CardFooter>
          </Card>
        ))
      )}
    </div>
  );
}
