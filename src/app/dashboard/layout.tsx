import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { requireAuth } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const ctx = await requireAuth();

  return (
    <DashboardShell
      user={{
        id: ctx.userId,
        fullName: ctx.profile.full_name,
        email: ctx.email,
        universityName: ctx.profile.university?.name ?? null,
        verificationStatus: ctx.profile.verification_status,
        roles: ctx.roles,
      }}
    >
      {children}
    </DashboardShell>
  );
}
