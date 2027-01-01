import type { ChoreEntity } from "../entities/chore.entity";
import type { ChoreCompletionEntity } from "../entities/chore-completion.entity";

export abstract class ChoreUnitOfWorkPort {
  abstract complete(
    chore: ChoreEntity,
    completion: ChoreCompletionEntity,
    expectedRevision: number,
  ): Promise<number>;
  abstract undo(
    chore: ChoreEntity,
    completionId: string,
    expectedRevision: number,
  ): Promise<number>;
}
