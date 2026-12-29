export abstract class ChatModelPort {
  abstract getModel(): unknown;
  abstract isXaiProvider(): boolean;
  abstract isConfigured(): boolean;
  abstract searchTools(): unknown;
}
