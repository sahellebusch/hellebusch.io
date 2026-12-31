import { useRouterState } from "@tanstack/react-router";
import { CalendarDays, Dumbbell, Library } from "lucide-react";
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
import { LibraryView } from "./library";
import { OverviewView } from "./overview";
import { RoutinesView } from "./routines";
import {
  LiveSessionView,
  RecapView,
  StartView,
  SuggestionView,
} from "./session";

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
  if (path.startsWith("/workouts/suggestion/")) {
    return (
      <SuggestionView sessionKey={sessionKey} id={path.split("/")[3] ?? ""} />
    );
  }
  const active = vm.workoutView ?? "overview";
  return (
    <section className="workout">
      <h1>Workouts</h1>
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
    </section>
  );
}
