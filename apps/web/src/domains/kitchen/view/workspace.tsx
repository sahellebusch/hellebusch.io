import { useRouterState } from "@tanstack/react-router";
import { AddRecipeView } from "./add";
import { RecipeBookView } from "./book";
import { RecipeDetailView } from "./detail";
import { EditRecipeView } from "./edit";

export function KitchenWorkspace({ sessionKey }: { sessionKey: string }) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  if (path === "/kitchen/add") {
    return (
      <section className="kitchen">
        <AddRecipeView sessionKey={sessionKey} />
      </section>
    );
  }
  if (path.startsWith("/kitchen/recipes/") && path.endsWith("/edit")) {
    return (
      <section className="kitchen">
        <EditRecipeView
          sessionKey={sessionKey}
          recipeId={path.split("/")[3] ?? ""}
        />
      </section>
    );
  }
  if (path.startsWith("/kitchen/recipes/")) {
    return (
      <section className="kitchen">
        <RecipeDetailView
          sessionKey={sessionKey}
          recipeId={path.split("/")[3] ?? ""}
        />
      </section>
    );
  }
  return (
    <section className="kitchen">
      <RecipeBookView sessionKey={sessionKey} />
    </section>
  );
}
