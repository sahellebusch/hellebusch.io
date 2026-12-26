export const peptideKeys = {
  today: (sessionKey: string) => ["regimen", "today", sessionKey] as const,
  history: (sessionKey: string) => ["regimen", "history", sessionKey] as const,
  items: (sessionKey: string) => ["regimen", "items", sessionKey] as const,
  mixes: (sessionKey: string) => ["regimen", "mixes", sessionKey] as const,
  cycles: (sessionKey: string) => ["regimen", "cycles", sessionKey] as const,
  streaks: (sessionKey: string) => ["platform", "streaks", sessionKey] as const,
};
