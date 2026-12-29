export type ChatSearchHit = {
  readonly url: string;
  readonly title?: string;
};

export type ChatSearchResult = {
  readonly results: readonly ChatSearchHit[];
};

export abstract class ChatModelPort {
  abstract getModel(): unknown;
  abstract isXaiProvider(): boolean;
  abstract isConfigured(): boolean;
  abstract search(query: string): Promise<ChatSearchResult>;
}
