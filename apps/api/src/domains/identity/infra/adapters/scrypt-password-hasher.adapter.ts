import { PasswordHasher } from "@nestjs/authentication";
import { Injectable } from "@nestjs/common";
import { PasswordHasherPort } from "../../domain/ports/password-hasher.port";

@Injectable()
export class ScryptPasswordHasherAdapter extends PasswordHasherPort {
  private readonly hasher = new PasswordHasher();

  hash(secret: string): Promise<string> {
    return this.hasher.hash(secret);
  }

  verify(secret: string, hash: string | undefined): Promise<boolean> {
    return this.hasher.verify(secret, hash);
  }
}
