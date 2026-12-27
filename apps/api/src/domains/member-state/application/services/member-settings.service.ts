import { Inject, Injectable } from "@nestjs/common";
import type { Input, Operation, Preview, Settings } from "@house/contract";
import type { MemberStateAggregate } from "../../domain/aggregates/member-state.aggregate";
import { MemberSeatNotFoundError } from "../../domain/errors/member-state.error";
import { MemberStateRepositoryPort } from "../../domain/ports/member-state-repository.port";
import { MemberConfigurationDomainService } from "../../domain/services/configuration.service";
import {
  MemberPreviewService,
  type SessionScope,
} from "./member-preview.service";

export type PreviewableOperation = Exclude<Operation, "getSettings">;

@Injectable()
export class MemberSettingsService {
  constructor(
    @Inject(MemberStateRepositoryPort)
    private readonly repository: MemberStateRepositoryPort,
    @Inject(MemberConfigurationDomainService)
    private readonly configuration: MemberConfigurationDomainService,
    @Inject(MemberPreviewService)
    private readonly previews: MemberPreviewService,
  ) {}

  async getSettings(scope: { seat: number }): Promise<Settings> {
    const aggregate = await this.loadSeat(scope.seat);
    return aggregate.data;
  }

  async updatePreferences(
    scope: SessionScope,
    input: Input<"updatePreferences">,
  ): Promise<Preview> {
    const aggregate = await this.loadSeat(scope.seat);
    return this.previews.stage(
      scope,
      this.configuration.previewPreferences(aggregate, input),
    );
  }

  async updateReminders(
    scope: SessionScope,
    input: Input<"updateReminders">,
  ): Promise<Preview> {
    const aggregate = await this.loadSeat(scope.seat);
    return this.previews.stage(
      scope,
      this.configuration.previewReminders(aggregate, input),
    );
  }

  async saveCycle(
    scope: SessionScope,
    input: Input<"saveCycle">,
  ): Promise<Preview> {
    const aggregate = await this.loadSeat(scope.seat);
    return this.previews.stage(
      scope,
      this.configuration.previewSaveCycle(aggregate, input),
    );
  }

  async endCycle(
    scope: SessionScope,
    input: Input<"endCycle">,
  ): Promise<Preview> {
    const aggregate = await this.loadSeat(scope.seat);
    return this.previews.stage(
      scope,
      this.configuration.previewEndCycle(aggregate, input),
    );
  }

  async saveItem(
    scope: SessionScope,
    input: Input<"saveItem">,
  ): Promise<Preview> {
    const aggregate = await this.loadSeat(scope.seat);
    return this.previews.stage(
      scope,
      this.configuration.previewSaveItem(aggregate, input),
    );
  }

  async saveMix(
    scope: SessionScope,
    input: Input<"saveMix">,
  ): Promise<Preview> {
    const aggregate = await this.loadSeat(scope.seat);
    return this.previews.stage(
      scope,
      this.configuration.previewSaveMix(aggregate, input),
    );
  }

  stageOperation<K extends PreviewableOperation>(
    scope: SessionScope,
    operation: K,
    input: Input<K>,
  ): Promise<Preview> {
    switch (operation) {
      case "updatePreferences":
        return this.updatePreferences(
          scope,
          input as Input<"updatePreferences">,
        );
      case "updateReminders":
        return this.updateReminders(scope, input as Input<"updateReminders">);
      case "saveCycle":
        return this.saveCycle(scope, input as Input<"saveCycle">);
      case "endCycle":
        return this.endCycle(scope, input as Input<"endCycle">);
      case "saveItem":
        return this.saveItem(scope, input as Input<"saveItem">);
      case "saveMix":
        return this.saveMix(scope, input as Input<"saveMix">);
    }
  }

  decide(scope: SessionScope, id: string, confirm: boolean): Promise<Settings> {
    return this.previews.decide(scope, id, confirm);
  }

  private async loadSeat(seat: number): Promise<MemberStateAggregate> {
    const aggregate = await this.repository.findOne({ where: { seat } });
    if (!aggregate) throw new MemberSeatNotFoundError(seat);
    return aggregate;
  }
}
