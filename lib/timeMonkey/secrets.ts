import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import { PlanningProviderError } from "@/lib/office/planning/provider";

function masterKey() {
  const value = process.env.TIMEMONKEY_ENCRYPTION_KEY ?? "";
  const key = Buffer.from(value, "base64");
  if (key.length !== 32 || key.toString("base64") !== value) {
    throw new PlanningProviderError("not_configured", "Die TimeMonkey-Verschlüsselung ist nicht konfiguriert.");
  }
  return key;
}

function context(practiceId: string, sourceId: string) {
  return Buffer.from(JSON.stringify(["patientenpfad", "timemonkey-api-key", "v1", practiceId, sourceId]));
}

export function encryptTimeMonkeyKey(value: string, practiceId: string, sourceId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(), iv);
  cipher.setAAD(context(practiceId, sourceId));
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v1", ...[iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64"))].join(":");
}

export function decryptTimeMonkeyKey(value: string, practiceId: string, sourceId: string): string {
  const key = masterKey();
  try {
    const [version, ...parts] = value.split(":");
    const [iv, tag, body] = parts.map((part) => Buffer.from(part, "base64"));
    if (version !== "v1" || parts.length !== 3 || iv.length !== 12 || tag.length !== 16 || !body.length) throw new Error();
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(context(practiceId, sourceId));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    throw new PlanningProviderError("not_configured", "Der TimeMonkey-Zugang kann nicht entschlüsselt werden.");
  }
}