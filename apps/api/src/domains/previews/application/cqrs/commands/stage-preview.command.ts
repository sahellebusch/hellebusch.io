import { Inject, Injectable } from "@nestjs/common";
import type { Preview, RecipeCard } from "@house/contract";
import { Command } from "../../../../../shared/ddd/cqrs";
import type { PreviewDomain } from "../../../domain/ports/pending-preview.port";
import { PreviewVaultService } from "../../services/preview-vault.service";

export class StagePreviewCommand extends Command<Preview> {
  readonly seat: number;
  readonly sessionKey: string;
  readonly domain: PreviewDomain;
  readonly action: string;
  readonly payload: unknown;
  readonly expectedRevision: number;
  readonly title: string;
  readonly changes: Preview["changes"];
  readonly recipe?: RecipeCard;

  constructor(props: {
    seat: number;
    sessionKey: string;
    domain: PreviewDomain;
    action: string;
    payload: unknown;
    expectedRevision: number;
    title: string;
    changes: Preview["changes"];
    recipe?: RecipeCard;
  }) {
    super();
    this.seat = props.seat;
    this.sessionKey = props.sessionKey;
    this.domain = props.domain;
    this.action = props.action;
    this.payload = props.payload;
    this.expectedRevision = props.expectedRevision;
    this.title = props.title;
    this.changes = props.changes;
    this.recipe = props.recipe;
  }
}

@Injectable()
export class StagePreviewCommandHandler {
  constructor(
    @Inject(PreviewVaultService)
    private readonly vault: PreviewVaultService,
  ) {}

  execute(command: StagePreviewCommand): Preview {
    return this.vault.stage(command);
  }
}
