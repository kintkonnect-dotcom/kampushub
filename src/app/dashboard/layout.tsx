import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { requireAuth } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const ctx = await requireAuth();
  const supabase = await createServerSupabaseClient();
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", ctx.userId)
    .eq("is_read", false);

  if (error) {
    console.error("Unread notification count query failed", { code: error.code });
  }

  return (
    <DashboardShell
      user={{
        id: ctx.userId,
        fullName: ctx.profile.full_name,
        email: ctx.email,
        universityName: ctx.profile.university?.name ?? null,
        verificationStatus: ctx.profile.verification_status,
        roles: ctx.roles,
        unreadNotifications: count ?? 0,
      }}
    >
      {children}
    </DashboardShell>
  );
}
