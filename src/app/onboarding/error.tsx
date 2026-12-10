"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function OnboardingError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <section role="alert" className="w-full max-w-lg rounded-2xl border bg-white p-8 text-center shadow-lg">
        <h1 className="text-2xl font-bold text-slate-900">Campus setup could not load</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Your account is safe. Retry the setup page or return to the marketplace.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Button onClick={reset}>Try again</Button>
          <Link href="/marketplace">
            <Button variant="outline" className="w-full">Browse marketplace</Button>
          </Link>
        </div>
      </section>
    </main>
  );
}
