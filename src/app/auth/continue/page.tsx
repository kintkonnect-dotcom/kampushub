import { redirect } from "next/navigation";
import { getOptionalAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AuthContinuePage() {
  const ctx = await getOptionalAuthContext();

  if (!ctx) {
    redirect("/login");
  }
  if (ctx.profile.is_suspended) {
    redirect("/suspended");
  }
  if (!ctx.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  redirect(ctx.roles.includes("admin") ? "/" : "/marketplace");
}
