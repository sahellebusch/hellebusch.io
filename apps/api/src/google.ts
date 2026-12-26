import { createHash } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { ORPCError } from "@orpc/nest";
import type { Store } from "./store";

// SHA-256 of the two approved lowercase addresses. Not credentials; avoid
// publishing household email addresses in the repo, web bundle or database.
const seats = new Map([
  ["f717bed8b5b3a9bbe840160dd62bfb97e2d6f79fc3fd989d23d4e5136bcd8a19", 1],
  ["b5abc1b8492142e025dfc75ca4fa8583552e2fbd69f067933bd2d8415cff5a0e", 2],
]);
export function approvedSeat(email?: string, verified?: boolean) {
  if (!email || verified !== true) return;
  return seats.get(
    createHash("sha256").update(email.toLowerCase()).digest("hex"),
  );
}

export class GoogleIdentity {
  private client = new OAuth2Client();
  constructor(readonly clientId: string) {}

  async authenticate(idToken: string, nonce: string, store: Store) {
    // Verifies Google's signature, expiry, issuer and this web client's audience.
    const ticket = await this.client
      .verifyIdToken({ idToken, audience: this.clientId })
      .catch(() => null);
    const payload = ticket?.getPayload();
    const seat = approvedSeat(payload?.email, payload?.email_verified);
    if (
      !seat ||
      !payload?.sub ||
      !("nonce" in payload) ||
      payload.nonce !== nonce
    )
      throw new ORPCError("UNAUTHORIZED");
    store.bindSubject(seat, payload.sub);
    return seat;
  }
}
