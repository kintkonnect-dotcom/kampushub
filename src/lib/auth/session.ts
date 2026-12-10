import { redirect } from "next/navigation";
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import type { Profile, UserRole } from "@/lib/types";

export interface AuthContext {
  userId: string;
  email: string;
  profile: Profile;
  roles: UserRole[];
}

export async function getOptionalAuthContext(): Promise<AuthContext | null> {
  if (!isServerSupabaseConfigured()) {
    return null;
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const [{ data: profileData }, { data: rolesData }] = await Promise.all([
    supabase
      .from("profiles")
      .select("*, university:universities(*), education:profile_education(*)")
      .eq("id", user.id)
      .maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", user.id),
  ]);

  if (!profileData) {
    return null;
  }

  const roles = (rolesData ?? []).map((r) => r.role as UserRole);
  return {
    userId: user.id,
    email: user.email ?? profileData.email,
    profile: {
      ...(profileData as Profile),
      roles,
    },
    roles,
  };
}

export async function requireAuth(options?: { allowUnboarded?: boolean }): Promise<AuthContext> {
  const ctx = await getOptionalAuthContext();
  if (!ctx) {
    redirect("/login");
  }
  if (ctx.profile.is_suspended) {
    redirect("/suspended");
  }
  if (!options?.allowUnboarded && !ctx.profile.onboarding_completed) {
    redirect("/onboarding");
  }
  return ctx;
}

export async function requireRole(allowedRoles: UserRole[]): Promise<AuthContext> {
  const ctx = await requireAuth();
  const hasPermission = ctx.roles.some(
    (role) => role === "admin" || allowedRoles.includes(role)
  );
  if (!hasPermission) {
    redirect("/marketplace?error=unauthorized");
  }
  return ctx;
}

export async function requireAdmin(): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (!ctx.roles.includes("admin")) {
    redirect("/marketplace?error=admin_required");
  }
  return ctx;
}

export function hasAnyRole(roles: UserRole[], required: UserRole[]): boolean {
  return roles.some((r) => r === "admin" || required.includes(r));
}
