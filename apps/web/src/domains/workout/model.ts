export const workoutKeys = {
  today: (sessionKey: string) => ["workout", "today", sessionKey] as const,
  exercises: (sessionKey: string, query = "") =>
    ["workout", "exercises", sessionKey, query] as const,
  routines: (sessionKey: string) =>
    ["workout", "routines", sessionKey] as const,
  history: (sessionKey: string) => ["workout", "history", sessionKey] as const,
  week: (sessionKey: string, weekStart?: string) =>
    ["workout", "week", sessionKey, weekStart ?? ""] as const,
  calendar: (sessionKey: string, from: string, to: string) =>
    ["workout", "calendar", sessionKey, from, to] as const,
  session: (sessionKey: string, id: string) =>
    ["workout", "session", sessionKey, id] as const,
  recap: (sessionKey: string, id: string) =>
    ["workout", "recap", sessionKey, id] as const,
  suggestion: (sessionKey: string, id: string) =>
    ["workout", "suggestion", sessionKey, id] as const,
  preferences: (sessionKey: string) =>
    ["workout", "preferences", sessionKey] as const,
  activities: (sessionKey: string) =>
    ["workout", "activities", sessionKey] as const,
};
