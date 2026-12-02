import { describe, expect, it } from "vitest";
import { getPhoneMaskSecret, maskPhoneNumber } from "./phone-mask";

describe("maskPhoneNumber", () => {
  const secret = "test-secret";
  const eventId = "event-123";
  const phone = "+15551234567";

  it("returns anon- prefix followed by 8 hex chars", () => {
    const token = maskPhoneNumber(phone, eventId, secret);
    expect(token).toMatch(/^anon-[0-9a-f]{8}$/);
  });

  it("is stable for the same person within an event", () => {
    const a = maskPhoneNumber(phone, eventId, secret);
    const b = maskPhoneNumber(phone, eventId, secret);
    expect(a).toBe(b);
  });

  it("differs between different events for the same phone", () => {
    const a = maskPhoneNumber(phone, "event-a", secret);
    const b = maskPhoneNumber(phone, "event-b", secret);
    expect(a).not.toBe(b);
  });

  it("differs between different phone numbers in the same event", () => {
    const a = maskPhoneNumber("+15550000001", eventId, secret);
    const b = maskPhoneNumber("+15550000002", eventId, secret);
    expect(a).not.toBe(b);
  });

  it("normalizes surrounding whitespace", () => {
    const a = maskPhoneNumber(phone, eventId, secret);
    const b = maskPhoneNumber(`  ${phone}  `, eventId, secret);
    expect(a).toBe(b);
  });
});

describe("getPhoneMaskSecret", () => {
  it("throws when PHONE_MASK_SECRET is missing", () => {
    const prev = process.env.PHONE_MASK_SECRET;
    delete process.env.PHONE_MASK_SECRET;
    try {
      expect(() => getPhoneMaskSecret()).toThrow(/PHONE_MASK_SECRET/);
    } finally {
      if (prev === undefined) delete process.env.PHONE_MASK_SECRET;
      else process.env.PHONE_MASK_SECRET = prev;
    }
  });

  it("returns the configured secret", () => {
    const prev = process.env.PHONE_MASK_SECRET;
    process.env.PHONE_MASK_SECRET = "s3cret";
    try {
      expect(getPhoneMaskSecret()).toBe("s3cret");
    } finally {
      if (prev === undefined) delete process.env.PHONE_MASK_SECRET;
      else process.env.PHONE_MASK_SECRET = prev;
    }
  });
});
