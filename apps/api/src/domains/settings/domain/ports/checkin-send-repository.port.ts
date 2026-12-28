import type { WhereUnique } from "../../../../shared/ddd/repository-query.types";
import type { CheckinSendRecord, CheckinSlot } from "../types/checkin.types";

export type CheckinSendWhereUnique = WhereUnique<{
  seatDateSlot: {
    seat: number;
    localDate: string;
    slot: CheckinSlot;
  };
}>;

export type FindOneCheckinSendOptions = {
  where: CheckinSendWhereUnique;
};

export abstract class CheckinSendRepositoryPort {
  abstract findOne(
    options: FindOneCheckinSendOptions,
  ): Promise<CheckinSendRecord | null>;
  abstract save(record: CheckinSendRecord): Promise<boolean>;
}
