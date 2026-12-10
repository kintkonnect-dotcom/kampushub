"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";
import { AuthLayout } from "@/components/auth/auth-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const isConfigured = isSupabaseConfigured();
  const [hasRecoverySession, setHasRecoverySession] = React.useState(false);
  const [checkingSession, setCheckingSession] = React.useState(isConfigured);
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(
    isConfigured ? null : "Password recovery is not configured. Please contact support."
  );
  const [loading, setLoading] = React.useState(false);
  const [updated, setUpdated] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    if (!isConfigured) return;

    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active || event !== "PASSWORD_RECOVERY" || !session) return;
      setHasRecoverySession(true);
      setCheckingSession(false);
      setError(null);
    });

    supabase.auth
      .getSession()
      .then(({ error: sessionError }) => {
        if (!active) return;
        if (sessionError) {
          setError("We couldn’t verify the recovery link. Request a new one and try again.");
        }
        setCheckingSession(false);
      })
      .catch(() => {
        if (!active) return;
        setError("We couldn’t verify the recovery link. Request a new one and try again.");
        setCheckingSession(false);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [isConfigured]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords don’t match.");
      return;
    }
    if (!hasRecoverySession) {
      setError("This recovery link is invalid or expired. Request a new password reset link.");
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await createClient().auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      setUpdated(true);
    } catch {
      setError("We couldn’t update your password. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  React.useEffect(() => {
    if (!updated) return;
    const timeout = window.setTimeout(() => {
      router.replace("/auth/continue");
      router.refresh();
    }, 1500);
    return () => window.clearTimeout(timeout);
  }, [router, updated]);

  return (
    <AuthLayout>
      <Card className="overflow-hidden rounded-2xl border-slate-200 shadow-xl shadow-slate-900/5">
        <CardHeader className="border-b border-slate-100 p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-teal-700">Account recovery</p>
          <CardTitle className="text-2xl">Choose a new password</CardTitle>
          <CardDescription>
            Set a new password for your KAMPUSHUB account.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 p-6">
          {error && (
            <p role="alert" aria-live="polite" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          {updated ? (
            <div role="status" className="space-y-3 text-center">
              <ShieldCheck className="mx-auto h-9 w-9 text-emerald-700" />
              <p className="text-sm font-medium text-slate-800">
                Password updated. Returning you to KAMPUSHUB…
              </p>
              <Link href="/auth/continue" className="text-sm font-semibold text-teal-700 hover:underline">
                Continue now
              </Link>
            </div>
          ) : checkingSession ? (
            <p role="status" className="flex items-center justify-center gap-2 py-4 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin" />
              Verifying your recovery link…
            </p>
          ) : hasRecoverySession ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="password">New password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={8}
                    className="pr-12"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirmPassword">Confirm new password</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading} aria-busy={loading}>
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {loading ? "Updating password…" : "Update password"}
              </Button>
            </form>
          ) : (
            <div className="space-y-3 text-center">
              {!error && (
                <p className="text-sm text-slate-600">
                  This recovery link is invalid or expired. Request a fresh link to continue.
                </p>
              )}
              <Link href="/forgot-password" className="text-sm font-semibold text-teal-700 hover:underline">
                Request another reset link
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
