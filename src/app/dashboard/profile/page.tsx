import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/utils";

export default async function ProfilePage() {
  const ctx = await requireAuth();
  const { profile } = ctx;
  const details = [
    ["Email", profile.email],
    ["Phone", profile.phone || "Not provided"],
    ["Institution", profile.university?.name ?? "Not selected"],
    ["Department", profile.education?.department ?? "Not provided"],
    ["Faculty", profile.education?.faculty ?? "Not provided"],
    ["Course / programme", profile.education?.course_programme ?? "Not provided"],
    ["Study level", profile.education?.study_level ?? "Not provided"],
  ];

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-700">Account</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">My profile</h1>
        <p className="mt-2 text-sm text-slate-600">Your campus identity and account details.</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>{profile.full_name}</CardTitle>
          <div className="flex flex-wrap gap-2 pt-2">
            <Badge variant={profile.verification_status === "verified" ? "success" : "default"}>
              {profile.verification_status === "verified"
                ? "Campus identity verified"
                : `Verification ${profile.verification_status}`}
            </Badge>
            {ctx.roles.map((role) => (
              <Badge key={role} variant="teal">
                {ROLE_LABELS[role]}
              </Badge>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            {details.map(([label, value]) => (
              <div key={label} className="border-b border-slate-100 pb-3">
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  {label}
                </dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
