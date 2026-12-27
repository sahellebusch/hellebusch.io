export interface Session {
  readonly key: string;
  readonly seat: number;
  readonly expires: number;
}
