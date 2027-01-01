import { Module } from "@nestjs/common";
import { SettingsModule } from "../settings/settings.module";
import { ChoresOrpcController } from "./application/controllers/chores.orpc.controller";
import { ApplyChoresPreviewCommandHandler } from "./application/cqrs/commands/apply-chores-preview.command";
import { GetChoreBoardQueryHandler } from "./application/cqrs/queries/get-chore-board.query";
import { ListTodosQueryHandler } from "./application/cqrs/queries/list-todos.query";
import { ChoresService } from "./application/services/chores.service";
import { ChoresTool } from "./application/tools/chores.tool";
import { ChoreCompletionRepositoryPort } from "./domain/ports/chore-completion-repository.port";
import { ChoreRepositoryPort } from "./domain/ports/chore-repository.port";
import { ChoreUnitOfWorkPort } from "./domain/ports/chore-unit-of-work.port";
import { TodoRepositoryPort } from "./domain/ports/todo-repository.port";
import { ChoreScheduleDomainService } from "./domain/services/chore-schedule.service";
import { DrizzleChoreAdapter } from "./infra/adapters/drizzle-chore.adapter";
import { DrizzleChoreCompletionAdapter } from "./infra/adapters/drizzle-chore-completion.adapter";
import { DrizzleChoreUnitOfWorkAdapter } from "./infra/adapters/drizzle-chore-unit-of-work.adapter";
import { DrizzleTodoAdapter } from "./infra/adapters/drizzle-todo.adapter";

@Module({
  imports: [SettingsModule],
  controllers: [ChoresOrpcController],
  providers: [
    ChoreScheduleDomainService,
    { provide: ChoreRepositoryPort, useClass: DrizzleChoreAdapter },
    {
      provide: ChoreCompletionRepositoryPort,
      useClass: DrizzleChoreCompletionAdapter,
    },
    { provide: TodoRepositoryPort, useClass: DrizzleTodoAdapter },
    { provide: ChoreUnitOfWorkPort, useClass: DrizzleChoreUnitOfWorkAdapter },
    ChoresService,
    ChoresTool,
    ApplyChoresPreviewCommandHandler,
    GetChoreBoardQueryHandler,
    ListTodosQueryHandler,
  ],
  exports: [
    ApplyChoresPreviewCommandHandler,
    GetChoreBoardQueryHandler,
    ListTodosQueryHandler,
  ],
})
export class ChoresModule {}

export function registerChoresModule() {
  return ChoresModule;
}
