import { Inject, Injectable } from "@nestjs/common";
import type {
  ChatImage,
  ImportRecipeInput,
  Input,
  Preview,
  Recipe,
  RecipeCard,
  RecipeSummary,
  SaveRecipeInput,
} from "@house/contract";
import { decodeChatImage } from "../../../../shared/chat-image";
import { createUlid } from "../../../../shared/ddd/ulid";
import type { Session } from "../../../identity/domain/entities/session.entity";
import {
  StagePreviewCommand,
  StagePreviewCommandHandler,
} from "../../../previews/application/cqrs/commands/stage-preview.command";
import { KitchenRecipeEntity } from "../../domain/entities/kitchen-recipe.entity";
import {
  KitchenImportFailedError,
  KitchenRecipeNotFoundError,
  KitchenRuleViolationError,
} from "../../domain/errors/kitchen.error";
import { KitchenRecipeRepositoryPort } from "../../domain/ports/kitchen-recipe-repository.port";
import { RecipeDraftPort } from "../../domain/ports/recipe-draft.port";
import { RecipeSourcePort } from "../../domain/ports/recipe-source.port";
import { RecipeDocumentDomainService } from "../../domain/services/recipe-document.service";
import {
  nameKey,
  type RecipePhotoRecord,
} from "../../domain/types/kitchen.types";
import {
  toChatImage,
  toRecipeCardContract,
  toRecipeContract,
  toRecipeSummaryContract,
} from "../mappers/kitchen.mapper";

export type KitchenSessionScope = {
  readonly seat: number;
  readonly key: string;
};

type StagedKitchenPayload = {
  readonly recipe: SaveRecipeInput & {
    id: string;
    createdBySeat: number;
    photo?: ChatImage;
    clearPhoto?: boolean;
  };
};

@Injectable()
export class KitchenService {
  constructor(
    @Inject(KitchenRecipeRepositoryPort)
    private readonly recipes: KitchenRecipeRepositoryPort,
    @Inject(RecipeSourcePort)
    private readonly sources: RecipeSourcePort,
    @Inject(RecipeDraftPort)
    private readonly drafts: RecipeDraftPort,
    @Inject(RecipeDocumentDomainService)
    private readonly documents: RecipeDocumentDomainService,
    @Inject(StagePreviewCommandHandler)
    private readonly stagePreview: StagePreviewCommandHandler,
  ) {}

  async list(input: Input<"listRecipes">): Promise<{
    items: RecipeSummary[];
    nextCursor?: string;
  }> {
    const page = await this.recipes.findMany({
      where: input.query ? { query: input.query } : undefined,
      cursor: input.cursor,
      limit: input.limit,
    });
    return {
      items: page.items.map((item) => toRecipeSummaryContract(item.snapshot())),
      ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
    };
  }

  async get(
    input: Input<"getRecipe">,
    options: { includePhoto?: boolean } = {},
  ): Promise<Recipe> {
    const entity = input.id
      ? await this.recipes.findOne({ where: { id: input.id } })
      : await this.recipes.findOne({
          where: { nameKey: nameKey(input.title ?? "") },
        });
    if (!entity) throw new KitchenRecipeNotFoundError();
    return toRecipeContract(entity.snapshot(), {
      includePhoto: options.includePhoto ?? false,
    });
  }

  async getPhoto(input: { id: string }): Promise<{ photo: ChatImage | null }> {
    const entity = await this.recipes.findOne({ where: { id: input.id } });
    if (!entity) throw new KitchenRecipeNotFoundError();
    return { photo: entity.photo ? toChatImage(entity.photo) : null };
  }

  async search(input: Input<"searchRecipes">): Promise<{ items: Recipe[] }> {
    const page = await this.recipes.findMany({
      where: { query: input.query, ranked: true },
      limit: 8,
    });
    return {
      items: page.items.map((item) => toRecipeContract(item.snapshot())),
    };
  }

  async importRecipe(input: ImportRecipeInput): Promise<RecipeCard> {
    const image = input.image ? this.decodeImage(input.image) : undefined;
    if (input.url) {
      const page = await this.sources.fetch(input.url);
      const jsonLd = this.documents.extractJsonLdRecipe(page.html);
      if (jsonLd) {
        return toRecipeCardContract({
          ...jsonLd,
          sourceUrl: jsonLd.sourceUrl ?? page.url,
          sourceTitle: jsonLd.sourceTitle ?? page.title,
        });
      }
      const text = [input.text, this.documents.extractVisibleText(page.html)]
        .filter(Boolean)
        .join("\n\n");
      if (!text.trim() && !image) throw new KitchenImportFailedError();
      return toRecipeCardContract(
        await this.drafts.structure({
          ...(text.trim() ? { text } : {}),
          ...(image ? { image } : {}),
          sourceUrl: page.url,
          sourceTitle: page.title,
        }),
      );
    }
    if (!input.text && !image) {
      throw new KitchenRuleViolationError(
        "Paste a recipe link, the recipe text, or a recipe photo.",
      );
    }
    return toRecipeCardContract(
      await this.drafts.structure({
        ...(input.text ? { text: input.text } : {}),
        ...(image ? { image } : {}),
      }),
    );
  }

  private decodeImage(image: NonNullable<ImportRecipeInput["image"]>) {
    try {
      return decodeChatImage(image);
    } catch (error) {
      throw new KitchenRuleViolationError(
        error instanceof Error
          ? error.message
          : "Use a JPEG, PNG, or WebP photo.",
      );
    }
  }

