import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CookingPot } from "lucide-react";
import { Badge } from "@house/ui/components/badge";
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
import { minutesLabel } from "./recipe-card";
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
};

export function RecipeBookView({ sessionKey }: { sessionKey: string }) {
  const repo = repository(sessionKey);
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
      }));
    },
  });
  const items = recipes.data ?? [];

  return (
    <div className="kitchen-stack">
      <div className="kitchen-header">
        <h1>Kitchen</h1>
        <Button render={<Link to="/kitchen/add" />}>Add recipe</Button>
      </div>
      <p className="lede">
        This recipe book is shared. Anyone in the household can add or search
        recipes.
      </p>
      <Input
        aria-label="Search recipes"
        placeholder="Search recipes"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {recipes.isPending ? (
        <p>Loading recipes…</p>
      ) : recipes.isError ? (
        <p role="alert">Couldn’t load the recipe book.</p>
      ) : items.length === 0 ? (
        <Empty className="border border-dashed bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CookingPot />
            </EmptyMedia>
            <EmptyTitle>
              {searching ? "No matching recipes" : "No recipes yet"}
            </EmptyTitle>
            <EmptyDescription>
              {searching
                ? "Try a shorter name or ingredient."
                : "Add a recipe from a link or paste."}
            </EmptyDescription>
          </EmptyHeader>
          {searching ? null : (
            <EmptyContent>
              <Button render={<Link to="/kitchen/add" />}>Add recipe</Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <ul className="kitchen-list">
          {items.map((item) => {
            const timing = minutesLabel(item.prepMinutes, item.cookMinutes);
            return (
              <li key={item.id}>
                <Link
                  to={`/kitchen/recipes/${item.id}`}
                  className="recipe-link kitchen-list-item"
                >
                  <RecipePhoto
                    sessionKey={sessionKey}
                    recipe={item}
                    alt=""
                    className="kitchen-list-photo"
                  />
                  <div className="kitchen-list-copy">
                    <strong>{item.title}</strong>
                    {item.summary ? <p>{item.summary}</p> : null}
                    {timing || item.servings ? (
                      <p className="kitchen-book-meta">
                        {[
                          timing,
                          item.servings ? `${item.servings} servings` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    ) : null}
                    {item.tags.length ? (
                      <div className="recipe-tags">
                        {item.tags.map((tag) => (
                          <Badge key={tag} variant="secondary">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
