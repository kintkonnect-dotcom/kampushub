import crypto from "node:crypto";

function getPinPepper(): string {
  // Prefer a dedicated server secret, then the server-only Supabase secret.
  return (
    process.env.DELIVERY_PIN_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    "kampushub-dev-pin-pepper"
  );
}

export function generateDeliveryPin(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function hashDeliveryPin(deliveryId: string, pin: string): string {
  return crypto
    .createHmac("sha256", getPinPepper())
    .update(`${deliveryId}:${pin}`)
    .digest("hex");
}

export function verifyDeliveryPinHash(
  deliveryId: string,
  candidatePin: string,
  storedHash: string
): boolean {
  const candidateHash = hashDeliveryPin(deliveryId, candidatePin);
  const a = Buffer.from(candidateHash, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
