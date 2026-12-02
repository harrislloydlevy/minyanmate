import { createHmac } from "node:crypto";

const TOKEN_PREFIX = "anon-";
const TOKEN_HEX_LENGTH = 8;

/**
 * Stable, per-event anonymised token for a phone number.
 * Format: "anon-" + first 8 hex chars of HMAC-SHA256(phone, serverSecret + eventId).
 *
 * Server-side only: callers must never send the full phone number to a
 * non-organiser client.
 */
export function maskPhoneNumber(
  phone: string,
  eventId: string,
  secret: string,
): string {
  const normalizedPhone = phone.trim();
  const digest = createHmac("sha256", `${secret}${eventId}`)
    .update(normalizedPhone)
    .digest("hex");
  return `${TOKEN_PREFIX}${digest.slice(0, TOKEN_HEX_LENGTH)}`;
}

/** Read the phone-masking secret from env/config. Never hardcode or commit it. */
export function getPhoneMaskSecret(): string {
  const secret = process.env.PHONE_MASK_SECRET;
  if (!secret) {
    throw new Error(
      "PHONE_MASK_SECRET is not configured. Set it in the environment before masking phone numbers.",
    );
  }
  return secret;
}
