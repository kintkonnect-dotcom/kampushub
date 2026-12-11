import { redirect } from "next/navigation";
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import type { Profile, ProfileEducation, UserRole } from "@/lib/types";
import type { User } from "@supabase/supabase-js";

type ServerSupabaseClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;

export type AuthContextErrorCode =
  | "profile_unavailable"
  | "profile_missing"
  | "roles_unavailable";

export class AuthContextError extends Error {
  constructor(readonly code: AuthContextErrorCode) {
    super(
      code === "profile_missing"
        ? "The account profile has not been provisioned."
        : "Account information is temporarily unavailable."
    );
    this.name = "AuthContextError";
  }
}

export interface AuthContext {
  userId: string;
  email: string;
  profile: Profile;
  roles: UserRole[];
  profileEducationAvailable: boolean;
}

export async function loadAuthenticatedContext(
  supabase: ServerSupabaseClient,
  user: Pick<User, "id" | "email">
): Promise<AuthContext> {
  const [{ data: profileData, error: profileError }, { data: rolesData, error: rolesError }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("*, university:universities(*)")
        .eq("id", user.id)
        .maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", user.id),
    ]);

  if (profileError) {
    console.error("Authenticated profile query failed", { code: profileError.code });
    throw new AuthContextError("profile_unavailable");
  }
  if (rolesError) {
    console.error("Authenticated roles query failed", { code: rolesError.code });
    throw new AuthContextError("roles_unavailable");
  }
  if (!profileData) {
    throw new AuthContextError("profile_missing");
  }

  const { data: educationData, error: educationError } = await supabase
    .from("profile_education")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (educationError) {
    console.error("Academic profile query failed", { code: educationError.code });
  }

  const roles = (rolesData ?? []).map((r) => r.role as UserRole);
  return {
    userId: user.id,
    email: user.email ?? profileData.email,
    profile: {
      ...(profileData as Profile),
      education: (educationData as ProfileEducation | null) ?? null,
      roles,
    },
    roles,
    profileEducationAvailable: !educationError,
  };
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

  return loadAuthenticatedContext(supabase, user);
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
  const ctx = await requireAuth({ allowUnboarded: true });
  if (!ctx.roles.includes("admin")) {
    redirect("/marketplace?error=admin_required");
  }
  return ctx;
}

export function hasAnyRole(roles: UserRole[], required: UserRole[]): boolean {
  return roles.some((r) => r === "admin" || required.includes(r));
}
