import type { WhereUnique } from "../../../../shared/ddd/repository-query.types";
import type { CheckinSendEntity } from "../entities/checkin-send.entity";
import type { CheckinSlot } from "../types/checkin.types";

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
  ): Promise<CheckinSendEntity | null>;
  abstract save(entity: CheckinSendEntity): Promise<boolean>;
}
