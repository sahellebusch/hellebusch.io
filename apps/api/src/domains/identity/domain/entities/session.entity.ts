import type { Settings } from "@house/contract";

export interface Session {
  key: string;
  seat: number;
  expires: number;
  pending?: { id: string; expires: number; revision: number; data: Settings };
}
