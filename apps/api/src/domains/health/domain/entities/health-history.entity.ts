import type {
  DomainHistoryEventKind,
  DomainRegimenKind,
} from "../types/health.types";

export interface HealthHistoryRecord {
  readonly id: string;
  readonly seat: number;
  readonly regimen: DomainRegimenKind;
  readonly kind: DomainHistoryEventKind;
  readonly at: string;
  readonly summary: string;
  readonly itemId: string | null;
}
