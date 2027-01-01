import type {
  RecipeCard as RecipeCardData,
  RecipeIngredient,
} from "@house/contract";
import { RecipePhoto } from "./recipe-photo";
import { Badge } from "@house/ui/components/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@house/ui/components/card";

export function minutesLabel(prep?: number, cook?: number) {
  const parts = [
    prep !== undefined ? `${prep} min prep` : "",
    cook !== undefined ? `${cook} min cook` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

function ingredientKey(ingredient: RecipeIngredient) {
  return [
    ingredient.quantity,
    ingredient.unit,
    ingredient.item,
    ingredient.note,
  ]
    .filter(Boolean)
    .join("|");
}

function amountLabel(ingredient: RecipeIngredient) {
  return [ingredient.quantity, ingredient.unit].filter(Boolean).join(" ");
}

function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function recipeFacts(recipe: RecipeCardData) {
  return [
    recipe.servings
      ? { label: "Servings", value: String(recipe.servings) }
      : null,
    recipe.prepMinutes !== undefined
      ? { label: "Prep", value: `${recipe.prepMinutes} min` }
      : null,
    recipe.cookMinutes !== undefined
      ? { label: "Cook", value: `${recipe.cookMinutes} min` }
      : null,
  ].filter((fact) => fact !== null);
}

function RecipeMeta({
  recipe,
  showCounts = false,
}: {
  recipe: RecipeCardData;
  showCounts?: boolean;
}) {
  const facts = recipeFacts(recipe);
  const tags = recipe.tags ?? [];
  const counts = showCounts
    ? [
        countLabel(recipe.ingredients.length, "ingredient", "ingredients"),
        countLabel(recipe.steps.length, "step", "steps"),
      ]
    : [];
  if (!facts.length && !tags.length && !counts.length) return null;

  return (
    <div className="recipe-meta-strip">
      {counts.length ? (
        <p className="recipe-counts">{counts.join(" · ")}</p>
      ) : null}
      {facts.length ? (
        <dl className="recipe-facts">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {tags.length ? (
        <div className="recipe-tags">
          {tags.map((tag) => (
            <Badge key={tag} variant="secondary">
              {tag}
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function RecipeIngredients({
  ingredients,
}: {
  ingredients: RecipeCardData["ingredients"];
}) {
  const hasAmounts = ingredients.some((ingredient) => amountLabel(ingredient));
  return (
    <ul
      className="recipe-ingredients"
      data-amounts={hasAmounts ? "true" : undefined}
    >
      {ingredients.map((ingredient) => {
        const amount = amountLabel(ingredient);
        return (
          <li key={ingredientKey(ingredient)}>
            {hasAmounts ? (
              <span className="recipe-amount">{amount}</span>
            ) : null}
            <span className="recipe-item">
              {ingredient.item}
              {ingredient.note ? <small>{ingredient.note}</small> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function RecipeSteps({ steps }: { steps: RecipeCardData["steps"] }) {
  return (
    <ol className="recipe-steps">
      {steps.map((step, index) => (
        <li key={step}>
          <span className="recipe-step-num" aria-hidden="true">
            {String(index + 1).padStart(2, "0")}
          </span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}

function RecipeNotes({ recipe }: { recipe: RecipeCardData }) {
  return (
    <>
      {recipe.notes ? <p className="recipe-notes">{recipe.notes}</p> : null}
      {recipe.sourceUrl ? (
        <p className="recipe-source">
          <a href={recipe.sourceUrl} target="_blank" rel="noreferrer">
            {recipe.sourceTitle ?? recipe.sourceUrl}
          </a>
        </p>
      ) : null}
    </>
  );
}

function RecipeBody({ recipe }: { recipe: RecipeCardData }) {
  return (
    <div className="recipe-body">
      <div className="recipe-columns">
        <section>
          <h3>Ingredients</h3>
          <RecipeIngredients ingredients={recipe.ingredients} />
        </section>
        <section>
          <h3>Steps</h3>
          <RecipeSteps steps={recipe.steps} />
        </section>
      </div>
      <RecipeNotes recipe={recipe} />
    </div>
  );
}

export function RecipeCard({
  recipe,
  variant = "card",
  sessionKey,
}: {
  recipe: RecipeCardData;
  variant?: "card" | "sheet";
  sessionKey?: string;
}) {
  const showPhoto = Boolean(recipe.photo || recipe.hasPhoto);
  if (variant === "sheet") {
    return (
      <article className="recipe-sheet">
        {showPhoto ? (
          <RecipePhoto
            sessionKey={sessionKey}
            recipe={recipe}
            alt={recipe.title}
            className="recipe-sheet-photo"
          />
        ) : null}
        <RecipeMeta recipe={recipe} showCounts />
        <div className="recipe-spread">
          <section className="recipe-spread-ingredients">
            <h3>Ingredients</h3>
            <RecipeIngredients ingredients={recipe.ingredients} />
          </section>
          <section className="recipe-spread-steps">
            <h3>Steps</h3>
            <RecipeSteps steps={recipe.steps} />
          </section>
        </div>
        <RecipeNotes recipe={recipe} />
      </article>
    );
  }

  return (
    <Card className="recipe-card">
      {showPhoto ? (
        <RecipePhoto
          sessionKey={sessionKey}
          recipe={recipe}
          alt={recipe.title}
          className="recipe-card-photo"
        />
      ) : null}
      <CardHeader>
        <CardTitle>{recipe.title}</CardTitle>
        {recipe.summary ? (
          <CardDescription>{recipe.summary}</CardDescription>
        ) : null}
        <RecipeMeta recipe={recipe} showCounts />
      </CardHeader>
      <CardContent>
        <RecipeBody recipe={recipe} />
      </CardContent>
    </Card>
  );
}
