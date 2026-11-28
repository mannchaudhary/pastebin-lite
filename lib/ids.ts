import { randomBytes } from "node:crypto";

/** URL-safe random id (10 chars, 60 bits of entropy). */
export function newPasteId(): string {
  return randomBytes(8).toString("base64url").slice(0, 10);
}

/** Generated ids only contain base64url characters; reject anything else early. */
export function isValidPasteId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(id);
}
