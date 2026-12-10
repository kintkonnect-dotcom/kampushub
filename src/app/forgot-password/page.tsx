"use client";

import * as React from "react";
import Link from "next/link";
import { GraduationCap, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState("");
  const [status, setStatus] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [loading, setLoading] = React.useState(false);

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    if (!isSupabaseConfigured()) {
      setStatus({ type: "err", text: "Supabase is not configured in .env.local." });
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/dashboard/settings`,
      });
      if (error) {
        setStatus({ type: "err", text: error.message });
      } else {
        setStatus({
          type: "ok",
          text: "If an account exists for that email, a password reset link has been sent.",
        });
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f8fafc] px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <Link href="/" className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#0f2942] text-white">
            <GraduationCap className="h-6 w-6 text-teal-300" />
          </Link>
          <CardTitle className="text-xl">Reset your password</CardTitle>
          <CardDescription>We will email you a secure password recovery link</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleReset} className="space-y-4">
            {status && (
              <div
                className={`rounded-lg border px-3 py-2 text-sm ${
                  status.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {status.text}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">Registered email address</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Send reset link
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-slate-600">
            <Link href="/login" className="text-[#0d9488] hover:underline">
              Back to sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
