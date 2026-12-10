import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { UserRole } from "@/lib/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Formats integer kobo minor units into Nigerian Naira (₦) without floating-point arithmetic errors.
 */
export function formatNaira(kobo: number | bigint | null | undefined): string {
  const numeric = typeof kobo === "bigint" ? Number(kobo) : Number(kobo ?? 0);
  if (!Number.isFinite(numeric)) return "₦0";

  const sign = numeric < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(numeric));
  const nairaWhole = Math.floor(abs / 100);
  const koboRemainder = abs % 100;

  const formattedWhole = nairaWhole.toLocaleString("en-NG");
  if (koboRemainder === 0) {
    return `${sign}₦${formattedWhole}`;
  }
  return `${sign}₦${formattedWhole}.${koboRemainder.toString().padStart(2, "0")}`;
}

/**
 * Parses a Naira string or number from user form input into integer kobo.
 * Rounds strictly at string/integer boundary to avoid floating-point drift.
 */
export function nairaInputToKobo(input: string | number): number {
  const cleaned = String(input).replace(/[,₦\s]/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new Error("Enter a valid Naira amount (up to 2 decimal places).");
  }
  const [wholeStr, fracStr = ""] = cleaned.split(".");
  const whole = Number.parseInt(wholeStr, 10);
  const frac = Number.parseInt(fracStr.padEnd(2, "0"), 10);
  return whole * 100 + frac;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-NG", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-NG", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const ROLE_LABELS: Record<UserRole, string> = {
  buyer: "Student / Buyer",
  seller: "Student / Seller",
  service_provider: "Service Provider",
  accommodation_agent: "Accommodation Agent",
  delivery_partner: "Delivery Partner",
  university_staff: "University Staff",
  admin: "Administrator",
};

export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending_payment: "Pending payment",
  paid: "Paid",
  processing: "Processing",
  ready_for_pickup: "Ready for pickup",
  assigned_for_delivery: "Assigned for delivery",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  completed: "Completed",
  cancelled: "Cancelled",
  disputed: "Disputed",
};

export function getSafeErrorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (err instanceof Error && err.message) {
    // Avoid leaking raw database internals or stack traces to the UI
    if (err.message.includes("JWT") || err.message.includes("service_role")) {
      return fallback;
    }
    return err.message;
  }
  return fallback;
}