  async saveRecipe(
    scope: KitchenSessionScope,
    input: SaveRecipeInput,
  ): Promise<Preview> {
    const existing = input.id
      ? await this.recipes.findOne({ where: { id: input.id } })
      : await this.recipes.findOne({
          where: { nameKey: nameKey(input.title) },
        });
    if (input.id && !existing) throw new KitchenRecipeNotFoundError();
    if (!input.id && existing) {
      throw new KitchenRuleViolationError(
        "A recipe with that title is already in the book. Open it to update it.",
      );
    }
    if (existing) {
      const clash = await this.recipes.findOne({
        where: { nameKey: nameKey(input.title) },
      });
      if (clash && clash.id !== existing.id) {
        throw new KitchenRuleViolationError(
          "A recipe with that title is already in the book.",
        );
      }
    }
    const id = existing?.id ?? createUlid();
    const createdBySeat = existing?.createdBySeat ?? scope.seat;
    const photo = this.resolvePhoto(input, existing?.snapshot().photo ?? null);
    const next = KitchenRecipeEntity.create({
      revision: existing?.revision ?? 0,
      recipe: this.toEntityInput(
        id,
        createdBySeat,
        input,
        existing?.snapshot(),
        photo,
      ),
    });
    const card = toRecipeCardContract(next.snapshot(), { includePhoto: true });
    return this.stagePreview.execute(
      new StagePreviewCommand({
        seat: scope.seat,
        sessionKey: scope.key,
        domain: "kitchen",
        action: "saveRecipe",
        payload: {
          recipe: {
            ...input,
            id,
            createdBySeat,
            ...(photo ? { photo } : {}),
            ...(input.clearPhoto ? { clearPhoto: true } : {}),
          },
        } satisfies StagedKitchenPayload,
        expectedRevision: existing?.revision ?? 0,
        title: existing ? `Update ${next.title}` : `Save ${next.title}`,
        changes: this.previewChanges(existing?.snapshot(), next.snapshot()),
        recipe: card,
      }),
    );
  }

  async saveFromSession(
    session: Session,
    input: SaveRecipeInput,
  ): Promise<Preview> {
    return this.saveRecipe({ seat: session.seat, key: session.key }, input);
  }

  async applyStagedPreview(
    seat: number,
    expectedRevision: number,
    payload: unknown,
  ): Promise<void> {
    const staged = payload as StagedKitchenPayload;
    if (!staged?.recipe?.id) {
      throw new KitchenRuleViolationError("That recipe preview is invalid.");
    }
    const existing = await this.recipes.findOne({
      where: { id: staged.recipe.id },
    });
    const entity = KitchenRecipeEntity.create({
      revision: expectedRevision,
      recipe: this.toEntityInput(
        staged.recipe.id,
        staged.recipe.createdBySeat ?? seat,
        staged.recipe,
        existing?.snapshot(),
        this.resolvePhoto(staged.recipe, existing?.snapshot().photo ?? null),
      ),
    });
    await this.recipes.save(entity, expectedRevision);
  }

  private resolvePhoto(
    input: SaveRecipeInput,
    existing: RecipePhotoRecord | null,
  ): RecipePhotoRecord | null {
    if (input.clearPhoto) return null;
    if (!input.photo) return existing;
    const decoded = this.decodeImage(input.photo);
    return {
      mediaType: decoded.mediaType,
      data: input.photo.data,
    };
  }

  private toEntityInput(
    id: string,
    createdBySeat: number,
    input: SaveRecipeInput,
    existing: ReturnType<KitchenRecipeEntity["snapshot"]> | undefined,
    photo: RecipePhotoRecord | null,
  ) {
    return {
      id,
      title: input.title,
      summary: input.summary ?? existing?.summary ?? "",
      servings: input.servings ?? existing?.servings ?? null,
      prepMinutes: input.prepMinutes ?? existing?.prepMinutes ?? null,
      cookMinutes: input.cookMinutes ?? existing?.cookMinutes ?? null,
      ingredients: input.ingredients,
      steps: input.steps,
      tags: input.tags ?? existing?.tags ?? [],
      sourceUrl: input.sourceUrl ?? existing?.sourceUrl ?? null,
      sourceTitle: input.sourceTitle ?? existing?.sourceTitle ?? null,
      notes: input.notes ?? existing?.notes ?? "",
      hasPhoto: Boolean(photo),
      photo,
      createdBySeat,
    };
  }

  private previewChanges(
    before: ReturnType<KitchenRecipeEntity["snapshot"]> | undefined,
    after: ReturnType<KitchenRecipeEntity["snapshot"]>,
  ): Preview["changes"] {
    const rows: Preview["changes"] = [
      {
        label: "Title",
        before: before?.title ?? "",
        after: after.title,
      },
      {
        label: "Ingredients",
        before: before
          ? before.ingredients.map((item) => item.item).join(", ")
          : "",
        after: after.ingredients.map((item) => item.item).join(", "),
      },
      {
        label: "Steps",
        before: before ? String(before.steps.length) : "",
        after: String(after.steps.length),
      },
    ];
    if (
      (before?.hasPhoto ?? false) !== after.hasPhoto ||
      before?.photo?.data !== after.photo?.data
    ) {
      rows.push({
        label: "Photo",
        before: before?.hasPhoto ? "Photo saved" : "",
        after: after.hasPhoto ? "Photo saved" : "No photo",
      });
    }
    return rows;
  }
}
