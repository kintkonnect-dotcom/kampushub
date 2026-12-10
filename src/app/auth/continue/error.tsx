"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function AuthContinueError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <section role="alert" className="w-full max-w-lg rounded-2xl border bg-white p-8 text-center shadow-lg">
        <h1 className="text-2xl font-bold text-slate-900">We couldn’t verify your account</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Your session is still protected. Try again, or sign in again if the problem continues.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Button onClick={reset}>Try again</Button>
          <Link
            href="/login"
            className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            Sign in
          </Link>
        </div>
      </section>
    </main>
  );
}
