"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatNaira } from "@/lib/utils";

export interface PendingListing {
  id: string;
  title: string;
  description: string;
  priceKobo: number;
  quantity: number;
  createdAt: string;
  sellerName: string;
  sellerEmail: string;
  imageUrls: string[];
}

function getApiError(payload: unknown): string | null {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof payload.error === "string"
  ) {
    return payload.error;
  }
  return null;
}

export function AdminListingReview({ listings }: { listings: PendingListing[] }) {
  const router = useRouter();
  const [workingId, setWorkingId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function reviewListing(id: string, decision: "approved" | "rejected") {
    if (decision === "rejected" && !window.confirm("Reject this product listing?")) {
      return;
    }

    setError(null);
    setWorkingId(id);
    try {
      const response = await fetch("/api/admin/listings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, decision }),
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(getApiError(result) ?? "The listing review could not be saved.");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not reach KAMPUSHUB. Check your connection and try again.");
    } finally {
      setWorkingId(null);
    }
  }

  if (listings.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
        There are no product listings awaiting approval.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {listings.map((listing) => (
        <article key={listing.id} className="rounded-xl border border-slate-200 p-4 sm:p-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row">
            <div className="min-w-0 space-y-2">
              <div>
                <h2 className="font-semibold text-slate-900">{listing.title}</h2>
                <p className="mt-1 text-sm text-slate-700">{listing.description}</p>
              </div>
              <p className="text-sm font-semibold text-[#0f2942]">
                {formatNaira(listing.priceKobo)} · Quantity: {listing.quantity}
              </p>
              <p className="text-xs text-slate-500">
                Submitted by {listing.sellerName}
                {listing.sellerEmail ? ` (${listing.sellerEmail})` : ""}
              </p>
              {listing.imageUrls.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {listing.imageUrls.map((url) => (
                    <img
                      key={url}
                      src={url}
                      alt={`${listing.title} product photo`}
                      className="h-20 w-20 rounded-lg border border-slate-200 object-cover"
                    />
                  ))}
                </div>
              )}
              <time className="block text-xs text-slate-500" dateTime={listing.createdAt}>
                Submitted {new Date(listing.createdAt).toLocaleDateString()}
              </time>
            </div>
            <div className="flex shrink-0 gap-2 sm:self-start">
              <Button
                type="button"
                variant="accent"
                size="sm"
                disabled={workingId !== null}
                onClick={() => reviewListing(listing.id, "approved")}
              >
                {workingId === listing.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                Approve
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={workingId !== null}
                onClick={() => reviewListing(listing.id, "rejected")}
              >
                {workingId === listing.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <X className="h-4 w-4" />
                )}
                Reject
              </Button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
