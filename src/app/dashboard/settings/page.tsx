import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { PasswordSettingsForm } from "./password-settings-form";

export default async function SettingsPage() {
  await requireAuth();

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-700">Account</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Settings</h1>
        <p className="mt-2 text-sm text-slate-600">Manage your sign-in security.</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>
            Choose a password with at least 8 characters. Your password is updated through Supabase
            Auth.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PasswordSettingsForm />
        </CardContent>
      </Card>
    </div>
  );
}
