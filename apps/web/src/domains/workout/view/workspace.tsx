import { useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Dumbbell, Library } from "lucide-react";
import { Button } from "@house/ui/components/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@house/ui/components/tabs";
import {
  workoutViews,
  type HouseholdVm,
  type WorkoutView,
} from "../../../view-model";
import { repository } from "../../../model";
import { workoutKeys } from "../model";
import { ActivityLogDialog } from "./activity-log";
import { LibraryView } from "./library";
import { OverviewView } from "./overview";
import { RoutineBuilderView } from "./routine-builder";
import { RoutinesView } from "./routines";
import { LiveSessionView, RecapView, StartView } from "./session";
import { StartWorkoutDialog } from "./start-dialog";

const workoutViewIcons: Record<WorkoutView, typeof Dumbbell> = {
  overview: CalendarDays,
  routines: Dumbbell,
  library: Library,
};

export function WorkoutWorkspace({
  vm,
  sessionKey,
}: {
  vm: HouseholdVm;
  sessionKey: string;
}) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const today = useQuery({
    queryKey: workoutKeys.today(sessionKey),
    queryFn: () => repository(sessionKey).getWorkoutToday({}),
  });
  const [picking, setPicking] = useState(false);
  const [logging, setLogging] = useState(false);
  if (path.startsWith("/workouts/session/") && path.endsWith("/recap")) {
    return <RecapView sessionKey={sessionKey} id={path.split("/")[3] ?? ""} />;
  }
  if (path.startsWith("/workouts/session/")) {
    return (
      <LiveSessionView sessionKey={sessionKey} id={path.split("/")[3] ?? ""} />
    );
  }
  if (path.startsWith("/workouts/start/")) {
    return (
      <StartView sessionKey={sessionKey} routineId={path.split("/")[3] ?? ""} />
    );
  }
  if (path === "/workouts/routines/new") {
    return <RoutineBuilderView sessionKey={sessionKey} />;
  }
  if (path.startsWith("/workouts/routines/") && path.endsWith("/edit")) {
    return (
      <RoutineBuilderView
        sessionKey={sessionKey}
        routineId={path.split("/")[3] ?? ""}
      />
    );
  }
  const active = vm.workoutView ?? "overview";
  const inProgress = today.data?.sessions.find(
    (session) => session.status === "in_progress",
  );
  const trainedToday = (today.data?.sessions.length ?? 0) > 0;
  return (
    <section className="workout">
      <div className="workout-page-head">
        <div className="workout-hero">
          <h1>Workouts</h1>
          <div className="workout-hero-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLogging(true)}
            >
              Log activity
            </Button>
            {inProgress ? (
              <Button
                type="button"
                onClick={() =>
                  void navigate({ to: `/workouts/session/${inProgress.id}` })
                }
              >
                Continue
              </Button>
            ) : (
              <Button
                type="button"
                disabled={!today.data || trainedToday}
                onClick={() => setPicking(true)}
              >
                Start workout
              </Button>
            )}
          </div>
        </div>
        <Tabs
          value={active}
          onValueChange={(value) => vm.openWorkoutView(value as WorkoutView)}
        >
          <TabsList>
            {workoutViews.map(({ view, label }) => {
              const Icon = workoutViewIcons[view];
              return (
                <TabsTrigger key={view} value={view}>
                  <Icon />
                  {label}
                </TabsTrigger>
              );
            })}
          </TabsList>
          <TabsContent value="overview">
            <OverviewView sessionKey={sessionKey} />
          </TabsContent>
          <TabsContent value="routines">
            <RoutinesView sessionKey={sessionKey} />
          </TabsContent>
          <TabsContent value="library">
            <LibraryView sessionKey={sessionKey} />
          </TabsContent>
        </Tabs>
      </div>
      {today.data && (
        <StartWorkoutDialog
          open={picking}
          onOpenChange={setPicking}
          routines={today.data.routines}
        />
      )}
      <ActivityLogDialog
        sessionKey={sessionKey}
        open={logging}
        onOpenChange={setLogging}
      />
    </section>
  );
}
