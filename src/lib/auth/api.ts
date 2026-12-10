import { NextResponse } from "next/server";
import {
  AuthContextError,
  loadAuthenticatedContext,
  type AuthContext,
} from "@/lib/auth/session";
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { getProfileCompletionStatus } from "@/lib/profile-completion";
import type { UserRole } from "@/lib/types";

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

  let ctx: AuthContext;
  try {
    ctx = await loadAuthenticatedContext(supabase, user);
  } catch (error) {
    if (!(error instanceof AuthContextError)) {
      throw error;
    }

    return {
      errorResponse: NextResponse.json(
        {
          error:
            error.code === "profile_missing"
              ? "Account profile setup is incomplete. Contact support."
              : "Account information is temporarily unavailable.",
          code: error.code.toUpperCase(),
        },
        { status: error.code === "profile_missing" ? 403 : 503 }
      ),
    };
  }

  if (ctx.profile.is_suspended) {
    return {
      errorResponse: NextResponse.json({ error: "Account is suspended." }, { status: 403 }),
    };
  }

  return { ctx };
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

  if (!ctx.profileEducationAvailable) {
    return NextResponse.json(
      {
        error: "Academic profile setup is unavailable. The required database migration may be missing.",
        code: "PROFILE_SCHEMA_UNAVAILABLE",
      },
      { status: 503 }
    );
  }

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
