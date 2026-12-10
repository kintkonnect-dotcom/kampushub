import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-lg">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-teal-700">404</p>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">This page isn’t here yet</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Head back to the campus marketplace or return to the KAMPUSHUB home page.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href="/marketplace"
            className="inline-flex h-10 items-center justify-center rounded-md bg-[#0d9488] px-4 text-sm font-medium text-white transition-colors hover:bg-[#0f766e]"
          >
            Browse marketplace
          </Link>
          <Link
            href="/"
            className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            Go to home
          </Link>
        </div>
      </section>
    </main>
  );
}
