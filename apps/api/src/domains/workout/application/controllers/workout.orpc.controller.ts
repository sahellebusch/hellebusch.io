import { Controller, Inject } from "@nestjs/common";
import { Implement, implement } from "@orpc/nest";
import { contract } from "@house/contract";
import { MemberSession } from "../../../identity/application/services/household-access.guard";
import type { Session } from "../../../identity/domain/entities/session.entity";
import { WorkoutService } from "../services/workout.service";

@Controller()
export class WorkoutOrpcController {
  constructor(
    @Inject(WorkoutService)
    private readonly workout: WorkoutService,
  ) {}

  @Implement(contract.saveExercise)
  saveExercise(@MemberSession() session: Session) {
    return implement(contract.saveExercise).handler(({ input }) =>
      this.workout.saveExercise(session, input),
    );
  }

  @Implement(contract.saveRoutine)
  saveRoutine(@MemberSession() session: Session) {
    return implement(contract.saveRoutine).handler(({ input }) =>
      this.workout.saveRoutine(session, input),
    );
  }

  @Implement(contract.updateWorkoutPreferences)
  updateWorkoutPreferences(@MemberSession() session: Session) {
    return implement(contract.updateWorkoutPreferences).handler(({ input }) =>
      this.workout.updatePreferences(session, input),
    );
  }

  @Implement(contract.getWorkoutFacts)
  getWorkoutFacts(@MemberSession() session: Session) {
    return implement(contract.getWorkoutFacts).handler(({ input }) =>
      this.workout.getFacts(session.seat, input),
    );
  }

  @Implement(contract.suggestProgression)
  suggestProgression(@MemberSession() session: Session) {
    return implement(contract.suggestProgression).handler(({ input }) =>
      this.workout.suggestProgression(session.seat, input),
    );
  }

  @Implement(contract.listExercises)
  listExercises(@MemberSession() session: Session) {
    return implement(contract.listExercises).handler(({ input }) =>
      this.workout.listExercises(session, input.query),
    );
  }

  @Implement(contract.listRoutines)
  listRoutines(@MemberSession() session: Session) {
    return implement(contract.listRoutines).handler(() =>
      this.workout.listRoutines(session.seat),
    );
  }

  @Implement(contract.getWorkoutToday)
  getWorkoutToday(@MemberSession() session: Session) {
    return implement(contract.getWorkoutToday).handler(() =>
      this.workout.getToday(session.seat),
    );
  }

  @Implement(contract.getWorkoutPreferences)
  getWorkoutPreferences(@MemberSession() session: Session) {
    return implement(contract.getWorkoutPreferences).handler(() =>
      this.workout.getPreferences(session.seat),
    );
  }

  @Implement(contract.listWorkoutHistory)
  listWorkoutHistory(@MemberSession() session: Session) {
    return implement(contract.listWorkoutHistory).handler(({ input }) =>
      this.workout.listHistory(session.seat, input),
    );
  }

  @Implement(contract.getSession)
  getSession(@MemberSession() session: Session) {
    return implement(contract.getSession).handler(({ input }) =>
      this.workout.getSession(session.seat, input.id),
    );
  }

  @Implement(contract.getSessionRecap)
  getSessionRecap(@MemberSession() session: Session) {
    return implement(contract.getSessionRecap).handler(({ input }) =>
      this.workout.getSessionRecap(session.seat, input.id),
    );
  }

  @Implement(contract.getWeeklyRecap)
  getWeeklyRecap(@MemberSession() session: Session) {
    return implement(contract.getWeeklyRecap).handler(({ input }) =>
      this.workout.getWeeklyRecap(session.seat, input.weekStart),
    );
  }

  @Implement(contract.listHouseholdCalendar)
  listHouseholdCalendar(@MemberSession() session: Session) {
    return implement(contract.listHouseholdCalendar).handler(({ input }) =>
      this.workout.listHouseholdCalendar(session.seat, input),
    );
  }

  @Implement(contract.listActivityNames)
  listActivityNames(@MemberSession() session: Session) {
    return implement(contract.listActivityNames).handler(() =>
      this.workout.listActivityNames(session.seat),
    );
  }

  @Implement(contract.getSuggestion)
  getSuggestion(@MemberSession() session: Session) {
    return implement(contract.getSuggestion).handler(({ input }) =>
      this.workout.getSuggestion(session.seat, input.id),
    );
  }

  @Implement(contract.startSession)
  startSession(@MemberSession() session: Session) {
    return implement(contract.startSession).handler(({ input }) =>
      this.workout.startSession(session.seat, input.routineId),
    );
  }

  @Implement(contract.acceptSuggestion)
  acceptSuggestion(@MemberSession() session: Session) {
    return implement(contract.acceptSuggestion).handler(({ input }) =>
      this.workout.acceptSuggestion(session.seat, input),
    );
  }

  @Implement(contract.discardSuggestion)
  discardSuggestion(@MemberSession() session: Session) {
    return implement(contract.discardSuggestion).handler(({ input }) =>
      this.workout.discardSuggestion(session.seat, input.id),
    );
  }

  @Implement(contract.updateSession)
  updateSession(@MemberSession() session: Session) {
    return implement(contract.updateSession).handler(({ input }) =>
      this.workout.updateSession(session.seat, input),
    );
  }

  @Implement(contract.logSet)
  logSet(@MemberSession() session: Session) {
    return implement(contract.logSet).handler(({ input }) =>
      this.workout.logSet(session.seat, input),
    );
  }

  @Implement(contract.updateSet)
  updateSet(@MemberSession() session: Session) {
    return implement(contract.updateSet).handler(({ input }) =>
      this.workout.updateSet(session.seat, input),
    );
  }

  @Implement(contract.reclassifySet)
  reclassifySet(@MemberSession() session: Session) {
    return implement(contract.reclassifySet).handler(({ input }) =>
      this.workout.reclassifySet(session.seat, input),
    );
  }

  @Implement(contract.finalizeSession)
  finalizeSession(@MemberSession() session: Session) {
    return implement(contract.finalizeSession).handler(({ input }) =>
      this.workout.finalizeSession(session, input.id),
    );
  }

  @Implement(contract.logActivity)
  logActivity(@MemberSession() session: Session) {
    return implement(contract.logActivity).handler(({ input }) =>
      this.workout.logActivity(session.seat, input),
    );
  }
}
