import type { WhereUnique } from "../../../../shared/ddd/repository-query.types";
import type { Username } from "../contracts/household-roster";

export interface SeatCredential {
  readonly seat: number;
  readonly passwordHash: string;
}

export type CredentialWhereUnique = WhereUnique<{ seat: number }>;
export type FindOneCredentialOptions = { where: CredentialWhereUnique };

export abstract class CredentialRepositoryPort {
  abstract isReady(): Promise<boolean>;
  abstract initializeHousehold(hashes: Record<Username, string>): Promise<void>;
  abstract findOne(
    options: FindOneCredentialOptions,
  ): Promise<SeatCredential | null>;
}
