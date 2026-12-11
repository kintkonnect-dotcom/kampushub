"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";

export function PasswordSettingsForm() {
  const [password, setPassword] = React.useState("");
  const [confirmation, setConfirmation] = React.useState("");
  const [message, setMessage] = React.useState<{ error: boolean; text: string } | null>(null);
  const [saving, setSaving] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    if (password.length < 8) {
      setMessage({ error: true, text: "Password must be at least 8 characters." });
      return;
    }
    if (password !== confirmation) {
      setMessage({ error: true, text: "The passwords do not match." });
      return;
    }

    setSaving(true);
    try {
      const { error } = await createClient().auth.updateUser({ password });
      if (error) {
        setMessage({ error: true, text: error.message });
        return;
      }
      setPassword("");
      setConfirmation("");
      setMessage({ error: false, text: "Your password was updated." });
    } catch {
      setMessage({ error: true, text: "Could not update your password. Please try again." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-lg space-y-4">
      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className={`rounded-lg border px-3 py-2 text-sm ${
            message.error
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {message.text}
        </p>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="new-password">New password</Label>
        <Input
          id="new-password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm-password">Confirm password</Label>
        <Input
          id="confirm-password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          required
        />
      </div>
      <Button type="submit" variant="accent" disabled={saving}>
        {saving ? "Updating…" : "Update password"}
      </Button>
    </form>
  );
}
