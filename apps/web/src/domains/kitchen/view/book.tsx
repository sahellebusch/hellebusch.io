import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { CookingPot, Plus, Search } from "lucide-react";
import { Button } from "@house/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@house/ui/components/empty";
import { Input } from "@house/ui/components/input";
import { repository } from "../../../model";
import { kitchenKeys } from "../model";
import { RecipeDetailView } from "./detail";
import { recipeCountLine } from "./recipe-card";
import { RecipePhoto } from "./recipe-photo";

type BookItem = {
  id: string;
  title: string;
  summary?: string;
  servings?: number;
  prepMinutes?: number;
  cookMinutes?: number;
  tags: string[];
  hasPhoto: boolean;
  ingredientCount: number;
  stepCount: number;
};

export function RecipeBookView({
  sessionKey,
  recipeId,
}: {
  sessionKey: string;
  recipeId?: string;
}) {
  const repo = repository(sessionKey);
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const searching = Boolean(query.trim());
  const recipes = useQuery({
    queryKey: kitchenKeys.recipes(sessionKey, query),
    queryFn: async (): Promise<BookItem[]> => {
      if (query.trim()) {
        const found = await repo.searchRecipes({ query: query.trim() });
        return found.items.map((item) => ({
          id: item.id,
          title: item.title,
          summary: item.summary,
          servings: item.servings,
          prepMinutes: item.prepMinutes,
          cookMinutes: item.cookMinutes,
          tags: item.tags ?? [],
          hasPhoto: item.hasPhoto,
          ingredientCount: item.ingredients.length,
          stepCount: item.steps.length,
        }));
      }
      const listed = await repo.listRecipes({});
      return listed.items.map((item) => ({
        id: item.id,
        title: item.title,
        summary: item.summary,
        servings: item.servings,
        prepMinutes: item.prepMinutes,
        cookMinutes: item.cookMinutes,
        tags: item.tags,
        hasPhoto: item.hasPhoto,
        ingredientCount: item.ingredientCount,
        stepCount: item.stepCount,
      }));
    },
  });
  const items = recipes.data ?? [];
  const selectedId = recipeId ?? items[0]?.id;

  return (
    <div className="kitchen-stack">
      <div className="kitchen-header">
        <div>
          <h1>Kitchen</h1>
          <p className="lede">
            Shared household recipe book. Anyone in the household can add or
            edit recipes.
          </p>
        </div>
        <Button render={<Link to="/kitchen/add" />}>
          <Plus data-icon="inline-start" />
          Add recipe
        </Button>
      </div>
      {recipes.isPending ? (
        <p>Loading recipes…</p>
      ) : recipes.isError ? (
        <p role="alert">Couldn’t load the recipe book.</p>
      ) : items.length === 0 && !searching ? (
        <Empty className="border border-dashed bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CookingPot />
            </EmptyMedia>
            <EmptyTitle>No recipes yet</EmptyTitle>
            <EmptyDescription>
              Add a recipe from a link or paste.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link to="/kitchen/add" />}>Add recipe</Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="kitchen-book">
          <div className="kitchen-index">
            <div className="kitchen-search">
              <Search />
              <Input
                aria-label="Search recipes"
                placeholder="Search recipes..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            {items.length === 0 ? (
              <Empty className="border border-dashed bg-card">
                <EmptyHeader>
                  <EmptyTitle>No matching recipes</EmptyTitle>
                  <EmptyDescription>
                    Try a shorter name or ingredient.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <ul className="kitchen-list">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="kitchen-list-item"
                      data-active={item.id === selectedId || undefined}
                      onClick={() =>
                        void navigate({
                          to: "/kitchen/recipes/$recipeId",
                          params: { recipeId: item.id },
                        })
                      }
                    >
                      <RecipePhoto
                        sessionKey={sessionKey}
                        recipe={item}
                        alt=""
                        className="kitchen-list-photo"
                      />
                      <div className="kitchen-list-copy">
                        <strong>{item.title}</strong>
                        <p>
                          {recipeCountLine(
                            item.ingredientCount,
                            item.stepCount,
                          )}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="kitchen-detail-pane">
            {selectedId ? (
              <RecipeDetailView
                sessionKey={sessionKey}
                recipeId={selectedId}
                embedded
              />
            ) : (
              <p className="lede">Select a recipe to read it.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
