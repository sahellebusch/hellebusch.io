import { useQuery } from "@tanstack/react-query";
import type { RecipeCard as RecipeCardData } from "@house/contract";
import { CookingPot } from "lucide-react";
import { chatImageSrc } from "../../../chat-images";
import { repository } from "../../../model";
import { kitchenKeys } from "../model";

export function useRecipePhoto({
  sessionKey,
  recipe,
}: {
  sessionKey?: string;
  recipe: Pick<RecipeCardData, "id" | "hasPhoto" | "photo">;
}) {
  const embedded = recipe.photo;
  const photo = useQuery({
    queryKey: kitchenKeys.photo(sessionKey ?? "", recipe.id ?? ""),
    queryFn: async () => {
      const result = await repository(sessionKey).getRecipePhoto({
        id: recipe.id!,
      });
      return result.photo;
    },
    enabled: Boolean(sessionKey && recipe.id && recipe.hasPhoto && !embedded),
  });
  return embedded ?? photo.data ?? null;
}

export function RecipePhoto({
  sessionKey,
  recipe,
  alt,
  className,
}: {
  sessionKey?: string;
  recipe: Pick<RecipeCardData, "id" | "title" | "hasPhoto" | "photo">;
  alt: string;
  className?: string;
}) {
  const photo = useRecipePhoto({ sessionKey, recipe });
  if (photo) {
    return (
      <div className={className}>
        <img src={chatImageSrc(photo)} alt={alt} />
      </div>
    );
  }
  return (
    <div className={className} data-empty="true" aria-hidden="true">
      <CookingPot />
    </div>
  );
}
