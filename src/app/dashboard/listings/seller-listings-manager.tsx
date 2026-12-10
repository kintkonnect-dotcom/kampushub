"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Store } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { formatNaira } from "@/lib/utils";

interface ListingCategory {
  id: string;
  name: string;
}

interface SellerProduct {
  id: string;
  title: string;
  status: string;
  price_kobo: number;
  quantity: number;
}

interface SellerListingsManagerProps {
  categories: ListingCategory[];
  products: SellerProduct[];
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

export function SellerListingsManager({
  categories,
  products,
}: SellerListingsManagerProps) {
  const router = useRouter();
  const [creating, setCreating] = React.useState(false);
  const [updatingId, setUpdatingId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function createListing(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setCreating(true);

    const formData = new FormData(event.currentTarget);
    const payload = {
      kind: "product",
      title: formData.get("title"),
      description: formData.get("description"),
      categoryId: formData.get("categoryId"),
      condition: formData.get("condition"),
      priceNaira: Number(formData.get("priceNaira")),
      quantity: Number(formData.get("quantity")),
      status: formData.get("status"),
      imageUrls: [],
    };

    try {
      const response = await fetch("/api/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(getApiError(result) ?? "We couldn’t create the listing. Please try again.");
        return;
      }

      if (
        typeof result === "object" &&
        result !== null &&
        "id" in result &&
        typeof result.id === "string"
      ) {
        router.push(`/marketplace/${result.id}`);
        router.refresh();
        return;
      }
      setError("The listing was saved, but its details couldn’t be loaded. Refresh and check your listings.");
      router.refresh();
    } catch {
      setError("We couldn’t connect to KAMPUSHUB. Check your connection and try again.");
    } finally {
      setCreating(false);
    }
  }

  async function toggleListing(product: SellerProduct) {
    setError(null);
    setUpdatingId(product.id);
    try {
      const response = await fetch("/api/listings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "product",
          id: product.id,
          status: product.status === "active" ? "paused" : "active",
        }),
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(getApiError(result) ?? "We couldn’t update this listing. Please try again.");
        return;
      }
      router.refresh();
    } catch {
      setError("We couldn’t connect to KAMPUSHUB. Check your connection and try again.");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-teal-700" />
            Create a product listing
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={createListing} className="space-y-4">
            {error && (
              <p role="alert" aria-live="polite" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="title">Product name</Label>
              <Input id="title" name="title" minLength={3} maxLength={140} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="description">Description</Label>
              <textarea
                id="description"
                name="description"
                minLength={15}
                maxLength={3000}
                required
                rows={4}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="categoryId">Category</Label>
                <select
                  id="categoryId"
                  name="categoryId"
                  required
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="">Choose category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="condition">Condition</Label>
                <select
                  id="condition"
                  name="condition"
                  defaultValue="used"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="new">New</option>
                  <option value="like_new">Like new</option>
                  <option value="used">Used</option>
                  <option value="refurbished">Refurbished</option>
                </select>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="priceNaira">Price (Naira)</Label>
                <Input
                  id="priceNaira"
                  name="priceNaira"
                  type="number"
                  min={100}
                  max={50000000}
                  step={1}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quantity">Quantity</Label>
                <Input id="quantity" name="quantity" type="number" min={0} max={10000} step={1} defaultValue={1} required />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="status">Listing status</Label>
              <select
                id="status"
                name="status"
                defaultValue="active"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="active">Publish now</option>
                <option value="draft">Save as draft</option>
              </select>
            </div>
            <Button type="submit" className="w-full" disabled={creating} aria-busy={creating}>
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Store className="h-4 w-4" />}
              {creating ? "Saving listing…" : "Create listing"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your listings ({products.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {products.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
              You haven’t created any listings yet.
            </p>
          ) : (
            products.map((product) => (
              <div key={product.id} className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <Link href={`/marketplace/${product.id}`} className="font-semibold text-slate-900 hover:text-teal-800 hover:underline">
                    {product.title}
                  </Link>
                  <p className="mt-1 text-sm font-semibold text-[#0f2942]">{formatNaira(product.price_kobo)}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <Badge variant={product.status === "active" ? "success" : "default"}>
                      {product.status.replace("_", " ")}
                    </Badge>
                    <span className="text-xs text-slate-500">Quantity: {product.quantity}</span>
                  </div>
                </div>
                {product.status !== "suspended" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={updatingId === product.id}
                    onClick={() => toggleListing(product)}
                  >
                    {updatingId === product.id && <Loader2 className="h-4 w-4 animate-spin" />}
                    {product.status === "active" ? "Pause" : "Activate"}
                  </Button>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
