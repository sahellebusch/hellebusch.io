export abstract class PasswordHasherPort {
  abstract hash(secret: string): Promise<string>;
  abstract verify(secret: string, hash: string | undefined): Promise<boolean>;
}
