import { Inject, Injectable } from "@nestjs/common";
import type {
  Input,
  Preview,
  Settings,
  SettingsOperation,
} from "@house/contract";
import {
  StagePreviewCommand,
  StagePreviewCommandHandler,
} from "../../../previews/application/cqrs/commands/stage-preview.command";
import { MemberSettingsAggregate } from "../../domain/aggregates/member-settings.aggregate";
import { MemberSeatNotFoundError } from "../../domain/errors/settings.error";
import { MemberSettingsRepositoryPort } from "../../domain/ports/member-settings-repository.port";
import { SettingsConfigurationDomainService } from "../../domain/services/settings-configuration.service";
import { toSettingsContract } from "../mappers/member-settings.mapper";

export type PreviewableSettingsOperation = Exclude<
  SettingsOperation,
  "getSettings"
>;

export interface SettingsSessionScope {
  readonly seat: number;
  readonly key: string;
}

@Injectable()
export class MemberSettingsService {
  constructor(
    @Inject(MemberSettingsRepositoryPort)
    private readonly repository: MemberSettingsRepositoryPort,
    @Inject(SettingsConfigurationDomainService)
    private readonly configuration: SettingsConfigurationDomainService,
    @Inject(StagePreviewCommandHandler)
    private readonly stagePreview: StagePreviewCommandHandler,
  ) {}

  async getSettings(seat: number): Promise<Settings> {
    const aggregate = await this.loadSeat(seat);
    return toSettingsContract(aggregate);
  }

  async updatePreferences(
    scope: SettingsSessionScope,
    input: Input<"updatePreferences">,
  ): Promise<Preview> {
    const current = await this.loadSeat(scope.seat);
    const change = this.configuration.previewPreferences(current, input);
    return this.stagePreview.execute(
      new StagePreviewCommand({
        seat: scope.seat,
        sessionKey: scope.key,
        domain: "settings",
        action: "saveSettings",
        payload: change.nextAggregate.data,
        expectedRevision: current.revision,
        title: change.title,
        changes: change.changes,
      }),
    );
  }

  async updateReminders(
    scope: SettingsSessionScope,
    input: Input<"updateReminders">,
  ): Promise<Preview> {
    const current = await this.loadSeat(scope.seat);
    const change = this.configuration.previewReminders(current, input);
    return this.stagePreview.execute(
      new StagePreviewCommand({
        seat: scope.seat,
        sessionKey: scope.key,
        domain: "settings",
        action: "saveSettings",
        payload: change.nextAggregate.data,
        expectedRevision: current.revision,
        title: change.title,
        changes: change.changes,
      }),
    );
  }

  stageOperation<K extends PreviewableSettingsOperation>(
    scope: SettingsSessionScope,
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
    }
  }

  async applyStagedPreview(
    seat: number,
    expectedRevision: number,
    payload: unknown,
  ): Promise<void> {
    const nextAggregate = MemberSettingsAggregate.create({
      seat,
      revision: expectedRevision,
      data: payload,
    });
    await this.repository.save(nextAggregate, expectedRevision);
  }

  private async loadSeat(seat: number): Promise<MemberSettingsAggregate> {
    const aggregate = await this.repository.findOne({ where: { seat } });
    if (!aggregate) throw new MemberSeatNotFoundError(seat);
    return aggregate;
  }
}
