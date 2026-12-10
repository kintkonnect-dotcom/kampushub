import crypto from "node:crypto";

function getEncryptionKey(): Buffer {
  const configuredKey = process.env.WITHDRAWAL_DETAILS_ENCRYPTION_KEY;
  if (!configuredKey) {
    throw new Error("WITHDRAWAL_DETAILS_ENCRYPTION_KEY is not configured.");
  }

  const key = Buffer.from(configuredKey, "base64");
  if (key.length !== 32) {
    throw new Error("WITHDRAWAL_DETAILS_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  }
  return key;
}

export function isWithdrawalEncryptionConfigured(): boolean {
  const configuredKey = process.env.WITHDRAWAL_DETAILS_ENCRYPTION_KEY;
  return Boolean(configuredKey && Buffer.from(configuredKey, "base64").length === 32);
}

export function encryptWithdrawalAccountNumber(accountNumber: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(accountNumber, "utf8"),
    cipher.final(),
  ]);
  return [
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

export function decryptWithdrawalAccountNumber(value: string): string {
  const [encodedIv, encodedTag, encodedData, ...extra] = value.split(":");
  if (!encodedIv || !encodedTag || !encodedData || extra.length > 0) {
    throw new Error("Stored withdrawal account details are invalid.");
  }

  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(encodedIv, "base64")
  );
  decipher.setAuthTag(Buffer.from(encodedTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(encodedData, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
