export function normalizeExerciseQuery(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function fuzzyExerciseScore(name: string, query: string) {
  const haystack = normalizeExerciseQuery(name);
  const needle = normalizeExerciseQuery(query);
  if (!needle) return 0;
  if (haystack === needle) return 1000;
  if (haystack.startsWith(needle)) return 800;
  if (haystack.includes(needle)) return 600;

  let queryIndex = 0;
  let score = 0;
  let lastMatch = -2;
  for (let index = 0; index < haystack.length; index += 1) {
    if (haystack[index] !== needle[queryIndex]) continue;
    score += lastMatch === index - 1 ? 8 : 2;
    if (index === 0 || haystack[index - 1] === " ") score += 6;
    lastMatch = index;
    queryIndex += 1;
    if (queryIndex === needle.length) return score;
  }
  return null;
}

export function rankExercises<T extends { name: string }>(
  items: T[],
  query: string,
) {
  return items
    .map((item) => ({ item, score: fuzzyExerciseScore(item.name, query) }))
    .filter(
      (entry): entry is { item: T; score: number } => entry.score !== null,
    )
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.item.name.localeCompare(right.item.name),
    )
    .map((entry) => entry.item);
}
