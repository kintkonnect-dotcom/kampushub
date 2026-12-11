import { redirect } from "next/navigation";
import { getOptionalAuthContext } from "@/lib/auth/session";
import { getProfileCompletionStatus } from "@/lib/profile-completion";

export const dynamic = "force-dynamic";

export default async function AuthContinuePage() {
  const ctx = await getOptionalAuthContext();

  if (!ctx) {
    redirect("/login");
  }
  if (ctx.profile.is_suspended) {
    redirect("/suspended");
  }
  if (ctx.roles.includes("admin")) {
    redirect("/admin");
  }
  if (
    !ctx.profileEducationAvailable ||
    !getProfileCompletionStatus(ctx.profile).complete
  ) {
    redirect("/onboarding");
  }
  redirect("/marketplace");
}
