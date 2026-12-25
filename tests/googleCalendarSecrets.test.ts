import {
  decryptGoogleCalendarSecret,
  encryptGoogleCalendarSecret,
  isGoogleCalendarSecretConfigured,
} from "@/lib/googleCalendar/secrets";

const secretKey = Buffer.alloc(32, 7).toString("base64");
const testEnv = (values: Record<string, string>) => ({
  ...values,
  NODE_ENV: "test",
}) as NodeJS.ProcessEnv;

describe("Google-Kalender Secret-Verschlüsselung", () => {
  it("verschlüsselt und entschlüsselt Refresh-Tokens", () => {
    const encrypted = encryptGoogleCalendarSecret(
      "refresh-token",
      "refresh-token",
      testEnv({ GOOGLE_OAUTH_ENCRYPTION_KEY: secretKey }),
    );

    expect(encrypted).not.toContain("refresh-token");
    expect(decryptGoogleCalendarSecret(
      encrypted,
      "refresh-token",
      testEnv({ GOOGLE_OAUTH_ENCRYPTION_KEY: secretKey }),
    )).toBe("refresh-token");
  });

  it("trennt PKCE-Verifier und Refresh-Token kryptografisch", () => {
    const encrypted = encryptGoogleCalendarSecret(
      "verifier",
      "pkce-verifier",
      testEnv({ GOOGLE_OAUTH_ENCRYPTION_KEY: secretKey }),
    );

    expect(() => decryptGoogleCalendarSecret(
      encrypted,
      "refresh-token",
      testEnv({ GOOGLE_OAUTH_ENCRYPTION_KEY: secretKey }),
    )).toThrow("konnte nicht entschlüsselt werden");
  });

  it("weist falschen Schlüssel und manipulierte Ciphertexte zurück", () => {
    const encrypted = encryptGoogleCalendarSecret(
      "token",
      "refresh-token",
      testEnv({ GOOGLE_OAUTH_ENCRYPTION_KEY: secretKey }),
    );

    expect(() => decryptGoogleCalendarSecret(
      encrypted,
      "refresh-token",
      testEnv({ GOOGLE_OAUTH_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64") }),
    )).toThrow("konnte nicht entschlüsselt werden");
    expect(() => decryptGoogleCalendarSecret(
      `${encrypted}x`,
      "refresh-token",
      testEnv({ GOOGLE_OAUTH_ENCRYPTION_KEY: secretKey }),
    )).toThrow("Format");
  });

  it("validiert Schlüsselkonfiguration ohne Secret-Inhalt", () => {
    expect(secretKey).toHaveLength(44);
    expect(secretKey.endsWith("=")).toBe(true);
    expect(isGoogleCalendarSecretConfigured(
      testEnv({ GOOGLE_OAUTH_ENCRYPTION_KEY: secretKey }),
    )).toBe(true);
    expect(isGoogleCalendarSecretConfigured(
      testEnv({ GOOGLE_OAUTH_ENCRYPTION_KEY: "short" }),
    )).toBe(false);
    expect(isGoogleCalendarSecretConfigured(
      testEnv({ GOOGLE_OAUTH_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString("base64url") }),
    )).toBe(false);
  });
});