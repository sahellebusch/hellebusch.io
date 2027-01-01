import { useRouterState } from "@tanstack/react-router";
import { AddRecipeView } from "./add";
import { RecipeBookView } from "./book";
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
  const recipeId = path.startsWith("/kitchen/recipes/")
    ? (path.split("/")[3] ?? "")
    : undefined;
  return (
    <section className="kitchen">
      <RecipeBookView sessionKey={sessionKey} recipeId={recipeId} />
    </section>
  );
}
