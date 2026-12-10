import { NextResponse } from "next/server";
import { getApiAuthContext } from "@/lib/auth/api";
import { getProfileCompletionStatus } from "@/lib/profile-completion";

export async function GET() {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;

  const status = getProfileCompletionStatus(auth.ctx.profile);
  const isAdmin = auth.ctx.roles.includes("admin");
  return NextResponse.json({
    complete: isAdmin || status.complete,
    missing: isAdmin ? [] : status.missing,
  });
}
