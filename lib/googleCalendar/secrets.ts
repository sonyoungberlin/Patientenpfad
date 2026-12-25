import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm" as const;
const KEY_LENGTH = 32;
const IV_LENGTH = 12;
const VERSION = "v1";

export type GoogleCalendarSecretPurpose = "refresh-token" | "pkce-verifier" | "resource-handle";

export class GoogleCalendarSecretError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoogleCalendarSecretError";
  }
}

function loadKey(env: NodeJS.ProcessEnv): Buffer {
  const encoded = env.GOOGLE_OAUTH_ENCRYPTION_KEY?.trim();
  if (!encoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new GoogleCalendarSecretError("Google-Kalenderschlüssel ist nicht konfiguriert.");
  }

  const key = Buffer.from(encoded, "base64");
  if (key.length !== KEY_LENGTH || key.toString("base64") !== encoded) {
    throw new GoogleCalendarSecretError("Google-Kalenderschlüssel hat ein ungültiges Format.");
  }
  return key;
}

function getAad(purpose: GoogleCalendarSecretPurpose): Buffer {
  return Buffer.from(`patientenpfad-google-calendar:${purpose}:v1`, "utf8");
}

export function isGoogleCalendarSecretConfigured(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  try {
    loadKey(env);
    return true;
  } catch {
    return false;
  }
}

export function encryptGoogleCalendarSecret(
  plainText: string,
  purpose: GoogleCalendarSecretPurpose,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (typeof plainText !== "string" || plainText.length === 0) {
    throw new GoogleCalendarSecretError("Google-Kalendergeheimnis darf nicht leer sein.");
  }

  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, loadKey(env), iv);
  cipher.setAAD(getAad(purpose));
  const ciphertext = Buffer.concat([
    cipher.update(plainText, "utf8"),
    cipher.final(),
  ]);
  return [VERSION, iv.toString("base64"), ciphertext.toString("base64"), cipher.getAuthTag().toString("base64")].join(":");
}

export function decryptGoogleCalendarSecret(
  encoded: string,
  purpose: GoogleCalendarSecretPurpose,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (typeof encoded !== "string") {
    throw new GoogleCalendarSecretError("Google-Kalendergeheimnis hat ein ungültiges Format.");
  }
  const parts = encoded.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new GoogleCalendarSecretError("Google-Kalendergeheimnis hat ein ungültiges Format.");
  }

  const [ivBase64, ciphertextBase64, tagBase64] = parts.slice(1);
  const iv = Buffer.from(ivBase64, "base64");
  const ciphertext = Buffer.from(ciphertextBase64, "base64");
  const tag = Buffer.from(tagBase64, "base64");
  if (
    iv.length !== IV_LENGTH ||
    tag.length !== 16 ||
    iv.toString("base64") !== ivBase64 ||
    ciphertext.toString("base64") !== ciphertextBase64 ||
    tag.toString("base64") !== tagBase64
  ) {
    throw new GoogleCalendarSecretError("Google-Kalendergeheimnis hat ein ungültiges Format.");
  }

  try {
    const decipher = createDecipheriv(ALGORITHM, loadKey(env), iv);
    decipher.setAAD(getAad(purpose));
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new GoogleCalendarSecretError("Google-Kalendergeheimnis konnte nicht entschlüsselt werden.");
  }
}