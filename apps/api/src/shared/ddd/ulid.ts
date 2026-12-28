const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function createUlid(now = Date.now()): string {
  let time = Math.floor(now);
  let timeChars = "";
  for (let i = 0; i < 10; i += 1) {
    timeChars = CROCKFORD[time % 32] + timeChars;
    time = Math.floor(time / 32);
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let randomChars = "";
  for (let i = 0; i < 16; i += 1) {
    randomChars += CROCKFORD[bytes[i] & 31];
  }
  return timeChars + randomChars;
}
