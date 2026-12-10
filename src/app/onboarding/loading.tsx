export default function OnboardingLoading() {
  return (
    <main
      className="mx-auto min-h-screen max-w-3xl space-y-4 px-4 py-10"
      role="status"
      aria-live="polite"
    >
      <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
      <div className="h-4 w-96 max-w-full animate-pulse rounded bg-slate-200" />
      <div className="mt-8 h-64 animate-pulse rounded-2xl border bg-white" />
      <span className="sr-only">Loading your campus profile setup…</span>
    </main>
  );
}
