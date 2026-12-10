import { NextResponse } from "next/server";
import type { AuthContext } from "@/lib/auth/session";
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { getProfileCompletionStatus } from "@/lib/profile-completion";
import type { Profile, UserRole } from "@/lib/types";

export async function getApiAuthContext(): Promise<
  { ctx: AuthContext; errorResponse?: never } | { ctx?: never; errorResponse: NextResponse }
> {
  if (!isServerSupabaseConfigured()) {
    return {
      errorResponse: NextResponse.json(
        { error: "Supabase is not configured." },
        { status: 503 }
      ),
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      errorResponse: NextResponse.json({ error: "Authentication required." }, { status: 401 }),
    };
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
    return {
      errorResponse: NextResponse.json({ error: "User profile not found." }, { status: 403 }),
    };
  }

  if (profileData.is_suspended) {
    return {
      errorResponse: NextResponse.json({ error: "Account is suspended." }, { status: 403 }),
    };
  }

  const roles = (rolesData ?? []).map((r) => r.role as UserRole);
  return {
    ctx: {
      userId: user.id,
      email: user.email ?? profileData.email,
      profile: {
        ...(profileData as Profile),
        roles,
      },
      roles,
    },
  };
}

export async function requireApiRole(allowedRoles: UserRole[]) {
  const res = await getApiAuthContext();
  if (res.errorResponse) return res;
  const ok = res.ctx.roles.some((r) => r === "admin" || allowedRoles.includes(r));
  if (!ok) {
    return {
      errorResponse: NextResponse.json({ error: "Insufficient role permissions." }, { status: 403 }),
    };
  }
  return res;
}

export async function requireApiAdmin() {
  const res = await getApiAuthContext();
  if (res.errorResponse) return res;
  if (!res.ctx.roles.includes("admin")) {
    return {
      errorResponse: NextResponse.json({ error: "Administrator access required." }, { status: 403 }),
    };
  }
  return res;
}

export function requireCompletedProfile(ctx: AuthContext): NextResponse | null {
  if (ctx.roles.includes("admin")) return null;

  const completion = getProfileCompletionStatus(ctx.profile);
  if (completion.complete) return null;

  return NextResponse.json(
    {
      error: "Complete your institution and academic profile before this action.",
      code: "PROFILE_INCOMPLETE",
      missing: completion.missing,
    },
    { status: 403 }
  );
}
